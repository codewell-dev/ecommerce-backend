/**
 * Seed Script
 * Run with: npx ts-node scripts/seed.ts
 *
 * Creates:
 *   - 1 Super Admin user (platform level)
 *   - 1 Demo tenant store
 *   - 1 Tenant Admin for demo store
 *   - Demo categories (Electronics, Clothing)
 *   - 2 Demo products with variants
 *   - 1 Shipping method
 */

import * as mongoose from 'mongoose';
import * as bcrypt from 'bcrypt';
import * as dotenv from 'dotenv';

dotenv.config();

const MONGO_URI =
  process.env.MONGODB_URI ?? 'mongodb://localhost:27017/saas_commerce';

async function seed(): Promise<void> {
  console.log('🌱 Starting seed...');
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db;

  // ─── 1. Demo Tenant ───────────────────────────────────────────────────────
  const tenantSlug = 'demo-store';
  const existingTenant = await db.collection('tenants').findOne({ slug: tenantSlug });
  let tenantId: mongoose.Types.ObjectId;

  if (!existingTenant) {
    const result = await db.collection('tenants').insertOne({
      name: 'Demo Store',
      slug: tenantSlug,
      email: 'admin@demo-store.com',
      status: 'active',
      plan: 'starter',
      settings: {
        currency: 'USD',
        language: 'en',
        timezone: 'UTC',
        taxIncluded: false,
        taxRate: 0,
        allowGuestCheckout: true,
      },
      limits: { maxProducts: 100, maxAdminUsers: 5 },
      billing: {},
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    tenantId = result.insertedId as mongoose.Types.ObjectId;
    console.log(`✅ Created tenant: ${tenantSlug}`);
  } else {
    tenantId = existingTenant._id as mongoose.Types.ObjectId;
    console.log(`ℹ️  Tenant already exists: ${tenantSlug}`);
  }

  // ─── 2. Super Admin ───────────────────────────────────────────────────────
  const superAdminEmail = process.env.ADMIN_EMAIL ?? 'admin@saascommerce.com';
  const superAdminPassword = process.env.ADMIN_PASSWORD ?? 'Admin@123456';
  const hashedSuperAdminPwd = await bcrypt.hash(superAdminPassword, 12);

  const existingSuperAdmin = await db
    .collection('users')
    .findOne({ email: superAdminEmail, role: 'super_admin' });

  if (!existingSuperAdmin) {
    await db.collection('users').insertOne({
      tenantId: 'platform',
      email: superAdminEmail,
      password: hashedSuperAdminPwd,
      role: 'super_admin',
      isActive: true,
      isEmailVerified: true,
      profile: { firstName: 'Super', lastName: 'Admin' },
      loginCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    console.log(`✅ Created super admin: ${superAdminEmail}`);
  }

  // ─── 3. Tenant Admin ──────────────────────────────────────────────────────
  const tenantAdminEmail = 'owner@demo-store.com';
  const tenantAdminPassword = 'Demo@123456';
  const hashedTenantAdminPwd = await bcrypt.hash(tenantAdminPassword, 12);

  const existingTenantAdmin = await db
    .collection('users')
    .findOne({ tenantId: tenantSlug, email: tenantAdminEmail });

  if (!existingTenantAdmin) {
    await db.collection('users').insertOne({
      tenantId: tenantSlug,
      email: tenantAdminEmail,
      password: hashedTenantAdminPwd,
      role: 'tenant_admin',
      isActive: true,
      isEmailVerified: true,
      profile: { firstName: 'Store', lastName: 'Owner' },
      loginCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    console.log(`✅ Created tenant admin: ${tenantAdminEmail}`);
  }

  // ─── 4. Categories ────────────────────────────────────────────────────────
  const categories = [
    { name: 'Electronics', slug: 'electronics', depth: 0, parentId: null, ancestors: [] },
    { name: 'Clothing', slug: 'clothing', depth: 0, parentId: null, ancestors: [] },
    { name: 'T-Shirts', slug: 't-shirts', depth: 1, parentId: null, ancestors: [] }, // parentId set after
    { name: 'Laptops', slug: 'laptops', depth: 1, parentId: null, ancestors: [] },
  ];

  const categoryIds: Record<string, mongoose.Types.ObjectId> = {};
  for (const cat of categories.slice(0, 2)) {
    const existing = await db
      .collection('categories')
      .findOne({ tenantId: tenantSlug, slug: cat.slug });
    if (!existing) {
      const result = await db.collection('categories').insertOne({
        tenantId: tenantSlug,
        ...cat,
        isActive: true,
        sortOrder: 0,
        productCount: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      categoryIds[cat.slug] = result.insertedId as mongoose.Types.ObjectId;
      console.log(`✅ Created category: ${cat.name}`);
    } else {
      categoryIds[cat.slug] = existing._id as mongoose.Types.ObjectId;
    }
  }

  // ─── 5. Products ──────────────────────────────────────────────────────────
  const products = [
    {
      name: 'Classic Cotton T-Shirt',
      slug: 'classic-cotton-t-shirt',
      description: '<p>Premium quality 100% cotton t-shirt. Soft, comfortable, and durable.</p>',
      shortDescription: 'Premium cotton t-shirt in multiple colors and sizes.',
      categoryId: categoryIds['clothing'],
      tags: ['t-shirt', 'cotton', 'casual', 'summer'],
      status: 'active',
      basePriceInCents: 2999,
      compareBasePriceInCents: 3999,
      isFeatured: true,
      vendor: 'EcoFashion Co.',
      brand: 'BasicWear',
      variants: [
        { sku: 'TSHIRT-WHITE-S', attributes: [{ name: 'Color', value: 'White' }, { name: 'Size', value: 'S' }], priceInCents: 2999, comparePriceInCents: 3999, stock: 50, reservedStock: 0, isActive: true },
        { sku: 'TSHIRT-WHITE-M', attributes: [{ name: 'Color', value: 'White' }, { name: 'Size', value: 'M' }], priceInCents: 2999, comparePriceInCents: 3999, stock: 75, reservedStock: 0, isActive: true },
        { sku: 'TSHIRT-WHITE-L', attributes: [{ name: 'Color', value: 'White' }, { name: 'Size', value: 'L' }], priceInCents: 2999, comparePriceInCents: 3999, stock: 60, reservedStock: 0, isActive: true },
        { sku: 'TSHIRT-BLACK-M', attributes: [{ name: 'Color', value: 'Black' }, { name: 'Size', value: 'M' }], priceInCents: 2999, comparePriceInCents: 3999, stock: 80, reservedStock: 0, isActive: true },
      ],
      images: [{ url: 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=800', altText: 'Classic white t-shirt', isPrimary: true, sortOrder: 0 }],
      seo: { metaTitle: 'Classic Cotton T-Shirt | Demo Store', metaDescription: 'Shop our premium cotton t-shirt.', keywords: ['t-shirt', 'cotton', 'clothing'] },
      totalSold: 145, totalRevenue: 433550, viewCount: 2840, reviewCount: 47, averageRating: 4.7,
    },
    {
      name: 'Pro Wireless Headphones',
      slug: 'pro-wireless-headphones',
      description: '<p>Experience audio like never before. 40-hour battery, active noise cancellation.</p>',
      shortDescription: 'Premium wireless headphones with ANC and 40-hour battery.',
      categoryId: categoryIds['electronics'],
      tags: ['headphones', 'wireless', 'audio', 'anc'],
      status: 'active',
      basePriceInCents: 14999,
      compareBasePriceInCents: 19999,
      isFeatured: true,
      vendor: 'AudioTech Ltd.',
      brand: 'SoundPro',
      variants: [
        { sku: 'HEADPHONES-BLACK', attributes: [{ name: 'Color', value: 'Midnight Black' }], priceInCents: 14999, comparePriceInCents: 19999, stock: 30, reservedStock: 0, isActive: true },
        { sku: 'HEADPHONES-WHITE', attributes: [{ name: 'Color', value: 'Pearl White' }], priceInCents: 14999, comparePriceInCents: 19999, stock: 25, reservedStock: 0, isActive: true },
      ],
      images: [{ url: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=800', altText: 'Pro wireless headphones', isPrimary: true, sortOrder: 0 }],
      seo: { metaTitle: 'Pro Wireless Headphones | Demo Store', metaDescription: 'Premium ANC headphones.', keywords: ['headphones', 'wireless', 'audio'] },
      totalSold: 89, totalRevenue: 1334911, viewCount: 4201, reviewCount: 31, averageRating: 4.9,
    },
  ];

  for (const product of products) {
    const existing = await db
      .collection('products')
      .findOne({ tenantId: tenantSlug, slug: product.slug });
    if (!existing) {
      await db.collection('products').insertOne({
        tenantId: tenantSlug,
        ...product,
        publishedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      console.log(`✅ Created product: ${product.name}`);
    }
  }

  // ─── 6. Shipping Method ───────────────────────────────────────────────────
  const existingShipping = await db
    .collection('shipping_methods')
    .findOne({ tenantId: tenantSlug });
  if (!existingShipping) {
    await db.collection('shipping_methods').insertMany([
      {
        tenantId: tenantSlug,
        name: 'Standard Shipping',
        description: 'Delivered in 5-7 business days',
        carrierName: 'USPS',
        rateInCents: 499,
        isFreeShipping: false,
        freeShippingThresholdInCents: 5000,
        estimatedDaysMin: 5,
        estimatedDaysMax: 7,
        conditions: { countries: ['US'] },
        isActive: true,
        sortOrder: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        tenantId: tenantSlug,
        name: 'Express Shipping',
        description: 'Delivered in 1-2 business days',
        carrierName: 'FedEx',
        rateInCents: 1499,
        isFreeShipping: false,
        estimatedDaysMin: 1,
        estimatedDaysMax: 2,
        conditions: { countries: ['US'] },
        isActive: true,
        sortOrder: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
    console.log('✅ Created shipping methods');
  }

  console.log('\n🎉 Seed complete!\n');
  console.log('─────────────────────────────────────────');
  console.log('Swagger UI:     http://localhost:3000/api/docs');
  console.log('Tenant slug:    demo-store  (use as X-Tenant-ID header)');
  console.log('Super Admin:   ', superAdminEmail, '/', superAdminPassword);
  console.log('Tenant Admin:  ', tenantAdminEmail, '/', tenantAdminPassword);
  console.log('─────────────────────────────────────────\n');

  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('❌ Seed failed:', err);
  process.exit(1);
});
