import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type ShippingMethodDocument = ShippingMethod & Document;

@Schema({ _id: false })
export class ShippingZoneCondition {
  @Prop({ type: [String], default: [] }) countries: string[];
  @Prop({ type: [String], default: [] }) states: string[];
  @Prop() minOrderValueInCents?: number;
  @Prop() maxOrderValueInCents?: number;
  @Prop() minWeightGrams?: number;
  @Prop() maxWeightGrams?: number;
}

@Schema({ timestamps: true, collection: 'shipping_methods' })
export class ShippingMethod {
  _id: Types.ObjectId;

  @Prop({ required: true, index: true }) tenantId: string;
  @Prop({ required: true }) name: string;           // e.g. "Standard Shipping"
  @Prop() description?: string;
  @Prop() carrierName?: string;                     // e.g. "FedEx"

  @Prop({ required: true, min: 0 }) rateInCents: number;
  @Prop({ default: false }) isFreeShipping: boolean;
  @Prop() freeShippingThresholdInCents?: number;    // free if order > threshold

  @Prop() estimatedDaysMin?: number;
  @Prop() estimatedDaysMax?: number;

  @Prop({ type: ShippingZoneCondition, default: () => ({}) })
  conditions: ShippingZoneCondition;

  @Prop({ default: true }) isActive: boolean;
  @Prop({ default: 0 }) sortOrder: number;

  createdAt: Date;
  updatedAt: Date;
}

export const ShippingMethodSchema = SchemaFactory.createForClass(ShippingMethod);
ShippingMethodSchema.index({ tenantId: 1, isActive: 1, sortOrder: 1 });
