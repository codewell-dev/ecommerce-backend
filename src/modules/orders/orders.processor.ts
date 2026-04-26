import { Processor, Process } from '@nestjs/bull';
import { Job } from 'bull';
import { Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Order, OrderDocument } from './schemas/order.schema';
import { OrderStatus, PaymentStatus } from '../../common/types';

@Processor('orders')
export class OrdersProcessor {
  private readonly logger = new Logger(OrdersProcessor.name);

  constructor(
    @InjectModel(Order.name) private orderModel: Model<OrderDocument>,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  @Process('process-new-order')
  async handleNewOrder(job: Job<{ orderId: string; tenantId: string }>): Promise<void> {
    const { orderId, tenantId } = job.data;
    this.logger.log(`Processing new order: ${orderId}`);

    try {
      const order = await this.orderModel.findById(orderId);
      if (!order) {
        this.logger.warn(`Order ${orderId} not found in processor`);
        return;
      }

      // Send confirmation email
      this.eventEmitter.emit('notification.order.confirmation', {
        orderId: order._id.toString(),
        orderNumber: order.orderNumber,
        email: order.guestEmail ?? 'user@email.com',
        tenantId,
      });

      this.logger.log(`Order ${order.orderNumber} processed successfully`);
    } catch (err) {
      this.logger.error(`Failed to process order ${orderId}:`, err);
      throw err; // BullMQ will retry
    }
  }

  @Process('auto-confirm-order')
  async handleAutoConfirm(job: Job<{ orderId: string }>): Promise<void> {
    const { orderId } = job.data;
    const order = await this.orderModel.findById(orderId);
    if (!order || order.status !== OrderStatus.PENDING) return;
    if (order.payment.status !== PaymentStatus.SUCCEEDED) return;

    order.status = OrderStatus.CONFIRMED;
    order.statusHistory.push({
      status: OrderStatus.CONFIRMED,
      changedAt: new Date(),
      note: 'Auto-confirmed after payment',
      changedBy: 'system',
    });
    await order.save();

    this.logger.log(`Order ${order.orderNumber} auto-confirmed`);
  }

  @Process('expire-unpaid-order')
  async handleExpireOrder(job: Job<{ orderId: string }>): Promise<void> {
    const { orderId } = job.data;
    const order = await this.orderModel.findById(orderId);
    if (!order || order.status !== OrderStatus.PENDING) return;
    if (order.payment.status === PaymentStatus.SUCCEEDED) return;

    order.status = OrderStatus.CANCELLED;
    order.cancelReason = 'Payment not received within time limit';
    order.cancelledAt = new Date();
    order.statusHistory.push({
      status: OrderStatus.CANCELLED,
      changedAt: new Date(),
      note: 'Auto-cancelled: payment timeout',
      changedBy: 'system',
    });
    await order.save();

    this.logger.log(`Order ${order.orderNumber} expired (no payment)`);
  }
}
