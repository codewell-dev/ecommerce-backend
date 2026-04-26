import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
  RawBodyRequest,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import Stripe from 'stripe';
import { Order, OrderDocument } from '../orders/schemas/order.schema';
import { PaymentStatus, OrderStatus } from '../../common/types';

export class CreatePaymentIntentDto {
  orderId: string;
  returnUrl?: string;
}

export class ConfirmPaymentDto {
  paymentMethodId: string;
}

@Injectable()
export class PaymentsService {
  private readonly stripe: Stripe;
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly configService: ConfigService,
    @InjectModel(Order.name) private orderModel: Model<OrderDocument>,
    private readonly eventEmitter: EventEmitter2,
  ) {
    this.stripe = new Stripe(
      this.configService.get<string>('stripe.secretKey') ?? '',
      {
        apiVersion: '2023-10-16',
        typescript: true,
      },
    );
  }

  // ─── Create Payment Intent ────────────────────────────────────────────────
  async createPaymentIntent(
    tenantId: string,
    dto: CreatePaymentIntentDto,
  ): Promise<{
    clientSecret: string;
    paymentIntentId: string;
    amount: number;
    currency: string;
  }> {
    const order = await this.orderModel.findOne({ _id: dto.orderId, tenantId });
    if (!order) throw new NotFoundException('Order not found');

    if (order.payment.status === PaymentStatus.SUCCEEDED) {
      throw new BadRequestException('Order is already paid');
    }

    if (order.status === OrderStatus.CANCELLED) {
      throw new BadRequestException('Cannot pay for a cancelled order');
    }

    // Create or retrieve existing payment intent
    let paymentIntent: Stripe.PaymentIntent;

    if (order.payment.stripePaymentIntentId) {
      paymentIntent = await this.stripe.paymentIntents.retrieve(
        order.payment.stripePaymentIntentId,
      );
    } else {
      paymentIntent = await this.stripe.paymentIntents.create({
        amount: order.pricing.totalInCents,
        currency: order.pricing.currency.toLowerCase(),
        metadata: {
          tenantId,
          orderId: order._id.toString(),
          orderNumber: order.orderNumber,
        },
        description: `Order ${order.orderNumber} — Tenant: ${tenantId}`,
        receipt_email: order.guestEmail,
        automatic_payment_methods: { enabled: true },
      });

      // Store intent id on order
      await this.orderModel.findByIdAndUpdate(order._id, {
        $set: {
          'payment.stripePaymentIntentId': paymentIntent.id,
          'payment.status': PaymentStatus.PROCESSING,
        },
      });
    }

    return {
      clientSecret: paymentIntent.client_secret!,
      paymentIntentId: paymentIntent.id,
      amount: paymentIntent.amount,
      currency: paymentIntent.currency,
    };
  }

  // ─── Handle Stripe Webhook ────────────────────────────────────────────────
  async handleWebhook(
    rawBody: Buffer,
    signature: string,
  ): Promise<{ received: boolean }> {
    let event: Stripe.Event;

    try {
      event = this.stripe.webhooks.constructEvent(
        rawBody,
        signature,
        this.configService.get<string>('stripe.webhookSecret') ?? '',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Webhook verification failed';
      this.logger.error(`Webhook signature verification failed: ${msg}`);
      throw new BadRequestException(`Webhook Error: ${msg}`);
    }

    this.logger.log(`Stripe webhook received: ${event.type}`);

    switch (event.type) {
      case 'payment_intent.succeeded':
        await this.handlePaymentSucceeded(event.data.object as Stripe.PaymentIntent);
        break;

      case 'payment_intent.payment_failed':
        await this.handlePaymentFailed(event.data.object as Stripe.PaymentIntent);
        break;

      case 'charge.refunded':
        await this.handleChargeRefunded(event.data.object as Stripe.Charge);
        break;

      case 'payment_intent.canceled':
        await this.handlePaymentCancelled(event.data.object as Stripe.PaymentIntent);
        break;

      default:
        this.logger.debug(`Unhandled webhook event: ${event.type}`);
    }

    return { received: true };
  }

  // ─── Get Payment Details ──────────────────────────────────────────────────
  async getPaymentDetails(
    tenantId: string,
    orderId: string,
  ): Promise<{ order: OrderDocument; paymentIntent?: Stripe.PaymentIntent }> {
    const order = await this.orderModel
      .findOne({ _id: orderId, tenantId })
      .lean()
      .exec();
    if (!order) throw new NotFoundException('Order not found');

    let paymentIntent: Stripe.PaymentIntent | undefined;
    if (order.payment.stripePaymentIntentId) {
      paymentIntent = await this.stripe.paymentIntents.retrieve(
        order.payment.stripePaymentIntentId,
      );
    }

    return { order: order as OrderDocument, paymentIntent };
  }

  // ─── Issue Refund ─────────────────────────────────────────────────────────
  async refund(
    tenantId: string,
    orderId: string,
    amountInCents: number,
    reason: string,
  ): Promise<Stripe.Refund> {
    const order = await this.orderModel.findOne({ _id: orderId, tenantId });
    if (!order) throw new NotFoundException('Order not found');
    if (order.payment.status !== PaymentStatus.SUCCEEDED) {
      throw new BadRequestException('Order has not been paid');
    }

    const maxRefund =
      order.pricing.totalInCents - order.payment.amountRefundedInCents;
    if (amountInCents > maxRefund) {
      throw new BadRequestException(
        `Cannot refund ${amountInCents} cents. Maximum refundable: ${maxRefund} cents`,
      );
    }

    const refund = await this.stripe.refunds.create({
      payment_intent: order.payment.stripePaymentIntentId!,
      amount: amountInCents,
      reason: 'requested_by_customer',
      metadata: { tenantId, orderId, reason },
    });

    const newRefundedTotal = order.payment.amountRefundedInCents + amountInCents;
    const newStatus =
      newRefundedTotal >= order.pricing.totalInCents
        ? PaymentStatus.REFUNDED
        : PaymentStatus.PARTIALLY_REFUNDED;

    await this.orderModel.findByIdAndUpdate(order._id, {
      $set: {
        'payment.status': newStatus,
        'payment.amountRefundedInCents': newRefundedTotal,
      },
    });

    this.eventEmitter.emit('payment.refunded', {
      orderId,
      tenantId,
      amountInCents,
      reason,
    });

    return refund;
  }

  // ─── Private Webhook Handlers ─────────────────────────────────────────────

  private async handlePaymentSucceeded(pi: Stripe.PaymentIntent): Promise<void> {
    const { orderId, tenantId } = pi.metadata;
    if (!orderId || !tenantId) return;

    const charge = pi.latest_charge as Stripe.Charge | null;

    await this.orderModel.findByIdAndUpdate(orderId, {
      $set: {
        'payment.status': PaymentStatus.SUCCEEDED,
        'payment.amountPaidInCents': pi.amount_received,
        'payment.stripeChargeId': typeof charge === 'string' ? charge : charge?.id,
        'payment.paidAt': new Date(),
        'payment.last4': (charge as any)?.payment_method_details?.card?.last4,
        'payment.cardBrand': (charge as any)?.payment_method_details?.card?.brand,
        status: OrderStatus.CONFIRMED,
      },
      $push: {
        statusHistory: {
          status: OrderStatus.CONFIRMED,
          changedAt: new Date(),
          note: `Payment confirmed via Stripe (${pi.id})`,
          changedBy: 'system',
        },
      },
    });

    this.eventEmitter.emit('payment.succeeded', { orderId, tenantId });
    this.logger.log(`Payment succeeded for order ${orderId}`);
  }

  private async handlePaymentFailed(pi: Stripe.PaymentIntent): Promise<void> {
    const { orderId, tenantId } = pi.metadata;
    if (!orderId || !tenantId) return;

    const failureReason =
      pi.last_payment_error?.message ?? 'Payment failed';

    await this.orderModel.findByIdAndUpdate(orderId, {
      $set: {
        'payment.status': PaymentStatus.FAILED,
        'payment.failureReason': failureReason,
        status: OrderStatus.FAILED,
      },
      $push: {
        statusHistory: {
          status: OrderStatus.FAILED,
          changedAt: new Date(),
          note: `Payment failed: ${failureReason}`,
          changedBy: 'system',
        },
      },
    });

    this.eventEmitter.emit('payment.failed', { orderId, tenantId, failureReason });
    this.logger.warn(`Payment failed for order ${orderId}: ${failureReason}`);
  }

  private async handleChargeRefunded(charge: Stripe.Charge): Promise<void> {
    const piId = typeof charge.payment_intent === 'string'
      ? charge.payment_intent
      : charge.payment_intent?.id;

    if (!piId) return;

    const order = await this.orderModel.findOne({
      'payment.stripePaymentIntentId': piId,
    });
    if (!order) return;

    this.logger.log(`Charge refunded for order ${order.orderNumber}`);
  }

  private async handlePaymentCancelled(pi: Stripe.PaymentIntent): Promise<void> {
    const { orderId } = pi.metadata;
    if (!orderId) return;

    await this.orderModel.findByIdAndUpdate(orderId, {
      $set: { 'payment.status': PaymentStatus.CANCELLED },
    });
  }
}
