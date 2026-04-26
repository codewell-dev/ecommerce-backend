import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Cron, CronExpression } from '@nestjs/schedule';

// ─── Email Notification Queue Processor ───────────────────────────────────────
@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    @InjectQueue('notifications') private notificationsQueue: Queue,
  ) {}

  @OnEvent('notification.order.confirmation')
  async handleOrderConfirmation(payload: {
    orderId: string;
    orderNumber: string;
    email: string;
    tenantId: string;
  }) {
    await this.notificationsQueue.add(
      'send-email',
      {
        type: 'order-confirmation',
        to: payload.email,
        subject: `Order Confirmed: ${payload.orderNumber}`,
        data: payload,
      },
      { attempts: 3, backoff: { type: 'exponential', delay: 2000 } },
    );
  }

  @OnEvent('payment.succeeded')
  async handlePaymentSucceeded(payload: { orderId: string; tenantId: string }) {
    await this.notificationsQueue.add('send-email', {
      type: 'payment-receipt',
      ...payload,
    });
  }

  @OnEvent('order.shipped')
  async handleOrderShipped(payload: { order: any; tenantId: string }) {
    const { order } = payload;
    await this.notificationsQueue.add('send-email', {
      type: 'shipping-notification',
      email: order.guestEmail,
      orderNumber: order.orderNumber,
      trackingNumber: order.shipping?.trackingNumber,
      trackingUrl: order.shipping?.trackingUrl,
    });
  }

  @OnEvent('inventory.low-stock')
  async handleLowStock(payload: {
    tenantId: string;
    sku: string;
    stock: number;
  }) {
    this.logger.warn(
      `LOW STOCK: ${payload.sku} @ ${payload.tenantId} — ${payload.stock} remaining`,
    );
    await this.notificationsQueue.add('send-email', {
      type: 'low-stock-alert',
      ...payload,
    });
  }
}

// ─── Scheduled Jobs ───────────────────────────────────────────────────────────
@Injectable()
export class ScheduledJobsService {
  private readonly logger = new Logger(ScheduledJobsService.name);

  constructor(
    @InjectQueue('orders') private ordersQueue: Queue,
  ) {}

  // Expire unpaid orders older than 30 minutes every 5 minutes
  @Cron(CronExpression.EVERY_5_MINUTES)
  async expireUnpaidOrders() {
    this.logger.debug('Running: expire unpaid orders job');
    await this.ordersQueue.add(
      'expire-unpaid-orders',
      { cutoffMinutes: 30 },
      { removeOnComplete: true },
    );
  }
}

// ─── Queues Module ────────────────────────────────────────────────────────────
@Module({
  imports: [
    BullModule.registerQueue(
      { name: 'orders' },
      { name: 'notifications' },
      { name: 'inventory' },
    ),
  ],
  providers: [NotificationService, ScheduledJobsService],
  exports: [BullModule],
})
export class QueuesModule {}
