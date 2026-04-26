import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import {
  OrderStatus,
  PaymentStatus,
  PaymentMethod,
  ShippingStatus,
  Currency,
} from '../../../common/types';

export type OrderDocument = Order & Document;

// ─── Embedded: Snapshot of ordered item (immutable after creation) ────────────
@Schema({ _id: false })
export class OrderItemSnapshot {
  @Prop({ required: true, type: Types.ObjectId }) productId: Types.ObjectId;
  @Prop({ required: true, type: Types.ObjectId }) variantId: Types.ObjectId;
  @Prop({ required: true }) sku: string;
  @Prop({ required: true }) productName: string;
  @Prop({ required: true }) variantName: string; // e.g. "Red / M"
  @Prop() imageUrl?: string;
  @Prop({ required: true, min: 0 }) unitPriceInCents: number;
  @Prop() comparePriceInCents?: number;
  @Prop({ required: true, min: 1 }) quantity: number;
  @Prop({ required: true, min: 0 }) subtotalInCents: number;
  @Prop({ type: [Object], default: [] }) attributes: { name: string; value: string }[];
}

// ─── Embedded: Shipping Address snapshot ─────────────────────────────────────
@Schema({ _id: false })
export class OrderAddress {
  @Prop({ required: true }) firstName: string;
  @Prop({ required: true }) lastName: string;
  @Prop() company?: string;
  @Prop({ required: true }) line1: string;
  @Prop() line2?: string;
  @Prop({ required: true }) city: string;
  @Prop({ required: true }) state: string;
  @Prop({ required: true }) postalCode: string;
  @Prop({ required: true }) country: string;
  @Prop() phone?: string;

  get fullName(): string {
    return `${this.firstName} ${this.lastName}`;
  }
}

// ─── Embedded: Payment information snapshot ───────────────────────────────────
@Schema({ _id: false })
export class OrderPayment {
  @Prop({ required: true }) method: PaymentMethod;
  @Prop({ default: PaymentStatus.PENDING }) status: PaymentStatus;
  @Prop() stripePaymentIntentId?: string;
  @Prop() stripeChargeId?: string;
  @Prop() last4?: string;          // card last 4 digits
  @Prop() cardBrand?: string;      // visa, mastercard, etc.
  @Prop() paidAt?: Date;
  @Prop() failureReason?: string;
  @Prop({ default: 0 }) amountPaidInCents: number;
  @Prop({ default: 0 }) amountRefundedInCents: number;
}

// ─── Embedded: Shipping information ──────────────────────────────────────────
@Schema({ _id: false })
export class OrderShipping {
  @Prop() methodId?: string;
  @Prop() methodName?: string;       // e.g. "Standard Shipping"
  @Prop() carrierName?: string;      // e.g. "FedEx"
  @Prop() trackingNumber?: string;
  @Prop() trackingUrl?: string;
  @Prop({ default: ShippingStatus.PENDING }) status: ShippingStatus;
  @Prop({ default: 0 }) costInCents: number;
  @Prop() estimatedDeliveryDate?: Date;
  @Prop() shippedAt?: Date;
  @Prop() deliveredAt?: Date;
  @Prop() labelUrl?: string;
}

// ─── Embedded: Status history entry ──────────────────────────────────────────
@Schema({ _id: false })
export class OrderStatusHistory {
  @Prop({ required: true }) status: OrderStatus;
  @Prop({ required: true, default: () => new Date() }) changedAt: Date;
  @Prop() note?: string;
  @Prop() changedBy?: string; // userId or 'system'
}

// ─── Embedded: Price breakdown ────────────────────────────────────────────────
@Schema({ _id: false })
export class OrderPricing {
  @Prop({ required: true, min: 0 }) subtotalInCents: number;
  @Prop({ default: 0 })            shippingInCents: number;
  @Prop({ default: 0 })            taxInCents: number;
  @Prop({ default: 0 })            discountInCents: number;
  @Prop({ required: true, min: 0 }) totalInCents: number;
  @Prop({ required: true })        currency: Currency;
  @Prop()                          couponCode?: string;
  @Prop()                          taxRate?: number;  // percentage
}

// ─── Main Order Schema ────────────────────────────────────────────────────────
@Schema({ timestamps: true, collection: 'orders' })
export class Order {
  _id: Types.ObjectId;

  @Prop({ required: true, index: true })      tenantId: string;
  @Prop({ required: true, unique: true })     orderNumber: string; // e.g. ORD-2024-00001

  @Prop({ type: Types.ObjectId, ref: 'User', index: true }) userId?: Types.ObjectId;
  @Prop() guestEmail?: string;  // for guest checkout

  @Prop({ default: OrderStatus.PENDING, index: true })
  status: OrderStatus;

  @Prop({ type: [OrderItemSnapshot], required: true })
  items: OrderItemSnapshot[];

  @Prop({ type: OrderAddress, required: true })
  shippingAddress: OrderAddress;

  @Prop({ type: OrderAddress })
  billingAddress?: OrderAddress;

  @Prop({ type: OrderPricing, required: true })
  pricing: OrderPricing;

  @Prop({ type: OrderPayment, required: true })
  payment: OrderPayment;

  @Prop({ type: OrderShipping, default: () => ({}) })
  shipping: OrderShipping;

  @Prop({ type: [OrderStatusHistory], default: [] })
  statusHistory: OrderStatusHistory[];

  @Prop() notes?: string;            // customer note
  @Prop() internalNotes?: string;    // admin-only note

  @Prop() cancelledAt?: Date;
  @Prop() cancelReason?: string;
  @Prop() completedAt?: Date;

  // Source tracking
  @Prop() source?: string;     // web, mobile, admin, api
  @Prop() ipAddress?: string;
  @Prop() userAgent?: string;

  createdAt: Date;
  updatedAt: Date;
}

export const OrderSchema = SchemaFactory.createForClass(Order);

// ─── Indexes ──────────────────────────────────────────────────────────────────
OrderSchema.index({ tenantId: 1, orderNumber: 1 }, { unique: true });
OrderSchema.index({ tenantId: 1, status: 1, createdAt: -1 });
OrderSchema.index({ tenantId: 1, userId: 1, createdAt: -1 });
OrderSchema.index({ tenantId: 1, 'payment.stripePaymentIntentId': 1 }, { sparse: true });
OrderSchema.index({ tenantId: 1, 'payment.status': 1 });
OrderSchema.index({ tenantId: 1, guestEmail: 1 });
OrderSchema.index({ tenantId: 1, createdAt: -1 });

// Auto-generate order number
OrderSchema.pre('save', async function (next) {
  if (this.isNew && !this.orderNumber) {
    const year = new Date().getFullYear();
    const count = await (this.constructor as any).countDocuments({
      tenantId: this.tenantId,
    });
    this.orderNumber = `ORD-${year}-${String(count + 1).padStart(5, '0')}`;
  }
  next();
});
