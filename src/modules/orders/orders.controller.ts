import {
  Controller, Get, Post, Patch, Body, Param,
  Query, HttpCode, HttpStatus, UseGuards,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiResponse, ApiBearerAuth,
  ApiParam, ApiSecurity, ApiQuery,
} from '@nestjs/swagger';
import { OrdersService } from './orders.service';
import {
  CreateOrderDto, UpdateOrderStatusDto, FulfillOrderDto,
  CancelOrderDto, OrderResponseDto,
} from './dto/order.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { CurrentUser, CurrentTenant, Roles, Public, ApiPaginatedResponse } from '../../common/decorators';
import { JwtAuthGuard, RolesGuard, TenantGuard } from '../../common/guards';
import { JwtPayload, OrderStatus, UserRole } from '../../common/types';

@ApiTags('Orders')
@ApiSecurity('Tenant-ID')
@UseGuards(TenantGuard)
@Controller({ path: 'orders', version: '1' })
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  // ─── Checkout / Create ────────────────────────────────────────────────────

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Place an order (checkout)',
    description:
      'Converts the current cart into an order. Validates stock, reserves inventory, calculates final pricing, and initiates payment flow. Cart is cleared on success.',
  })
  @ApiResponse({ status: 201, type: OrderResponseDto, description: 'Order placed successfully' })
  @ApiResponse({ status: 400, description: 'Cart empty or stock insufficient' })
  create(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateOrderDto,
  ) {
    return this.ordersService.createFromCart(tenantId, dto, user);
  }

  @Post('guest')
  @Public()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Guest checkout (no account required)',
    description: 'Places an order without authentication. Requires guestEmail in body.',
  })
  @ApiResponse({ status: 201, type: OrderResponseDto })
  @ApiResponse({ status: 400, description: 'guestEmail required or cart empty' })
  guestCheckout(
    @CurrentTenant() tenantId: string,
    @Body() dto: CreateOrderDto,
  ) {
    if (!dto.guestEmail) {
      throw new Error('guestEmail is required for guest checkout');
    }
    return this.ordersService.createFromCart(tenantId, dto);
  }

  // ─── Customer Endpoints ───────────────────────────────────────────────────

  @Get('my')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Get my orders (customer)' })
  @ApiPaginatedResponse(OrderResponseDto, 'Customer order history')
  getMyOrders(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: JwtPayload,
    @Query() pagination: PaginationDto,
  ) {
    return this.ordersService.findMyOrders(tenantId, user.sub, pagination);
  }

  @Get('my/:id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Get a specific order (customer)' })
  @ApiParam({ name: 'id', description: 'Order ObjectId' })
  @ApiResponse({ status: 200, type: OrderResponseDto })
  @ApiResponse({ status: 403, description: 'Not your order' })
  getMyOrder(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
  ) {
    return this.ordersService.findById(tenantId, id, user);
  }

  @Patch(':id/cancel')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: 'Cancel an order (customer or admin)',
    description: 'Customers can cancel PENDING orders. Admins can cancel PENDING or CONFIRMED orders.',
  })
  @ApiParam({ name: 'id', description: 'Order ObjectId' })
  @ApiResponse({ status: 200, type: OrderResponseDto })
  @ApiResponse({ status: 400, description: 'Order cannot be cancelled at this stage' })
  cancelOrder(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: CancelOrderDto,
  ) {
    return this.ordersService.cancelOrder(tenantId, id, dto, user.sub);
  }

  // ─── Admin Endpoints ──────────────────────────────────────────────────────

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth('JWT-auth')
  @Roles(UserRole.TENANT_ADMIN, UserRole.STORE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'List all orders (admin)' })
  @ApiQuery({ name: 'status', enum: OrderStatus, required: false })
  @ApiQuery({ name: 'userId', required: false })
  @ApiPaginatedResponse(OrderResponseDto, 'All tenant orders')
  findAll(
    @CurrentTenant() tenantId: string,
    @Query() pagination: PaginationDto,
    @Query('status') status?: OrderStatus,
    @Query('userId') userId?: string,
  ) {
    return this.ordersService.findAll(tenantId, { ...pagination, status, userId } as any);
  }

  @Get('stats')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth('JWT-auth')
  @Roles(UserRole.TENANT_ADMIN, UserRole.STORE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary: 'Order statistics & revenue summary (admin)',
    description: 'Returns order counts by status and total revenue figures.',
  })
  @ApiResponse({
    status: 200,
    schema: {
      example: {
        byStatus: { pending: 5, confirmed: 12, processing: 8, delivered: 234 },
        revenue: { totalRevenue: 125000, totalOrders: 234, avgOrderValue: 534 },
      },
    },
  })
  getStats(@CurrentTenant() tenantId: string) {
    return this.ordersService.getStats(tenantId);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth('JWT-auth')
  @Roles(UserRole.TENANT_ADMIN, UserRole.STORE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Get order by ID (admin)' })
  @ApiParam({ name: 'id', description: 'Order ObjectId' })
  @ApiResponse({ status: 200, type: OrderResponseDto })
  findOne(@CurrentTenant() tenantId: string, @Param('id') id: string) {
    return this.ordersService.findById(tenantId, id);
  }

  @Patch(':id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth('JWT-auth')
  @Roles(UserRole.TENANT_ADMIN, UserRole.STORE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary: 'Update order status (admin — state machine)',
    description: `Transitions order through its lifecycle. Valid transitions:\n
- PENDING → CONFIRMED, CANCELLED, FAILED
- CONFIRMED → PROCESSING, CANCELLED
- PROCESSING → SHIPPED, CANCELLED
- SHIPPED → OUT_FOR_DELIVERY, DELIVERED
- DELIVERED → REFUND_REQUESTED
- REFUND_REQUESTED → REFUNDED`,
  })
  @ApiParam({ name: 'id', description: 'Order ObjectId' })
  @ApiResponse({ status: 200, type: OrderResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid status transition' })
  updateStatus(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: UpdateOrderStatusDto,
  ) {
    return this.ordersService.updateStatus(tenantId, id, dto, user.sub);
  }

  @Patch(':id/fulfill')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth('JWT-auth')
  @Roles(UserRole.TENANT_ADMIN, UserRole.STORE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary: 'Fulfill (ship) an order',
    description:
      'Marks order as SHIPPED, records tracking info, and deducts actual stock. Order must be in PROCESSING status.',
  })
  @ApiParam({ name: 'id', description: 'Order ObjectId' })
  @ApiResponse({ status: 200, type: OrderResponseDto })
  fulfillOrder(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: FulfillOrderDto,
  ) {
    return this.ordersService.fulfillOrder(tenantId, id, dto, user.sub);
  }
}
