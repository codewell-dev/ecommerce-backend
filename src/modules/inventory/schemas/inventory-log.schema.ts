import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { InventoryChangeReason } from '../../../common/types';

export type InventoryLogDocument = InventoryLog & Document;

@Schema({ timestamps: true, collection: 'inventory_logs' })
export class InventoryLog {
  _id: Types.ObjectId;

  @Prop({ required: true, index: true }) tenantId: string;
  @Prop({ required: true, type: Types.ObjectId, index: true }) productId: Types.ObjectId;
  @Prop({ required: true, type: Types.ObjectId, index: true }) variantId: Types.ObjectId;
  @Prop({ required: true }) sku: string;

  @Prop({ required: true }) reason: InventoryChangeReason;
  @Prop({ required: true }) delta: number;           // +/- change
  @Prop({ required: true }) stockBefore: number;
  @Prop({ required: true }) stockAfter: number;

  @Prop({ type: Types.ObjectId, ref: 'Order' }) orderId?: Types.ObjectId;
  @Prop() note?: string;
  @Prop() performedBy?: string;  // userId or 'system'

  createdAt: Date;
  updatedAt: Date;
}

export const InventoryLogSchema = SchemaFactory.createForClass(InventoryLog);
InventoryLogSchema.index({ tenantId: 1, productId: 1, createdAt: -1 });
InventoryLogSchema.index({ tenantId: 1, variantId: 1, createdAt: -1 });
InventoryLogSchema.index({ tenantId: 1, reason: 1 });
