import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
  ForbiddenException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { Order, OrderDocument } from './schemas/order.schema';
import { Product, ProductDocument } from '../products/schemas/product.schema';
import { CartService } from '../cart/cart.service';
import {
  CreateOrderDto,
  UpdateOrderStatusDto,
  FulfillOrderDto,
  CancelOrderDto,
  RefundOrderDto,
} from './dto/order.dto';
import {
  OrderStatus,
  ORDER_TRANSITIONS,
  PaymentStatus,
  ShippingStatus,
  JwtPayload,
  UserRole,
} from '../../common/types';
import { PaginationDto } from '../../common/dto/pagination.dto';
import type { PaginatedResult } from '../../common/types';

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    @InjectModel(Order.name) private orderModel: Model<OrderDocument>,
    @InjectModel(Product.name) private productModel: Model<ProductDocument>,
    private readonly cartService: CartService,
    private readonly eventEmitter: EventEmitter2,
    @InjectQueue('orders') private ordersQueue: Queue,
  ) {}

  // ─── Create Order from Cart ───────────────────────────────────────────────
  async createFromCart(
    tenantId: string,
    dto: CreateOrderDto,
    user?: JwtPayload,
  ): Promise<OrderDocument> {
    // 1. Validate and get cart
    const cart = await this.cartService.getValidatedCartForCheckout(
      tenantId,
      dto.sessionId,
    );

    if (cart.items.length === 0) {
      throw new BadRequestException('Cart is empty or all items are out of stock');
    }

    // 2. Reserve stock (atomic per variant using $inc)
    const reservations: { productId: string; variantId: string; qty: number }[] = [];
    for (const item of cart.items) {
      const result = await this.productModel.findOneAndUpdate(
        {
          _id: item.productId,
          tenantId,
          'variants._id': item.variantId,
          // Ensure enough available stock
          $expr: {
            $gte: [
              {
                $subtract: [
                  { $arrayElemAt: ['$variants.stock', { $indexOfArray: ['$variants._id', { $toObjectId: item.variantId }] }] },
                  { $arrayElemAt: ['$variants.reservedStock', { $indexOfArray: ['$variants._id', { $toObjectId: item.variantId }] }] },
                ],
              },
              item.quantity,
            ],
          },
        },
        {
          $inc: { 'variants.$[elem].reservedStock': item.quantity },
        },
        {
          arrayFilters: [{ 'elem._id': new Types.ObjectId(item.variantId) }],
          new: true,
        },
      );

      if (!result) {
        // Rollback previously reserved stock
        await this.rollbackReservations(tenantId, reservations);
        throw new BadRequestException(
          `Insufficient stock for: ${item.name} (${item.sku})`,
        );
      }

      reservations.push({ productId: item.productId, variantId: item.variantId, qty: item.quantity });
    }

    // 3. Calculate pricing
    const shippingCost = 0; // TODO: integrate with shipping module
    const taxRate = 0;      // TODO: integrate with tenant tax settings
    const subtotal = cart.subtotalInCents;
    const tax = Math.round(subtotal * (taxRate / 100));
    const total = subtotal + shippingCost + tax - cart.discountInCents;

    // 4. Build order
    const order = new this.orderModel({
      tenantId,
      userId: user?.sub ? new Types.ObjectId(user.sub) : undefined,
      guestEmail: dto.guestEmail,
      shippingAddress: dto.shippingAddress,
      billingAddress: dto.billingAddress ?? dto.shippingAddress,
      items: cart.items.map((item) => ({
        productId: new Types.ObjectId(item.productId),
        variantId: new Types.ObjectId(item.variantId),
        sku: item.sku,
        productName: item.name,
        variantName: item.attributes.map((a) => a.value).join(' / ') || item.sku,
        imageUrl: item.imageUrl,
        unitPriceInCents: item.priceInCents,
        comparePriceInCents: item.comparePriceInCents,
        quantity: item.quantity,
        subtotalInCents: item.priceInCents * item.quantity,
        attributes: item.attributes,
      })),
      pricing: {
        subtotalInCents: subtotal,
        shippingInCents: shippingCost,
        taxInCents: tax,
        discountInCents: cart.discountInCents,
        totalInCents: total,
        currency: 'USD',
        couponCode: cart.couponCode,
        taxRate,
      },
      payment: {
        method: dto.paymentMethod,
        status: PaymentStatus.PENDING,
        amountPaidInCents: 0,
        amountRefundedInCents: 0,
      },
      shipping: {
        status: ShippingStatus.PENDING,
        costInCents: shippingCost,
      },
      statusHistory: [
        {
          status: OrderStatus.PENDING,
          changedAt: new Date(),
          note: 'Order created',
          changedBy: user?.sub ?? 'guest',
        },
      ],
      notes: dto.notes,
      source: 'web',
    });

    const saved = await order.save();

    // 5. Clear cart
    await this.cartService.clearCart(tenantId, dto.sessionId);

    // 6. Emit event & queue jobs
    this.eventEmitter.emit('order.created', { order: saved, tenantId });
    await this.ordersQueue.add('process-new-order', {
      orderId: saved._id.toString(),
      tenantId,
    }, { delay: 0 });

    this.logger.log(`Order created: ${saved.orderNumber} @ ${tenantId}`);
    return saved;
  }

  // ─── Find All (admin) ─────────────────────────────────────────────────────
  async findAll(
    tenantId: string,
    pagination: PaginationDto & { status?: OrderStatus; userId?: string },
  ): Promise<PaginatedResult<OrderDocument>> {
    const filter: Record<string, unknown> = { tenantId };
    if (pagination.status) filter.status = pagination.status;
    if (pagination.userId) filter.userId = new Types.ObjectId(pagination.userId);

    const { skip, limit } = pagination;
    const [data, total] = await Promise.all([
      this.orderModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('userId', 'email profile.firstName profile.lastName')
        .lean()
        .exec(),
      this.orderModel.countDocuments(filter),
    ]);

    return {
      data: data as unknown as OrderDocument[],
      meta: {
        total,
        page: pagination.page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNextPage: pagination.page * limit < total,
        hasPrevPage: pagination.page > 1,
      },
    };
  }

  // ─── Find My Orders (customer) ────────────────────────────────────────────
  async findMyOrders(
    tenantId: string,
    userId: string,
    pagination: PaginationDto,
  ): Promise<PaginatedResult<OrderDocument>> {
    return this.findAll(tenantId, { ...pagination, userId });
  }

  // ─── Find by ID ───────────────────────────────────────────────────────────
  async findById(
    tenantId: string,
    id: string,
    requestingUser?: JwtPayload,
  ): Promise<OrderDocument> {
    const order = await this.orderModel
      .findOne({ _id: id, tenantId })
      .populate('userId', 'email profile')
      .lean()
      .exec();

    if (!order) throw new NotFoundException('Order not found');

    // Customers can only view their own orders
    if (
      requestingUser?.role === UserRole.CUSTOMER &&
      order.userId?.toString() !== requestingUser.sub
    ) {
      throw new ForbiddenException('Access denied');
    }

    return order as OrderDocument;
  }

  // ─── Transition Status (state machine) ───────────────────────────────────
  async updateStatus(
    tenantId: string,
    id: string,
    dto: UpdateOrderStatusDto,
    changedBy: string,
  ): Promise<OrderDocument> {
    const order = await this.orderModel.findOne({ _id: id, tenantId });
    if (!order) throw new NotFoundException('Order not found');

    const allowedTransitions = ORDER_TRANSITIONS[order.status] ?? [];
    if (!allowedTransitions.includes(dto.status)) {
      throw new BadRequestException(
        `Cannot transition order from '${order.status}' to '${dto.status}'. ` +
        `Allowed: [${allowedTransitions.join(', ') || 'none'}]`,
      );
    }

    order.status = dto.status;
    order.statusHistory.push({
      status: dto.status,
      changedAt: new Date(),
      note: dto.note,
      changedBy,
    });

    if (dto.status === OrderStatus.DELIVERED) order.completedAt = new Date();
    if (dto.status === OrderStatus.CANCELLED) order.cancelledAt = new Date();

    const saved = await order.save();
    this.eventEmitter.emit(`order.status.${dto.status}`, { order: saved, tenantId });

    return saved;
  }

  // ─── Fulfil Order (mark as shipped) ──────────────────────────────────────
  async fulfillOrder(
    tenantId: string,
    id: string,
    dto: FulfillOrderDto,
    changedBy: string,
  ): Promise<OrderDocument> {
    const order = await this.orderModel.findOne({ _id: id, tenantId });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== OrderStatus.PROCESSING) {
      throw new BadRequestException('Only PROCESSING orders can be fulfilled');
    }

    order.shipping.trackingNumber = dto.trackingNumber;
    order.shipping.carrierName = dto.carrierName;
    order.shipping.trackingUrl = dto.trackingUrl;
    order.shipping.status = ShippingStatus.PICKED_UP;
    order.shipping.shippedAt = new Date();
    order.status = OrderStatus.SHIPPED;
    order.statusHistory.push({
      status: OrderStatus.SHIPPED,
      changedAt: new Date(),
      note: `Tracking: ${dto.trackingNumber} via ${dto.carrierName}`,
      changedBy,
    });

    // Deduct actual stock after fulfillment
    for (const item of order.items) {
      await this.productModel.updateOne(
        { _id: item.productId, 'variants._id': item.variantId },
        {
          $inc: {
            'variants.$.stock': -item.quantity,
            'variants.$.reservedStock': -item.quantity,
            totalSold: item.quantity,
            totalRevenue: item.subtotalInCents,
          },
        },
      );
    }

    const saved = await order.save();
    this.eventEmitter.emit('order.shipped', { order: saved, tenantId });
    return saved;
  }

  // ─── Cancel Order ─────────────────────────────────────────────────────────
  async cancelOrder(
    tenantId: string,
    id: string,
    dto: CancelOrderDto,
    cancelledBy: string,
  ): Promise<OrderDocument> {
    const order = await this.orderModel.findOne({ _id: id, tenantId });
    if (!order) throw new NotFoundException('Order not found');

    const cancellable = [OrderStatus.PENDING, OrderStatus.CONFIRMED];
    if (!cancellable.includes(order.status)) {
      throw new BadRequestException(
        `Cannot cancel an order with status '${order.status}'`,
      );
    }

    // Release reserved stock
    for (const item of order.items) {
      await this.productModel.updateOne(
        { _id: item.productId, 'variants._id': item.variantId },
        { $inc: { 'variants.$.reservedStock': -item.quantity } },
      );
    }

    order.status = OrderStatus.CANCELLED;
    order.cancelledAt = new Date();
    order.cancelReason = dto.reason;
    order.statusHistory.push({
      status: OrderStatus.CANCELLED,
      changedAt: new Date(),
      note: dto.reason,
      changedBy: cancelledBy,
    });

    const saved = await order.save();
    this.eventEmitter.emit('order.cancelled', { order: saved, tenantId });
    return saved;
  }

  // ─── Get Order Stats ──────────────────────────────────────────────────────
  async getStats(tenantId: string): Promise<Record<string, unknown>> {
    const [statusCounts, revenue] = await Promise.all([
      this.orderModel.aggregate([
        { $match: { tenantId } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      this.orderModel.aggregate([
        {
          $match: {
            tenantId,
            'payment.status': PaymentStatus.SUCCEEDED,
          },
        },
        {
          $group: {
            _id: null,
            totalRevenue: { $sum: '$pricing.totalInCents' },
            totalOrders: { $sum: 1 },
            avgOrderValue: { $avg: '$pricing.totalInCents' },
          },
        },
      ]),
    ]);

    return {
      byStatus: Object.fromEntries(statusCounts.map((s) => [s._id, s.count])),
      revenue: revenue[0] ?? { totalRevenue: 0, totalOrders: 0, avgOrderValue: 0 },
    };
  }

  // ─── Private ──────────────────────────────────────────────────────────────
  private async rollbackReservations(
    tenantId: string,
    reservations: { productId: string; variantId: string; qty: number }[],
  ): Promise<void> {
    await Promise.all(
      reservations.map(({ productId, variantId, qty }) =>
        this.productModel.updateOne(
          { _id: productId, tenantId, 'variants._id': variantId },
          { $inc: { 'variants.$.reservedStock': -qty } },
        ),
      ),
    );
  }
}
