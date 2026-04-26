// MongoDB initialization script
// Runs once when the container is first created

db = db.getSiblingDB('saas_commerce');

// ─── Collections ──────────────────────────────────────────────────────────────
const collections = [
  'tenants',
  'users',
  'products',
  'categories',
  'orders',
  'inventory_logs',
  'shipping_methods',
];

collections.forEach((name) => {
  if (!db.getCollectionNames().includes(name)) {
    db.createCollection(name);
    print(`✅ Created collection: ${name}`);
  }
});

// ─── Indexes ──────────────────────────────────────────────────────────────────

// tenants
db.tenants.createIndex({ slug: 1 }, { unique: true });
db.tenants.createIndex({ status: 1, plan: 1 });

// users
db.users.createIndex({ tenantId: 1, email: 1 }, { unique: true });
db.users.createIndex({ tenantId: 1, role: 1 });
db.users.createIndex({ tenantId: 1, isActive: 1 });

// products
db.products.createIndex({ tenantId: 1, slug: 1 }, { unique: true });
db.products.createIndex({ tenantId: 1, status: 1 });
db.products.createIndex({ tenantId: 1, categoryId: 1, status: 1 });
db.products.createIndex({ tenantId: 1, totalSold: -1 });
db.products.createIndex(
  { tenantId: 1, name: 'text', description: 'text', tags: 'text' },
  { weights: { name: 10, tags: 5, description: 1 } }
);

// categories
db.categories.createIndex({ tenantId: 1, slug: 1 }, { unique: true });
db.categories.createIndex({ tenantId: 1, parentId: 1 });
db.categories.createIndex({ tenantId: 1, ancestors: 1 });

// orders
db.orders.createIndex({ tenantId: 1, orderNumber: 1 }, { unique: true });
db.orders.createIndex({ tenantId: 1, status: 1, createdAt: -1 });
db.orders.createIndex({ tenantId: 1, userId: 1, createdAt: -1 });
db.orders.createIndex({ 'payment.stripePaymentIntentId': 1 }, { sparse: true });

// inventory_logs
db.inventory_logs.createIndex({ tenantId: 1, productId: 1, createdAt: -1 });

print('✅ MongoDB initialization complete');
