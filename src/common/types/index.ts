import { Types } from 'mongoose';

// ─── Base Entity ──────────────────────────────────────────────────────────────
export interface BaseEntity {
  _id: Types.ObjectId;
  tenantId: string;
  createdAt: Date;
  updatedAt: Date;
}

// ─── Pagination ───────────────────────────────────────────────────────────────
export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface PaginatedResult<T> {
  data: T[];
  meta: PaginationMeta;
}

// ─── User Roles ───────────────────────────────────────────────────────────────
export enum UserRole {
  SUPER_ADMIN = 'super_admin',    // Platform-level admin
  TENANT_ADMIN = 'tenant_admin',  // Store owner
  STORE_MANAGER = 'store_manager',
  CUSTOMER = 'customer',
}

// ─── Order Status State Machine ───────────────────────────────────────────────
export enum OrderStatus {
  PENDING       = 'pending',
  CONFIRMED     = 'confirmed',
  PROCESSING    = 'processing',
  SHIPPED       = 'shipped',
  OUT_FOR_DELIVERY = 'out_for_delivery',
  DELIVERED     = 'delivered',
  CANCELLED     = 'cancelled',
  REFUND_REQUESTED = 'refund_requested',
  REFUNDED      = 'refunded',
  FAILED        = 'failed',
}

// Valid transitions for the order state machine
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  [OrderStatus.PENDING]:           [OrderStatus.CONFIRMED, OrderStatus.CANCELLED, OrderStatus.FAILED],
  [OrderStatus.CONFIRMED]:         [OrderStatus.PROCESSING, OrderStatus.CANCELLED],
  [OrderStatus.PROCESSING]:        [OrderStatus.SHIPPED, OrderStatus.CANCELLED],
  [OrderStatus.SHIPPED]:           [OrderStatus.OUT_FOR_DELIVERY, OrderStatus.DELIVERED],
  [OrderStatus.OUT_FOR_DELIVERY]:  [OrderStatus.DELIVERED],
  [OrderStatus.DELIVERED]:         [OrderStatus.REFUND_REQUESTED],
  [OrderStatus.CANCELLED]:         [],
  [OrderStatus.REFUND_REQUESTED]:  [OrderStatus.REFUNDED],
  [OrderStatus.REFUNDED]:          [],
  [OrderStatus.FAILED]:            [OrderStatus.PENDING],
};

// ─── Payment Status ───────────────────────────────────────────────────────────
export enum PaymentStatus {
  PENDING    = 'pending',
  PROCESSING = 'processing',
  SUCCEEDED  = 'succeeded',
  FAILED     = 'failed',
  CANCELLED  = 'cancelled',
  REFUNDED   = 'refunded',
  PARTIALLY_REFUNDED = 'partially_refunded',
}

// ─── Payment Method ───────────────────────────────────────────────────────────
export enum PaymentMethod {
  STRIPE_CARD    = 'stripe_card',
  STRIPE_SEPA    = 'stripe_sepa',
  PAYPAL         = 'paypal',
  CASH_ON_DELIVERY = 'cash_on_delivery',
  BANK_TRANSFER  = 'bank_transfer',
}

// ─── Product Status ───────────────────────────────────────────────────────────
export enum ProductStatus {
  DRAFT     = 'draft',
  ACTIVE    = 'active',
  ARCHIVED  = 'archived',
  OUT_OF_STOCK = 'out_of_stock',
}

// ─── Inventory Change Reason ──────────────────────────────────────────────────
export enum InventoryChangeReason {
  SALE           = 'sale',
  RETURN         = 'return',
  RESTOCK        = 'restock',
  ADJUSTMENT     = 'adjustment',
  DAMAGE         = 'damage',
  THEFT          = 'theft',
  TRANSFER       = 'transfer',
  INITIAL        = 'initial',
}

// ─── Tenant Status ────────────────────────────────────────────────────────────
export enum TenantStatus {
  ACTIVE    = 'active',
  SUSPENDED = 'suspended',
  TRIAL     = 'trial',
  CANCELLED = 'cancelled',
}

// ─── Tenant Plan ──────────────────────────────────────────────────────────────
export enum TenantPlan {
  FREE       = 'free',
  STARTER    = 'starter',
  GROWTH     = 'growth',
  ENTERPRISE = 'enterprise',
}

// ─── Shipping Status ──────────────────────────────────────────────────────────
export enum ShippingStatus {
  PENDING    = 'pending',
  LABEL_CREATED = 'label_created',
  PICKED_UP  = 'picked_up',
  IN_TRANSIT = 'in_transit',
  DELIVERED  = 'delivered',
  FAILED     = 'failed',
  RETURNED   = 'returned',
}

// ─── Currency ─────────────────────────────────────────────────────────────────
export enum Currency {
  USD = 'USD',
  EUR = 'EUR',
  GBP = 'GBP',
  UAH = 'UAH',
  PLN = 'PLN',
  CAD = 'CAD',
  AUD = 'AUD',
}

// ─── Sort Direction ───────────────────────────────────────────────────────────
export enum SortOrder {
  ASC  = 'asc',
  DESC = 'desc',
}

// ─── Address ──────────────────────────────────────────────────────────────────
export interface Address {
  firstName: string;
  lastName: string;
  company?: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;  // ISO 3166-1 alpha-2
  phone?: string;
}

// ─── Money ───────────────────────────────────────────────────────────────────
export interface Money {
  amount: number;   // stored in cents
  currency: Currency;
}

// ─── JWT Payload ─────────────────────────────────────────────────────────────
export interface JwtPayload {
  sub: string;       // userId
  email: string;
  role: UserRole;
  tenantId: string;
  iat?: number;
  exp?: number;
}

// ─── Request with Tenant ──────────────────────────────────────────────────────
export interface TenantRequest extends Request {
  tenantId: string;
  user?: JwtPayload;
}
