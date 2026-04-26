import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import slugify from 'slugify';
import { Category, CategoryDocument } from './schemas/category.schema';

export class CreateCategoryDto {
  name: string;
  description?: string;
  imageUrl?: string;
  parentId?: string;
  sortOrder?: number;
  metaTitle?: string;
  metaDescription?: string;
}

@Injectable()
export class CategoriesService {
  constructor(
    @InjectModel(Category.name) private categoryModel: Model<CategoryDocument>,
  ) {}

  async create(tenantId: string, dto: CreateCategoryDto): Promise<CategoryDocument> {
    const slug = slugify(dto.name, { lower: true, strict: true });
    const exists = await this.categoryModel.findOne({ tenantId, slug }).lean();
    if (exists) throw new ConflictException(`Category slug '${slug}' already exists`);

    let ancestors: Types.ObjectId[] = [];
    let depth = 0;

    if (dto.parentId) {
      const parent = await this.categoryModel.findOne({ _id: dto.parentId, tenantId }).lean();
      if (!parent) throw new NotFoundException('Parent category not found');
      ancestors = [...parent.ancestors, parent._id];
      depth = parent.depth + 1;
    }

    const category = await new this.categoryModel({
      tenantId, ...dto, slug, ancestors, depth,
      parentId: dto.parentId ? new Types.ObjectId(dto.parentId) : null,
    }).save();

    return category;
  }

  async findAll(tenantId: string): Promise<CategoryDocument[]> {
    return this.categoryModel
      .find({ tenantId, isActive: true })
      .sort({ depth: 1, sortOrder: 1, name: 1 })
      .lean()
      .exec() as unknown as CategoryDocument[];
  }

  async getTree(tenantId: string): Promise<unknown> {
    const all = await this.findAll(tenantId);
    return this.buildTree(all as unknown as (Category & { _id: Types.ObjectId })[]);
  }

  async findById(tenantId: string, id: string): Promise<CategoryDocument> {
    const cat = await this.categoryModel.findOne({ _id: id, tenantId }).lean().exec();
    if (!cat) throw new NotFoundException('Category not found');
    return cat as CategoryDocument;
  }

  async update(tenantId: string, id: string, dto: Partial<CreateCategoryDto>): Promise<CategoryDocument> {
    const cat = await this.categoryModel
      .findOneAndUpdate({ _id: id, tenantId }, { $set: dto }, { new: true })
      .lean().exec();
    if (!cat) throw new NotFoundException('Category not found');
    return cat as CategoryDocument;
  }

  async remove(tenantId: string, id: string): Promise<void> {
    const children = await this.categoryModel.countDocuments({
      tenantId,
      ancestors: new Types.ObjectId(id),
    });
    if (children > 0) throw new ConflictException('Cannot delete category with sub-categories');
    await this.categoryModel.findOneAndDelete({ _id: id, tenantId });
  }

  private buildTree(
    items: (Category & { _id: Types.ObjectId })[],
    parentId: Types.ObjectId | null = null,
  ): unknown[] {
    return items
      .filter((i) => String(i.parentId) === String(parentId))
      .map((i) => ({
        ...i,
        children: this.buildTree(items, i._id),
      }));
  }
}
