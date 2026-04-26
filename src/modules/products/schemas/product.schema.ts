import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { ProductStatus } from '../../../common/types';

export type ProductDocument = Product & Document;

// ─── Embedded: Product Image ──────────────────────────────────────────────────
@Schema({ _id: false })
export class ProductImage {
  @Prop({ required: true }) url: string;
  @Prop() altText?: string;
  @Prop({ default: 0 }) sortOrder: number;
  @Prop({ default: false }) isPrimary: boolean;
}

// ─── Embedded: Product Attribute (e.g. Color, Size) ──────────────────────────
@Schema({ _id: false })
export class ProductAttribute {
  @Prop({ required: true }) name: string;   // e.g. "Color"
  @Prop({ required: true }) value: string;  // e.g. "Red"
}

// ─── Embedded: Variant (SKU-level entity) ─────────────────────────────────────
@Schema({ _id: true, timestamps: true })
export class ProductVariant {
  _id: Types.ObjectId;

  @Prop({ required: true }) sku: string;

  @Prop({ type: [ProductAttribute], default: [] })
  attributes: ProductAttribute[];  // e.g. [{name: "Color", value: "Red"}, {name: "Size", value: "M"}]

  @Prop({ required: true, min: 0 }) priceInCents: number;
  @Prop({ min: 0 }) comparePriceInCents?: number;
  @Prop({ min: 0 }) costInCents?: number;

  @Prop({ default: 0 }) stock: number;
  @Prop({ default: 0 }) reservedStock: number; // stock held for pending orders

  get availableStock(): number {
    return this.stock - this.reservedStock;
  }

  @Prop() barcode?: string;
  @Prop() weight?: number;        // in grams
  @Prop() weightUnit?: string;    // g | kg | oz | lb

  @Prop({ default: true }) isActive: boolean;
  @Prop({ type: [ProductImage], default: [] }) images: ProductImage[];
}

// ─── Embedded: SEO Meta ───────────────────────────────────────────────────────
@Schema({ _id: false })
export class ProductSeo {
  @Prop() metaTitle?: string;
  @Prop() metaDescription?: string;
  @Prop({ type: [String], default: [] }) keywords: string[];
}

// ─── Embedded: Dimensions ────────────────────────────────────────────────────
@Schema({ _id: false })
export class ProductDimensions {
  @Prop() length?: number;
  @Prop() width?: number;
  @Prop() height?: number;
  @Prop() unit?: string;  // cm | in
}

// ─── Main Product Schema ──────────────────────────────────────────────────────
@Schema({
  timestamps: true,
  collection: 'products',
})
export class Product {
  _id: Types.ObjectId;

  @Prop({ required: true, index: true }) tenantId: string;

  @Prop({ required: true, trim: true }) name: string;

  @Prop({ required: true, lowercase: true, trim: true })
  slug: string;

  @Prop({ trim: true }) description?: string;
  @Prop({ trim: true }) shortDescription?: string;

  @Prop({ type: Types.ObjectId, ref: 'Category', index: true })
  categoryId?: Types.ObjectId;

  @Prop({ type: [String], default: [], index: true })
  tags: string[];

  @Prop({ default: ProductStatus.DRAFT, index: true })
  status: ProductStatus;

  @Prop({ type: [ProductVariant], default: [] })
  variants: ProductVariant[];

  // Denormalized for fast queries (from first active variant)
  @Prop({ min: 0 }) basePriceInCents: number;
  @Prop({ min: 0 }) compareBasePriceInCents?: number;

  @Prop({ type: [ProductImage], default: [] })
  images: ProductImage[];

  @Prop({ type: ProductSeo, default: () => ({}) })
  seo: ProductSeo;

  @Prop({ type: ProductDimensions, default: () => ({}) })
  dimensions: ProductDimensions;

  @Prop() vendor?: string;
  @Prop() brand?: string;

  @Prop({ default: false }) isFeatured: boolean;
  @Prop({ default: false }) isDigital: boolean;
  @Prop({ default: true }) requiresShipping: boolean;

  // Aggregate stats (updated via background jobs)
  @Prop({ default: 0 }) totalSold: number;
  @Prop({ default: 0 }) totalRevenue: number;
  @Prop({ default: 0 }) viewCount: number;
  @Prop({ default: 0 }) reviewCount: number;
  @Prop({ default: 0 }) averageRating: number;

  @Prop() publishedAt?: Date;

  createdAt: Date;
  updatedAt: Date;
}

export const ProductSchema = SchemaFactory.createForClass(Product);

// ─── Indexes ──────────────────────────────────────────────────────────────────
ProductSchema.index({ tenantId: 1, slug: 1 }, { unique: true });
ProductSchema.index({ tenantId: 1, status: 1 });
ProductSchema.index({ tenantId: 1, categoryId: 1, status: 1 });
ProductSchema.index({ tenantId: 1, isFeatured: 1, status: 1 });
ProductSchema.index({ tenantId: 1, tags: 1 });
ProductSchema.index({ tenantId: 1, basePriceInCents: 1 });
ProductSchema.index({ tenantId: 1, createdAt: -1 });
ProductSchema.index({ tenantId: 1, totalSold: -1 });
ProductSchema.index(
  { tenantId: 1, name: 'text', description: 'text', tags: 'text' },
  { weights: { name: 10, tags: 5, description: 1 }, name: 'product_text_search' },
);
ProductSchema.index({ 'variants.sku': 1, tenantId: 1 });
