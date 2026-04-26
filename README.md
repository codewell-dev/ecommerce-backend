# 🛒 SaaS Commerce Backend

> **Production-ready, multi-tenant e-commerce backend engine**  
> Built with NestJS · MongoDB · Redis · BullMQ · Stripe · Swagger

---

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [Project Structure](#project-structure)
3. [MongoDB Schema Design](#mongodb-schema-design)
4. [Multi-Tenancy Architecture](#multi-tenancy-architecture)
5. [API Design](#api-design)
6. [Orders State Machine](#orders-state-machine)
7. [Payment Flow](#payment-flow)
8. [Security Model](#security-model)
9. [Infrastructure](#infrastructure)
10. [Getting Started](#getting-started)
11. [Environment Variables](#environment-variables)
12. [Deployment](#deployment)

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                        CLIENT LAYER                                  │
│         Storefront App │ Admin Panel │ Mobile App │ 3rd Party        │
└────────────────────────────┬────────────────────────────────────────┘
                             │ HTTPS
                             ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    NESTJS API GATEWAY (v1)                           │
│  ┌──────────┐  ┌───────────┐  ┌──────────┐  ┌────────────────────┐ │
│  │  Helmet  │  │   CORS    │  │ Throttle │  │  Global Validation │ │
│  └──────────┘  └───────────┘  └──────────┘  └────────────────────┘ │
│  ┌───────────────────────────────────────────────────────────────┐  │
│  │               TENANT MIDDLEWARE (X-Tenant-ID)                 │  │
│  └───────────────────────────────────────────────────────────────┘  │
│  ┌───────────────────────────────────────────────────────────────┐  │
│  │              JWT GUARD  +  RBAC ROLES GUARD                   │  │
│  └───────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────┘
                             │
          ┌──────────────────┼──────────────────┐
          ▼                  ▼                  ▼
┌──────────────┐   ┌──────────────────┐   ┌──────────────┐
│   DOMAIN     │   │   DOMAIN         │   │   DOMAIN     │
│   MODULES    │   │   MODULES        │   │   MODULES    │
│              │   │                  │   │              │
│  • Auth      │   │  • Products      │   │  • Orders    │
│  • Tenants   │   │  • Categories    │   │  • Payments  │
│  • Users     │   │  • Cart (Redis)  │   │  • Inventory │
│              │   │                  │   │  • Shipping  │
└──────┬───────┘   └────────┬─────────┘   └──────┬───────┘
       │                    │                     │
       ▼                    ▼                     ▼
┌─────────────────────────────────────────────────────────────────────┐
│                      DATA LAYER                                      │
│  ┌─────────────────┐  ┌──────────────┐  ┌──────────────────────┐   │
│  │   MongoDB        │  │    Redis     │  │       Stripe         │   │
│  │  (Mongoose)      │  │  (Cart+Cache)│  │  (Payments+Webhooks) │   │
│  └─────────────────┘  └──────────────┘  └──────────────────────┘   │
└─────────────────────────────────────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────────┐
│                      ASYNC LAYER (BullMQ)                            │
│  ┌─────────────────┐  ┌──────────────┐  ┌──────────────────────┐   │
│  │  orders queue   │  │notifications │  │  inventory queue     │   │
│  │  - new order    │  │  - emails    │  │  - stock sync        │   │
│  │  - auto-confirm │  │  - alerts    │  │  - low-stock alert   │   │
│  │  - expire order │  │              │  │                      │   │
│  └─────────────────┘  └──────────────┘  └──────────────────────┘   │
└─────────────────────────────────────────────────────────────────────┘
```

---

## Project Structure

```
src/
├── main.ts                          # Bootstrap: Swagger, guards, pipes, CORS
├── app.module.ts                    # Root module wiring
│
├── config/                          # Typed config namespaces
│   ├── app.config.ts
│   ├── mongo.config.ts
│   ├── redis.config.ts
│   ├── jwt.config.ts
│   └── stripe.config.ts
│
├── common/                          # Shared infrastructure
│   ├── types/index.ts               # Enums, interfaces, state machines
│   ├── dto/pagination.dto.ts        # Shared pagination DTO
│   ├── decorators/index.ts          # @CurrentUser, @Roles, @Public, etc.
│   ├── filters/http-exception.filter.ts
│   ├── guards/index.ts              # JwtAuthGuard, RolesGuard, TenantGuard
│   ├── interceptors/
│   │   ├── transform.interceptor.ts # Wrap all responses in {success, data, timestamp}
│   │   └── logging.interceptor.ts
│   └── middleware/
│       └── tenant.middleware.ts     # Resolve tenantId from header or JWT
│
└── modules/
    ├── tenants/                     # Multi-tenancy core
    │   ├── schemas/tenant.schema.ts
    │   ├── dto/tenant.dto.ts
    │   ├── tenants.service.ts
    │   ├── tenants.controller.ts
    │   └── tenants.module.ts
    │
    ├── auth/                        # JWT auth + refresh tokens
    │   ├── dto/auth.dto.ts
    │   ├── strategies/jwt.strategy.ts
    │   ├── auth.service.ts
    │   ├── auth.controller.ts
    │   └── auth.module.ts
    │
    ├── users/                       # User management + RBAC
    ├── products/                    # Product catalog + variants
    ├── categories/                  # Category tree (materialized path)
    ├── cart/                        # Redis-backed shopping cart
    ├── orders/                      # State machine + fulfillment
    ├── payments/                    # Stripe + webhook handler
    ├── inventory/                   # Stock tracking + audit log
    ├── shipping/                    # Shipping methods + rate calculator
    ├── admin/                       # Admin dashboard analytics
    └── queues/                      # BullMQ workers + scheduled jobs
```

---

## MongoDB Schema Design

### Design Principles

| Pattern | Where Used | Rationale |
|---------|-----------|-----------|
| **Embedding** | Order items, variants, status history | Immutable snapshots; avoids joins |
| **Referencing** | Product → Category, Order → User | Mutable entities that change independently |
| **Materialized Path** | Categories | O(1) subtree queries without recursion |
| **Denormalization** | `basePriceInCents` on Product | Fast list queries without unpacking variants |
| **Atomic `$inc`** | Stock reservation | Race-condition-safe inventory updates |

### Collection Index Strategy

```
tenants          → slug (unique), status+plan
users            → tenantId+email (unique), tenantId+role, tenantId+isActive
products         → tenantId+slug (unique), tenantId+status, text search
                   tenantId+categoryId+status, variants.sku+tenantId
categories       → tenantId+slug (unique), tenantId+parentId, tenantId+ancestors
orders           → tenantId+orderNumber (unique), tenantId+status+createdAt
                   tenantId+userId+createdAt, payment.stripePaymentIntentId
inventory_logs   → tenantId+productId+createdAt, tenantId+variantId+createdAt
shipping_methods → tenantId+isActive+sortOrder
```

### Order Snapshot Pattern

Orders embed a **complete price and product snapshot** at the time of purchase.
This means order history remains accurate even if product prices change later:

```typescript
// OrderItemSnapshot — never mutated after creation
{
  productId,       // reference (for analytics)
  variantId,       // reference
  sku,             // snapshot
  productName,     // snapshot
  variantName,     // snapshot — "Red / M"
  unitPriceInCents,// snapshot — price at time of purchase
  quantity,
  subtotalInCents,
  attributes,      // snapshot — [{name: "Color", value: "Red"}]
}
```

---

## Multi-Tenancy Architecture

### Tenant Resolution Flow

```
Request arrives
      │
      ▼
TenantMiddleware
      │
      ├─── X-Tenant-ID header present?
      │         YES → validate slug in DB → set req.tenantId
      │         NO  → extract from JWT payload → set req.tenantId
      │
      ▼
TenantGuard (on protected routes)
      │
      └─── req.tenantId present? → proceed
           otherwise             → 401 Unauthorized
```

### Data Isolation

Every collection document carries `tenantId: string` (the tenant slug).
**Every query includes `tenantId` in the filter** — enforced at the service layer.

```typescript
// Example: products are always scoped to tenantId
this.productModel.find({ tenantId, status: 'active' })
```

### RBAC Matrix

| Capability             | Customer | Store Manager | Tenant Admin | Super Admin |
|------------------------|:--------:|:-------------:|:------------:|:-----------:|
| Browse products        | ✅       | ✅            | ✅           | ✅          |
| Manage cart            | ✅       | ✅            | ✅           | ✅          |
| Place orders           | ✅       | ✅            | ✅           | ✅          |
| Manage products        | ❌       | ✅            | ✅           | ✅          |
| Manage categories      | ❌       | ✅            | ✅           | ✅          |
| View all orders        | ❌       | ✅            | ✅           | ✅          |
| Update order status    | ❌       | ✅            | ✅           | ✅          |
| Manage inventory       | ❌       | ✅            | ✅           | ✅          |
| Issue refunds          | ❌       | ❌            | ✅           | ✅          |
| Manage shipping        | ❌       | ❌            | ✅           | ✅          |
| Manage tenants         | ❌       | ❌            | ❌           | ✅          |
| View all tenants       | ❌       | ❌            | ❌           | ✅          |

---

## API Design

### Response Envelope

All API responses are wrapped in a standard envelope:

```json
{
  "success": true,
  "data": { ... },
  "timestamp": "2024-01-15T10:30:00.000Z",
  "requestId": "550e8400-e29b-41d4-a716-446655440000"
}
```

### Error Response

```json
{
  "success": false,
  "statusCode": 422,
  "code": "VALIDATION_ERROR",
  "message": "Validation failed",
  "errors": [
    { "field": "email", "message": "must be a valid email" }
  ],
  "timestamp": "2024-01-15T10:30:00.000Z",
  "path": "/api/v1/auth/register",
  "method": "POST"
}
```

### Paginated Response

```json
{
  "success": true,
  "data": {
    "data": [...],
    "meta": {
      "total": 250,
      "page": 2,
      "limit": 20,
      "totalPages": 13,
      "hasNextPage": true,
      "hasPrevPage": true
    }
  }
}
```

### API Endpoints Summary

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| **AUTH** ||||
| POST | `/api/v1/auth/register` | Public | Register customer |
| POST | `/api/v1/auth/login` | Public | Login → tokens |
| POST | `/api/v1/auth/refresh` | Public | Rotate tokens |
| POST | `/api/v1/auth/logout` | JWT | Revoke refresh token |
| GET  | `/api/v1/auth/me` | JWT | Current user info |
| POST | `/api/v1/auth/forgot-password` | Public | Request reset link |
| POST | `/api/v1/auth/reset-password` | Public | Reset via token |
| **TENANTS** ||||
| POST | `/api/v1/tenants` | SuperAdmin | Create tenant |
| GET  | `/api/v1/tenants` | SuperAdmin | List all tenants |
| GET  | `/api/v1/tenants/:id` | Admin | Get tenant |
| PATCH | `/api/v1/tenants/:id` | SuperAdmin | Update tenant |
| PATCH | `/api/v1/tenants/:id/suspend` | SuperAdmin | Suspend tenant |
| PATCH | `/api/v1/tenants/:id/activate` | SuperAdmin | Activate tenant |
| **PRODUCTS** ||||
| GET  | `/api/v1/products` | Public | List products (search, filter, paginate) |
| GET  | `/api/v1/products/slug/:slug` | Public | Get by slug (storefront) |
| GET  | `/api/v1/products/:id` | Public | Get by ID |
| POST | `/api/v1/products` | Manager+ | Create product + variants |
| PATCH | `/api/v1/products/:id` | Manager+ | Update product |
| PATCH | `/api/v1/products/bulk/status` | Manager+ | Bulk status update |
| DELETE | `/api/v1/products/:id` | Manager+ | Archive product |
| POST | `/api/v1/products/:id/variants` | Manager+ | Add variant |
| PATCH | `/api/v1/products/:id/variants/:variantId` | Manager+ | Update variant |
| DELETE | `/api/v1/products/:id/variants/:variantId` | Manager+ | Remove variant |
| **CATEGORIES** ||||
| GET  | `/api/v1/categories` | Public | Flat list |
| GET  | `/api/v1/categories/tree` | Public | Nested tree |
| GET  | `/api/v1/categories/:id` | Public | Get category |
| POST | `/api/v1/categories` | Manager+ | Create |
| PATCH | `/api/v1/categories/:id` | Manager+ | Update |
| DELETE | `/api/v1/categories/:id` | Admin+ | Delete (no children) |
| **CART** ||||
| GET  | `/api/v1/cart` | Public | Get cart |
| POST | `/api/v1/cart/items` | Public | Add item |
| PATCH | `/api/v1/cart/items/:variantId` | Public | Update quantity |
| DELETE | `/api/v1/cart/items/:variantId` | Public | Remove item |
| DELETE | `/api/v1/cart` | Public | Clear cart |
| POST | `/api/v1/cart/coupon` | Public | Apply coupon |
| DELETE | `/api/v1/cart/coupon` | Public | Remove coupon |
| POST | `/api/v1/cart/merge` | Public | Merge guest cart |
| **ORDERS** ||||
| POST | `/api/v1/orders` | JWT | Checkout (auth) |
| POST | `/api/v1/orders/guest` | Public | Guest checkout |
| GET  | `/api/v1/orders/my` | JWT | My orders |
| GET  | `/api/v1/orders/my/:id` | JWT | My order detail |
| PATCH | `/api/v1/orders/:id/cancel` | JWT | Cancel order |
| GET  | `/api/v1/orders` | Manager+ | All orders |
| GET  | `/api/v1/orders/stats` | Manager+ | Revenue stats |
| GET  | `/api/v1/orders/:id` | Manager+ | Order detail |
| PATCH | `/api/v1/orders/:id/status` | Manager+ | State transition |
| PATCH | `/api/v1/orders/:id/fulfill` | Manager+ | Ship order |
| **PAYMENTS** ||||
| POST | `/api/v1/payments/intent` | JWT | Create Stripe PaymentIntent |
| GET  | `/api/v1/payments/order/:orderId` | JWT | Payment details |
| POST | `/api/v1/payments/order/:orderId/refund` | Admin+ | Issue refund |
| POST | `/api/v1/payments/webhooks/stripe` | Public | Stripe webhooks |
| **INVENTORY** ||||
| GET  | `/api/v1/inventory` | Manager+ | Stock levels |
| POST | `/api/v1/inventory/adjust` | Manager+ | Adjust stock |
| POST | `/api/v1/inventory/adjust/bulk` | Manager+ | Bulk adjustment |
| GET  | `/api/v1/inventory/products/:id/log` | Manager+ | Audit log |
| **SHIPPING** ||||
| GET  | `/api/v1/shipping/methods` | Public | Active methods |
| POST | `/api/v1/shipping/rates` | Public | Calculate rates |
| POST | `/api/v1/shipping/methods` | Admin+ | Create method |
| PATCH | `/api/v1/shipping/methods/:id` | Admin+ | Update method |
| DELETE | `/api/v1/shipping/methods/:id` | Admin+ | Delete method |
| **ADMIN** ||||
| GET  | `/api/v1/admin/dashboard` | Manager+ | Dashboard analytics |

---

## Orders State Machine

```
                    ┌─────────┐
                    │ PENDING │ ←──────────────┐
                    └────┬────┘                 │ (retry after FAILED)
                         │                      │
           ┌─────────────┼─────────────┐        │
           ▼             ▼             ▼        │
      ┌─────────┐   ┌──────────┐  ┌────────┐   │
      │CONFIRMED│   │CANCELLED │  │ FAILED │───┘
      └────┬────┘   └──────────┘  └────────┘
           │
           ▼
      ┌──────────┐
      │PROCESSING│
      └────┬─────┘
           │
           ▼
      ┌────────┐
      │SHIPPED │
      └────┬───┘
           │
           ▼
      ┌──────────────────┐
      │ OUT_FOR_DELIVERY │
      └─────────┬────────┘
                │
                ▼
          ┌──────────┐
          │DELIVERED │
          └─────┬────┘
                │
                ▼
        ┌────────────────┐
        │REFUND_REQUESTED│
        └───────┬────────┘
                │
                ▼
          ┌──────────┐
          │ REFUNDED │
          └──────────┘
```

Invalid transitions are rejected with `400 Bad Request` and a descriptive message.

---

## Payment Flow

```
Frontend                  Backend                   Stripe
   │                         │                         │
   │── POST /orders ─────────►│                         │
   │                         │ (validate cart, reserve) │
   │◄── 201 {orderId} ────────│                         │
   │                         │                         │
   │── POST /payments/intent ►│                         │
   │                         │── createPaymentIntent ──►│
   │                         │◄── {clientSecret} ───────│
   │◄── {clientSecret} ───────│                         │
   │                         │                         │
   │── stripe.confirmPayment ─────────────────────────►│
   │                         │                         │
   │◄─── redirect to returnUrl ───────────────────────────│
   │                         │                         │
   │                         │◄── webhook: payment_intent.succeeded
   │                         │                         │
   │                         │ update order: CONFIRMED │
   │                         │ send confirmation email │
```

---

## Security Model

| Layer | Mechanism |
|-------|-----------|
| **Transport** | HTTPS + Helmet security headers |
| **CORS** | Whitelist per environment |
| **Authentication** | JWT (RS256-ready), 15-min access token |
| **Token Rotation** | Refresh tokens hashed (bcrypt) in DB |
| **Authorization** | Role-Based: SUPER_ADMIN > TENANT_ADMIN > STORE_MANAGER > CUSTOMER |
| **Multi-tenant isolation** | `tenantId` on every query, validated in middleware |
| **Rate limiting** | Global: 100 req/min. Auth: 10 req/min |
| **Input validation** | class-validator whitelist mode (strips unknown fields) |
| **Webhook security** | Stripe signature verification via raw body |
| **Password hashing** | bcrypt with 12 rounds |
| **Error masking** | Internal errors never leak stack traces to clients |

---

## Infrastructure

### Redis Usage

| Purpose | Key Pattern | TTL |
|---------|-------------|-----|
| Cart storage | `cart:{tenantId}:{sessionId}` | 7 days |
| Response cache | `cache:{tenantId}:{resource}` | Configurable |
| BullMQ job queue | `bull:{queue}:*` | Job lifecycle |

### BullMQ Queues

| Queue | Jobs | Retry |
|-------|------|-------|
| `orders` | `process-new-order`, `auto-confirm`, `expire-unpaid` | 3× exponential |
| `notifications` | `send-email`, `push-notification` | 3× exponential |
| `inventory` | `sync-stock`, `low-stock-check` | 3× exponential |

### Caching Strategy

- Product lists: cache per tenant + query hash
- Category tree: cache per tenant (invalidate on category write)
- Tenant config: cache for 1 hour (slow-changing)
- Cart: Redis primary store (not cache) with 7-day TTL

---

## Getting Started

### Prerequisites

- Node.js >= 18
- MongoDB >= 6.0
- Redis >= 7.0
- Stripe account (for payment features)

### Installation

```bash
# Install dependencies
npm install

# Copy environment config
cp .env.example .env
# Edit .env with your values

# Start development server
npm run start:dev
```

### API Documentation

Visit `http://localhost:3000/api/docs` for the full interactive Swagger UI.

**To authenticate in Swagger:**
1. Click **Authorize** (🔒 button top right)
2. Enter your `X-Tenant-ID` (e.g. `my-store`)
3. Call `POST /api/v1/auth/login` to get a JWT
4. Enter `Bearer <your-token>` in the JWT-auth field

---

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `MONGODB_URI` | ✅ | MongoDB connection string |
| `REDIS_HOST` | ✅ | Redis host |
| `REDIS_PORT` | ✅ | Redis port |
| `JWT_SECRET` | ✅ | JWT signing secret (min 32 chars) |
| `JWT_REFRESH_SECRET` | ✅ | Refresh token secret |
| `STRIPE_SECRET_KEY` | ✅ | Stripe secret key (`sk_...`) |
| `STRIPE_WEBHOOK_SECRET` | ✅ | Stripe webhook signing secret |
| `PORT` | ❌ | Server port (default: 3000) |
| `SWAGGER_ENABLED` | ❌ | Enable Swagger UI (default: true) |
| `THROTTLE_LIMIT` | ❌ | Rate limit per window (default: 100) |

---

## Deployment

### Production Checklist

- [ ] Set `NODE_ENV=production`
- [ ] Use strong, unique `JWT_SECRET` and `JWT_REFRESH_SECRET`
- [ ] Enable MongoDB authentication
- [ ] Use Redis with `requirepass`
- [ ] Set `SWAGGER_ENABLED=false` (or protect with Basic Auth)
- [ ] Configure Stripe webhook URL in Stripe Dashboard
- [ ] Set up MongoDB replica set for transactions
- [ ] Configure `ALLOWED_ORIGINS` CORS whitelist
- [ ] Set up monitoring (e.g. Datadog, Sentry)
- [ ] Configure log aggregation

### Docker Compose (Development)

```yaml
version: '3.8'
services:
  api:
    build: .
    ports: ['3000:3000']
    env_file: .env
    depends_on: [mongo, redis]

  mongo:
    image: mongo:7
    ports: ['27017:27017']
    volumes: ['mongo_data:/data/db']

  redis:
    image: redis:7-alpine
    ports: ['6379:6379']
    command: redis-server --appendonly yes

volumes:
  mongo_data:
```

---

## License

Commercial License — see `LICENSE.md`

© 2024 SaaS Commerce. All rights reserved.
