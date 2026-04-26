import {
  Controller, Get, Query, UseGuards, Module,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiSecurity,
} from '@nestjs/swagger';
import { InjectModel } from '@nestjs/mongoose';
import { MongooseModule } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Injectable } from '@nestjs/common';
import { Order, OrderSchema } from '../orders/schemas/order.schema';
import { Product, ProductSchema } from '../products/schemas/product.schema';
import { User, UserSchema } from '../users/schemas/user.schema';
import { CurrentTenant, Roles } from '../../common/decorators';
import { JwtAuthGuard, RolesGuard, TenantGuard } from '../../common/guards';
import { PaymentStatus, UserRole } from '../../common/types';

// ─── Admin Service ────────────────────────────────────────────────────────────
@Injectable()
export class AdminService {
  constructor(
    @InjectModel(Order.name) private orderModel: Model<typeof Order>,
    @InjectModel(Product.name) private productModel: Model<typeof Product>,
    @InjectModel(User.name) private userModel: Model<typeof User>,
  ) {}

  async getDashboardStats(tenantId: string, period: '7d' | '30d' | '90d' = '30d') {
    const daysMap = { '7d': 7, '30d': 30, '90d': 90 };
    const days = daysMap[period];
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const prevSince = new Date(since.getTime() - days * 24 * 60 * 60 * 1000);

    const [
      currentRevenue,
      prevRevenue,
      currentOrders,
      prevOrders,
      totalProducts,
      totalCustomers,
      recentOrders,
      topProducts,
      revenueByDay,
    ] = await Promise.all([
      // Current period revenue
      (this.orderModel as any).aggregate([
        { $match: { tenantId, 'payment.status': PaymentStatus.SUCCEEDED, createdAt: { $gte: since } } },
        { $group: { _id: null, total: { $sum: '$pricing.totalInCents' }, count: { $sum: 1 } } },
      ]),
      // Previous period revenue
      (this.orderModel as any).aggregate([
        { $match: { tenantId, 'payment.status': PaymentStatus.SUCCEEDED, createdAt: { $gte: prevSince, $lt: since } } },
        { $group: { _id: null, total: { $sum: '$pricing.totalInCents' }, count: { $sum: 1 } } },
      ]),
      // Current orders
      (this.orderModel as any).countDocuments({ tenantId, createdAt: { $gte: since } }),
      // Prev orders
      (this.orderModel as any).countDocuments({ tenantId, createdAt: { $gte: prevSince, $lt: since } }),
      // Total active products
      (this.productModel as any).countDocuments({ tenantId, status: 'active' }),
      // Total customers
      (this.userModel as any).countDocuments({ tenantId, role: 'customer' }),
      // Recent orders (latest 10)
      (this.orderModel as any).find({ tenantId }).sort({ createdAt: -1 }).limit(10).select('orderNumber status pricing.totalInCents createdAt').lean(),
      // Top selling products
      (this.productModel as any).find({ tenantId }).sort({ totalSold: -1 }).limit(5).select('name slug totalSold totalRevenue images').lean(),
      // Revenue by day
      (this.orderModel as any).aggregate([
        { $match: { tenantId, 'payment.status': PaymentStatus.SUCCEEDED, createdAt: { $gte: since } } },
        { $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          revenue: { $sum: '$pricing.totalInCents' },
          orders: { $sum: 1 },
        }},
        { $sort: { _id: 1 } },
      ]),
    ]);

    const curr = currentRevenue[0] ?? { total: 0, count: 0 };
    const prev = prevRevenue[0] ?? { total: 0, count: 0 };

    const revenueGrowth = prev.total > 0
      ? ((curr.total - prev.total) / prev.total) * 100
      : 0;
    const orderGrowth = prevOrders > 0
      ? ((currentOrders - prevOrders) / prevOrders) * 100
      : 0;

    return {
      period,
      summary: {
        totalRevenue: { value: curr.total, growth: Math.round(revenueGrowth * 100) / 100 },
        totalOrders:  { value: currentOrders, growth: Math.round(orderGrowth * 100) / 100 },
        totalProducts,
        totalCustomers,
        avgOrderValue: curr.count > 0 ? Math.round(curr.total / curr.count) : 0,
      },
      revenueByDay,
      recentOrders,
      topProducts,
    };
  }
}

// ─── Admin Controller ─────────────────────────────────────────────────────────
@ApiTags('Admin')
@ApiSecurity('Tenant-ID')
@ApiBearerAuth('JWT-auth')
@UseGuards(TenantGuard, JwtAuthGuard, RolesGuard)
@Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN, UserRole.STORE_MANAGER)
@Controller({ path: 'admin', version: '1' })
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('dashboard')
  @ApiOperation({
    summary: 'Admin dashboard statistics',
    description: `Returns comprehensive analytics for the admin panel:
- Revenue (current vs previous period, growth %)
- Order count (with growth %)
- Product & customer counts
- Revenue chart data (by day)
- Top-selling products
- Recent orders`,
  })
  @ApiResponse({
    status: 200,
    description: 'Dashboard stats',
    schema: {
      example: {
        period: '30d',
        summary: {
          totalRevenue: { value: 125000, growth: 12.5 },
          totalOrders:  { value: 87, growth: 8.3 },
          totalProducts: 45,
          totalCustomers: 312,
          avgOrderValue: 1436,
        },
        revenueByDay: [
          { _id: '2024-01-01', revenue: 5200, orders: 4 },
          { _id: '2024-01-02', revenue: 7800, orders: 6 },
        ],
        topProducts: [
          { name: 'Classic Cotton Shirt', totalSold: 145, totalRevenue: 43355 },
        ],
      },
    },
  })
  getDashboard(
    @CurrentTenant() tenantId: string,
    @Query('period') period: '7d' | '30d' | '90d' = '30d',
  ) {
    return this.adminService.getDashboardStats(tenantId, period);
  }
}

// ─── Admin Module ─────────────────────────────────────────────────────────────
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Order.name, schema: OrderSchema },
      { name: Product.name, schema: ProductSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
