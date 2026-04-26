import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types, FilterQuery } from 'mongoose';
import slugify from 'slugify';
import { Product, ProductDocument } from './schemas/product.schema';
import {
  CreateProductDto,
  UpdateProductDto,
  ProductQueryDto,
  CreateVariantDto,
} from './dto/product.dto';
import { ProductStatus } from '../../common/types';
import type { PaginatedResult } from '../../common/types';

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  constructor(
    @InjectModel(Product.name) private productModel: Model<ProductDocument>,
  ) {}

  // ─── Create ───────────────────────────────────────────────────────────────
  async create(
    tenantId: string,
    dto: CreateProductDto,
  ): Promise<ProductDocument> {
    const slug = dto.slug ?? this.generateSlug(dto.name);

    const exists = await this.productModel
      .findOne({ tenantId, slug })
      .lean();
    if (exists) {
      throw new ConflictException(
        `Product slug '${slug}' already exists in this store`,
      );
    }

    // Validate unique SKUs within this tenant
    const skus = dto.variants.map((v) => v.sku);
    if (new Set(skus).size !== skus.length) {
      throw new BadRequestException('Variant SKUs must be unique within a product');
    }
    await this.assertSkusUnique(tenantId, skus);

    // Derive base price from first active variant
    const firstVariant = dto.variants[0];
    const basePriceInCents = firstVariant.priceInCents;
    const compareBasePriceInCents = firstVariant.comparePriceInCents;

    const product = new this.productModel({
      tenantId,
      ...dto,
      slug,
      basePriceInCents,
      compareBasePriceInCents,
      publishedAt:
        dto.status === ProductStatus.ACTIVE ? new Date() : undefined,
    });

    const saved = await product.save();
    this.logger.log(`Product created: ${saved.slug} @ ${tenantId}`);
    return saved;
  }

  // ─── Find All (with search + filters) ────────────────────────────────────
  async findAll(
    tenantId: string,
    query: ProductQueryDto,
  ): Promise<PaginatedResult<ProductDocument>> {
    const filter: FilterQuery<Product> = { tenantId };

    if (query.status) filter.status = query.status;
    if (query.categoryId) filter.categoryId = new Types.ObjectId(query.categoryId);
    if (query.tag) filter.tags = query.tag;
    if (query.isFeatured !== undefined) filter.isFeatured = query.isFeatured;

    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      filter.basePriceInCents = {};
      if (query.minPrice !== undefined) filter.basePriceInCents.$gte = query.minPrice;
      if (query.maxPrice !== undefined) filter.basePriceInCents.$lte = query.maxPrice;
    }

    if (query.search) {
      filter.$text = { $search: query.search };
    }

    const sortField = query.sortBy ?? 'createdAt';
    const sortDir = query.sortOrder === 'asc' ? 1 : -1;
    const sortQuery: Record<string, 1 | -1> = {};

    if (query.search) {
      sortQuery['score'] = { $meta: 'textScore' } as unknown as -1;
    }
    sortQuery[sortField] = sortDir;

    const [data, total] = await Promise.all([
      this.productModel
        .find(filter)
        .sort(sortQuery)
        .skip(query.skip)
        .limit(query.limit)
        .populate('categoryId', 'name slug')
        .lean()
        .exec(),
      this.productModel.countDocuments(filter),
    ]);

    return {
      data: data as unknown as ProductDocument[],
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.ceil(total / query.limit),
        hasNextPage: query.page * query.limit < total,
        hasPrevPage: query.page > 1,
      },
    };
  }

  // ─── Find by ID ───────────────────────────────────────────────────────────
  async findById(tenantId: string, id: string): Promise<ProductDocument> {
    const product = await this.productModel
      .findOne({ _id: id, tenantId })
      .populate('categoryId', 'name slug')
      .lean()
      .exec();
    if (!product) throw new NotFoundException('Product not found');
    return product as ProductDocument;
  }

  // ─── Find by Slug (public storefront) ─────────────────────────────────────
  async findBySlug(tenantId: string, slug: string): Promise<ProductDocument> {
    const product = await this.productModel
      .findOne({ tenantId, slug, status: ProductStatus.ACTIVE })
      .populate('categoryId', 'name slug')
      .lean()
      .exec();
    if (!product) throw new NotFoundException('Product not found');

    // Increment view count asynchronously
    this.productModel
      .updateOne({ _id: product._id }, { $inc: { viewCount: 1 } })
      .exec()
      .catch(() => {});

    return product as ProductDocument;
  }

  // ─── Update ───────────────────────────────────────────────────────────────
  async update(
    tenantId: string,
    id: string,
    dto: UpdateProductDto,
  ): Promise<ProductDocument> {
    const updateData: Record<string, unknown> = { ...dto };

    if (dto.status === ProductStatus.ACTIVE) {
      const existing = await this.findById(tenantId, id);
      if (!existing.publishedAt) {
        updateData['publishedAt'] = new Date();
      }
    }

    const product = await this.productModel
      .findOneAndUpdate(
        { _id: id, tenantId },
        { $set: updateData },
        { new: true, runValidators: true },
      )
      .lean()
      .exec();

    if (!product) throw new NotFoundException('Product not found');
    return product as ProductDocument;
  }

  // ─── Add Variant ──────────────────────────────────────────────────────────
  async addVariant(
    tenantId: string,
    productId: string,
    dto: CreateVariantDto,
  ): Promise<ProductDocument> {
    await this.assertSkusUnique(tenantId, [dto.sku]);

    const product = await this.productModel
      .findOneAndUpdate(
        { _id: productId, tenantId },
        { $push: { variants: dto } },
        { new: true },
      )
      .lean()
      .exec();

    if (!product) throw new NotFoundException('Product not found');
    return product as ProductDocument;
  }

  // ─── Update Variant ───────────────────────────────────────────────────────
  async updateVariant(
    tenantId: string,
    productId: string,
    variantId: string,
    dto: Partial<CreateVariantDto>,
  ): Promise<ProductDocument> {
    const setFields: Record<string, unknown> = {};
    Object.entries(dto).forEach(([key, value]) => {
      setFields[`variants.$.${key}`] = value;
    });

    const product = await this.productModel
      .findOneAndUpdate(
        { _id: productId, tenantId, 'variants._id': variantId },
        { $set: setFields },
        { new: true },
      )
      .lean()
      .exec();

    if (!product) throw new NotFoundException('Product or variant not found');
    return product as ProductDocument;
  }

  // ─── Remove Variant ───────────────────────────────────────────────────────
  async removeVariant(
    tenantId: string,
    productId: string,
    variantId: string,
  ): Promise<ProductDocument> {
    const product = await this.productModel.findOne({ _id: productId, tenantId });
    if (!product) throw new NotFoundException('Product not found');
    if (product.variants.length <= 1) {
      throw new BadRequestException('A product must have at least one variant');
    }

    const updated = await this.productModel
      .findOneAndUpdate(
        { _id: productId, tenantId },
        { $pull: { variants: { _id: new Types.ObjectId(variantId) } } },
        { new: true },
      )
      .lean()
      .exec();

    return updated as ProductDocument;
  }

  // ─── Delete ───────────────────────────────────────────────────────────────
  async remove(tenantId: string, id: string): Promise<void> {
    const result = await this.productModel
      .findOneAndUpdate(
        { _id: id, tenantId },
        { $set: { status: ProductStatus.ARCHIVED } },
      )
      .exec();
    if (!result) throw new NotFoundException('Product not found');
  }

  // ─── Bulk Status Update ───────────────────────────────────────────────────
  async bulkUpdateStatus(
    tenantId: string,
    ids: string[],
    status: ProductStatus,
  ): Promise<{ modifiedCount: number }> {
    const result = await this.productModel.updateMany(
      { _id: { $in: ids }, tenantId },
      { $set: { status } },
    );
    return { modifiedCount: result.modifiedCount };
  }

  // ─── Private Helpers ──────────────────────────────────────────────────────
  private generateSlug(name: string): string {
    return slugify(name, { lower: true, strict: true, trim: true });
  }

  private async assertSkusUnique(
    tenantId: string,
    skus: string[],
  ): Promise<void> {
    const existing = await this.productModel
      .findOne({ tenantId, 'variants.sku': { $in: skus } })
      .lean();
    if (existing) {
      throw new ConflictException(
        `One or more SKUs already exist in this store: ${skus.join(', ')}`,
      );
    }
  }
}
