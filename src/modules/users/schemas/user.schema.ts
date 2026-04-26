import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { UserRole } from '../../../common/types';

export type UserDocument = User & Document;

@Schema({ _id: false })
export class UserAddress {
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
  @Prop({ default: false }) isDefault: boolean;
}

@Schema({ _id: false })
export class UserProfile {
  @Prop() firstName?: string;
  @Prop() lastName?: string;
  @Prop() phone?: string;
  @Prop() avatarUrl?: string;
  @Prop() dateOfBirth?: Date;
  @Prop({ type: [UserAddress], default: [] }) addresses: UserAddress[];
}

@Schema({
  timestamps: true,
  collection: 'users',
})
export class User {
  _id: Types.ObjectId;

  @Prop({
    required: true,
    index: true,
    trim: true,
    lowercase: true,
  })
  tenantId: string;

  @Prop({
    required: true,
    lowercase: true,
    trim: true,
  })
  email: string;

  @Prop({ required: true, select: false })
  password: string;

  @Prop({ default: UserRole.CUSTOMER })
  role: UserRole;

  @Prop({ type: UserProfile, default: () => ({}) })
  profile: UserProfile;

  @Prop({ default: true })
  isActive: boolean;

  @Prop({ default: false })
  isEmailVerified: boolean;

  @Prop()
  emailVerifiedAt?: Date;

  @Prop({ select: false })
  refreshToken?: string;

  @Prop()
  lastLoginAt?: Date;

  @Prop({ default: 0 })
  loginCount: number;

  @Prop()
  passwordChangedAt?: Date;

  @Prop({ select: false })
  passwordResetToken?: string;

  @Prop()
  passwordResetExpiresAt?: Date;

  // Stripe customer id per tenant
  @Prop()
  stripeCustomerId?: string;

  createdAt: Date;
  updatedAt: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);

// ─── Compound Indexes ─────────────────────────────────────────────────────────
UserSchema.index({ tenantId: 1, email: 1 }, { unique: true });
UserSchema.index({ tenantId: 1, role: 1 });
UserSchema.index({ tenantId: 1, isActive: 1 });
UserSchema.index({ tenantId: 1, createdAt: -1 });
UserSchema.index({ stripeCustomerId: 1 }, { sparse: true });
