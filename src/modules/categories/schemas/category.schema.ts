import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type CategoryDocument = Category & Document;

@Schema({ timestamps: true, collection: 'categories' })
export class Category {
  _id: Types.ObjectId;

  @Prop({ required: true, index: true }) tenantId: string;
  @Prop({ required: true }) name: string;
  @Prop({ required: true }) slug: string;
  @Prop() description?: string;
  @Prop() imageUrl?: string;

  @Prop({ type: Types.ObjectId, ref: 'Category', default: null, index: true })
  parentId: Types.ObjectId | null;

  // Materialized path for efficient subtree queries
  @Prop({ type: [Types.ObjectId], default: [] }) ancestors: Types.ObjectId[];

  @Prop({ default: 0 }) depth: number;      // 0 = root
  @Prop({ default: 0 }) sortOrder: number;
  @Prop({ default: true }) isActive: boolean;

  // Denormalized counters
  @Prop({ default: 0 }) productCount: number;

  // SEO
  @Prop() metaTitle?: string;
  @Prop() metaDescription?: string;

  createdAt: Date;
  updatedAt: Date;
}

export const CategorySchema = SchemaFactory.createForClass(Category);

CategorySchema.index({ tenantId: 1, slug: 1 }, { unique: true });
CategorySchema.index({ tenantId: 1, parentId: 1 });
CategorySchema.index({ tenantId: 1, ancestors: 1 });
CategorySchema.index({ tenantId: 1, isActive: 1, sortOrder: 1 });
