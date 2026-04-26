import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { TenantStatus, TenantPlan, Currency } from '../../../common/types';

export type TenantDocument = Tenant & Document;

@Schema({ _id: false })
export class TenantSettings {
  @Prop({ default: Currency.USD })
  currency: Currency;

  @Prop({ default: 'en' })
  language: string;

  @Prop({ default: 'UTC' })
  timezone: string;

  @Prop({ default: false })
  taxIncluded: boolean;

  @Prop({ default: 0 })
  taxRate: number; // percentage, e.g. 21

  @Prop({ default: true })
  allowGuestCheckout: boolean;

  @Prop({ default: false })
  requireEmailVerification: boolean;

  @Prop({ type: [String], default: [] })
  allowedCountries: string[];

  @Prop({ default: '' })
  customDomain: string;

  @Prop({ default: '' })
  logoUrl: string;

  @Prop({ default: '' })
  faviconUrl: string;

  @Prop({ type: Object, default: {} })
  theme: Record<string, string>;
}

@Schema({ _id: false })
export class TenantLimits {
  @Prop({ default: 100 })
  maxProducts: number;

  @Prop({ default: 5 })
  maxAdminUsers: number;

  @Prop({ default: 1 })
  maxStorefronts: number;

  @Prop({ default: 1000 })
  maxOrdersPerMonth: number;
}

@Schema({ _id: false })
export class TenantBilling {
  @Prop()
  stripeCustomerId?: string;

  @Prop()
  stripeSubscriptionId?: string;

  @Prop()
  currentPeriodEnd?: Date;

  @Prop()
  cancelAtPeriodEnd?: boolean;
}

@Schema({
  timestamps: true,
  collection: 'tenants',
})
export class Tenant {
  _id: Types.ObjectId;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    match: /^[a-z0-9-]+$/,
    index: true,
  })
  slug: string; // used as tenantId in headers

  @Prop({ required: true, lowercase: true })
  email: string;

  @Prop({ default: TenantStatus.TRIAL, index: true })
  status: TenantStatus;

  @Prop({ default: TenantPlan.FREE, index: true })
  plan: TenantPlan;

  @Prop({ type: TenantSettings, default: () => ({}) })
  settings: TenantSettings;

  @Prop({ type: TenantLimits, default: () => ({}) })
  limits: TenantLimits;

  @Prop({ type: TenantBilling, default: () => ({}) })
  billing: TenantBilling;

  @Prop()
  trialEndsAt?: Date;

  @Prop()
  suspendedAt?: Date;

  @Prop()
  suspendReason?: string;

  createdAt: Date;
  updatedAt: Date;
}

export const TenantSchema = SchemaFactory.createForClass(Tenant);

// Indexes
TenantSchema.index({ slug: 1 }, { unique: true });
TenantSchema.index({ status: 1, plan: 1 });
TenantSchema.index({ 'billing.stripeCustomerId': 1 }, { sparse: true });
