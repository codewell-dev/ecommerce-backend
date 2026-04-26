import {
  Injectable, NotFoundException, BadRequestException, Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Product, ProductDocument } from '../products/schemas/product.schema';
import { InventoryLog, InventoryLogDocument } from './schemas/inventory-log.schema';
import { InventoryChangeReason } from '../../common/types';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class AdjustStockDto {
  productId: string;
  variantId: string;
  delta: number;               // positive = add, negative = remove
  reason: InventoryChangeReason;
  note?: string;
}

export class BulkAdjustStockDto {
  adjustments: AdjustStockDto[];
}

const LOW_STOCK_THRESHOLD = 5;

@Injectable()
export class InventoryService {
  private readonly logger = new Logger(InventoryService.name);

  constructor(
    @InjectModel(Product.name) private productModel: Model<ProductDocument>,
    @InjectModel(InventoryLog.name) private logModel: Model<InventoryLogDocument>,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  // ─── Adjust Stock ─────────────────────────────────────────────────────────
  async adjustStock(
    tenantId: string,
    dto: AdjustStockDto,
    performedBy: string,
  ): Promise<{ sku: string; stockBefore: number; stockAfter: number }> {
    const product = await this.productModel.findOne({
      _id: dto.productId, tenantId,
    });
    if (!product) throw new NotFoundException('Product not found');

    const variantIdx = product.variants.findIndex(
      (v) => v._id?.toString() === dto.variantId,
    );
    if (variantIdx < 0) throw new NotFoundException('Variant not found');

    const variant = product.variants[variantIdx];
    const stockBefore = variant.stock;
    const stockAfter = stockBefore + dto.delta;

    if (stockAfter < 0) {
      throw new BadRequestException(
        `Cannot reduce stock below 0. Current: ${stockBefore}, Delta: ${dto.delta}`,
      );
    }

    // Atomic update
    await this.productModel.updateOne(
      { _id: dto.productId, tenantId, 'variants._id': dto.variantId },
      { $inc: { 'variants.$.stock': dto.delta } },
    );

    // Write audit log
    await new this.logModel({
      tenantId,
      productId: new Types.ObjectId(dto.productId),
      variantId: new Types.ObjectId(dto.variantId),
      sku: variant.sku,
      reason: dto.reason,
      delta: dto.delta,
      stockBefore,
      stockAfter,
      note: dto.note,
      performedBy,
    }).save();

    // Check low stock threshold
    if (stockAfter <= LOW_STOCK_THRESHOLD && stockBefore > LOW_STOCK_THRESHOLD) {
      this.eventEmitter.emit('inventory.low-stock', {
        tenantId,
        productId: dto.productId,
        variantId: dto.variantId,
        sku: variant.sku,
        stock: stockAfter,
      });
      this.logger.warn(`Low stock alert: ${variant.sku} @ ${tenantId} (${stockAfter} remaining)`);
    }

    // Out of stock
    if (stockAfter === 0) {
      this.eventEmitter.emit('inventory.out-of-stock', {
        tenantId, productId: dto.productId, sku: variant.sku,
      });
    }

    return { sku: variant.sku, stockBefore, stockAfter };
  }

  // ─── Bulk Adjust ──────────────────────────────────────────────────────────
  async bulkAdjust(
    tenantId: string,
    dto: BulkAdjustStockDto,
    performedBy: string,
  ): Promise<{ results: unknown[]; errors: unknown[] }> {
    const results: unknown[] = [];
    const errors: unknown[] = [];

    for (const adjustment of dto.adjustments) {
      try {
        const result = await this.adjustStock(tenantId, adjustment, performedBy);
        results.push({ ...adjustment, ...result });
      } catch (err) {
        errors.push({
          ...adjustment,
          error: err instanceof Error ? err.message : 'Unknown error',
        });
      }
    }

    return { results, errors };
  }

  // ─── Get Stock Levels ─────────────────────────────────────────────────────
  async getStockLevels(
    tenantId: string,
    pagination: PaginationDto,
    lowStockOnly = false,
  ): Promise<unknown> {
    const pipeline: any[] = [
      { $match: { tenantId, status: { $ne: 'archived' } } },
      { $unwind: '$variants' },
      ...(lowStockOnly
        ? [{ $match: { 'variants.stock': { $lte: LOW_STOCK_THRESHOLD } } }]
        : []),
      {
        $project: {
          productId: '$_id',
          productName: '$name',
          variantId: '$variants._id',
          sku: '$variants.sku',
          attributes: '$variants.attributes',
          stock: '$variants.stock',
          reservedStock: '$variants.reservedStock',
          availableStock: {
            $subtract: ['$variants.stock', '$variants.reservedStock'],
          },
          isLowStock: { $lte: ['$variants.stock', LOW_STOCK_THRESHOLD] },
          isOutOfStock: { $eq: ['$variants.stock', 0] },
        },
      },
      { $sort: { stock: 1 } },
      { $skip: pagination.skip },
      { $limit: pagination.limit },
    ];

    return this.productModel.aggregate(pipeline).exec();
  }

  // ─── Get Audit Log ────────────────────────────────────────────────────────
  async getAuditLog(
    tenantId: string,
    productId: string,
    variantId?: string,
    pagination: PaginationDto = new PaginationDto(),
  ) {
    const filter: Record<string, unknown> = {
      tenantId,
      productId: new Types.ObjectId(productId),
    };
    if (variantId) filter.variantId = new Types.ObjectId(variantId);

    const [data, total] = await Promise.all([
      this.logModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean()
        .exec(),
      this.logModel.countDocuments(filter),
    ]);

    return {
      data,
      meta: {
        total,
        page: pagination.page,
        limit: pagination.limit,
        totalPages: Math.ceil(total / pagination.limit),
        hasNextPage: pagination.page * pagination.limit < total,
        hasPrevPage: pagination.page > 1,
      },
    };
  }
}
