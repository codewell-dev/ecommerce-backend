import {
  Controller, Get, Post, Body, Param, Req,
  HttpCode, HttpStatus, UseGuards, Headers, RawBodyRequest,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiResponse, ApiBearerAuth,
  ApiParam, ApiSecurity, ApiBody, ApiHeader,
} from '@nestjs/swagger';
import { Request } from 'express';
import { PaymentsService, CreatePaymentIntentDto } from './payments.service';
import { CurrentTenant, Roles, Public, SkipTransform } from '../../common/decorators';
import { JwtAuthGuard, RolesGuard, TenantGuard } from '../../common/guards';
import { UserRole } from '../../common/types';

@ApiTags('Payments')
@Controller({ path: 'payments', version: '1' })
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  // ─── Create Payment Intent (client-side Stripe.js) ────────────────────────
  @Post('intent')
  @UseGuards(TenantGuard, JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiSecurity('Tenant-ID')
  @ApiOperation({
    summary: 'Create Stripe Payment Intent',
    description: `Creates a Stripe PaymentIntent for the given order. 
Returns a \`clientSecret\` for use with Stripe.js on the frontend to complete payment.

**Flow:**
1. Call this endpoint to get \`clientSecret\`
2. Use Stripe.js \`stripe.confirmPayment({ clientSecret })\` on the frontend
3. Stripe will redirect to \`returnUrl\` after payment
4. Stripe webhook will automatically update order status`,
  })
  @ApiBody({
    schema: {
      required: ['orderId'],
      properties: {
        orderId: { type: 'string', example: '65a1b2c3d4e5f6a7b8c9d0e1' },
        returnUrl: { type: 'string', example: 'https://mystore.com/order/success' },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Payment intent created',
    schema: {
      example: {
        clientSecret: 'pi_3OX1234_secret_abc123',
        paymentIntentId: 'pi_3OX1234',
        amount: 2999,
        currency: 'usd',
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Order already paid or cancelled' })
  createIntent(
    @CurrentTenant() tenantId: string,
    @Body() dto: CreatePaymentIntentDto,
  ) {
    return this.paymentsService.createPaymentIntent(tenantId, dto);
  }

  // ─── Get Payment Details ──────────────────────────────────────────────────
  @Get('order/:orderId')
  @UseGuards(TenantGuard, JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiSecurity('Tenant-ID')
  @ApiOperation({ summary: 'Get payment details for an order' })
  @ApiParam({ name: 'orderId', description: 'Order ObjectId' })
  @ApiResponse({ status: 200, description: 'Payment details including Stripe info' })
  getPaymentDetails(
    @CurrentTenant() tenantId: string,
    @Param('orderId') orderId: string,
  ) {
    return this.paymentsService.getPaymentDetails(tenantId, orderId);
  }

  // ─── Issue Refund (admin) ─────────────────────────────────────────────────
  @Post('order/:orderId/refund')
  @UseGuards(TenantGuard, JwtAuthGuard, RolesGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiSecurity('Tenant-ID')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary: 'Issue a refund (admin)',
    description: 'Issues a full or partial refund via Stripe. Amount is in cents.',
  })
  @ApiParam({ name: 'orderId', description: 'Order ObjectId' })
  @ApiBody({
    schema: {
      required: ['amountInCents', 'reason'],
      properties: {
        amountInCents: { type: 'number', example: 2999, description: 'Amount to refund in cents' },
        reason: { type: 'string', example: 'Product arrived damaged' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Refund issued' })
  @ApiResponse({ status: 400, description: 'Refund amount exceeds paid amount' })
  issueRefund(
    @CurrentTenant() tenantId: string,
    @Param('orderId') orderId: string,
    @Body('amountInCents') amountInCents: number,
    @Body('reason') reason: string,
  ) {
    return this.paymentsService.refund(tenantId, orderId, amountInCents, reason);
  }

  // ─── Stripe Webhook Endpoint ──────────────────────────────────────────────
  @Post('webhooks/stripe')
  @Public()
  @SkipTransform()
  @HttpCode(HttpStatus.OK)
  @ApiTags('Webhooks')
  @ApiOperation({
    summary: 'Stripe webhook receiver',
    description: `**Internal endpoint** — do not call manually.
    
Configure in your Stripe Dashboard: \`POST https://api.yourstore.com/api/v1/payments/webhooks/stripe\`

**Handled events:**
- \`payment_intent.succeeded\` → marks order CONFIRMED
- \`payment_intent.payment_failed\` → marks order FAILED
- \`charge.refunded\` → updates refund status
- \`payment_intent.canceled\` → cancels payment`,
  })
  @ApiHeader({
    name: 'stripe-signature',
    description: 'Stripe webhook signature (auto-added by Stripe)',
    required: true,
  })
  @ApiResponse({ status: 200, schema: { properties: { received: { type: 'boolean' } } } })
  @ApiResponse({ status: 400, description: 'Invalid Stripe signature' })
  handleStripeWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string,
  ) {
    return this.paymentsService.handleWebhook(req.rawBody!, signature);
  }
}
