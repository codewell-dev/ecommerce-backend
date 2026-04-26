import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray, IsEmail, IsEnum, IsNotEmpty, IsOptional,
  IsString, ValidateNested, IsBoolean,
} from 'class-validator';
import { Type } from 'class-transformer';
import { OrderStatus, PaymentMethod, Currency } from '../../../common/types';

export class OrderAddressDto {
  @ApiProperty({ example: 'John' })  @IsNotEmpty() @IsString() firstName: string;
  @ApiProperty({ example: 'Doe' })   @IsNotEmpty() @IsString() lastName: string;
  @ApiPropertyOptional({ example: 'Acme Corp' }) @IsOptional() @IsString() company?: string;
  @ApiProperty({ example: '123 Main St' }) @IsNotEmpty() @IsString() line1: string;
  @ApiPropertyOptional({ example: 'Apt 4B' }) @IsOptional() @IsString() line2?: string;
  @ApiProperty({ example: 'New York' }) @IsNotEmpty() @IsString() city: string;
  @ApiProperty({ example: 'NY' }) @IsNotEmpty() @IsString() state: string;
  @ApiProperty({ example: '10001' }) @IsNotEmpty() @IsString() postalCode: string;
  @ApiProperty({ example: 'US', description: 'ISO 3166-1 alpha-2 country code' }) @IsNotEmpty() @IsString() country: string;
  @ApiPropertyOptional({ example: '+1 555-0100' }) @IsOptional() @IsString() phone?: string;
}

export class CreateOrderDto {
  @ApiProperty({ description: 'Cart session ID to convert into an order' })
  @IsNotEmpty() @IsString()
  sessionId: string;

  @ApiProperty({ type: OrderAddressDto, description: 'Shipping destination' })
  @ValidateNested() @Type(() => OrderAddressDto)
  shippingAddress: OrderAddressDto;

  @ApiPropertyOptional({ type: OrderAddressDto, description: 'Billing address (defaults to shipping if omitted)' })
  @IsOptional() @ValidateNested() @Type(() => OrderAddressDto)
  billingAddress?: OrderAddressDto;

  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.STRIPE_CARD })
  @IsEnum(PaymentMethod)
  paymentMethod: PaymentMethod;

  @ApiPropertyOptional({ description: 'Selected shipping method ID' })
  @IsOptional() @IsString()
  shippingMethodId?: string;

  @ApiPropertyOptional({ example: 'Please leave at front door' })
  @IsOptional() @IsString()
  notes?: string;

  @ApiPropertyOptional({ description: 'Guest checkout email (if not authenticated)' })
  @IsOptional() @IsEmail()
  guestEmail?: string;
}

export class UpdateOrderStatusDto {
  @ApiProperty({ enum: OrderStatus, example: OrderStatus.CONFIRMED })
  @IsEnum(OrderStatus)
  status: OrderStatus;

  @ApiPropertyOptional({ example: 'Payment verified, processing started' })
  @IsOptional() @IsString()
  note?: string;
}

export class FulfillOrderDto {
  @ApiProperty({ example: 'FEDEX-1Z999AA10123456784' })
  @IsNotEmpty() @IsString()
  trackingNumber: string;

  @ApiProperty({ example: 'FedEx' })
  @IsNotEmpty() @IsString()
  carrierName: string;

  @ApiPropertyOptional({ example: 'https://fedex.com/track?n=1Z999AA10123456784' })
  @IsOptional() @IsString()
  trackingUrl?: string;
}

export class CancelOrderDto {
  @ApiProperty({ example: 'Customer requested cancellation' })
  @IsNotEmpty() @IsString()
  reason: string;
}

export class RefundOrderDto {
  @ApiProperty({ description: 'Amount to refund in cents', example: 2999 })
  amountInCents: number;

  @ApiProperty({ example: 'Product damaged during shipping' })
  @IsNotEmpty() @IsString()
  reason: string;
}

export class OrderResponseDto {
  @ApiProperty({ example: '65a1b2c3d4e5f6a7b8c9d0e1' })        _id: string;
  @ApiProperty({ example: 'ORD-2024-00001' })                   orderNumber: string;
  @ApiProperty({ enum: OrderStatus })                            status: OrderStatus;
  @ApiProperty({ example: '65a1b2c3d4e5f6a7b8c9d0e2' })        userId?: string;
  @ApiPropertyOptional({ example: 'guest@example.com' })        guestEmail?: string;
  @ApiProperty({ description: 'Order line items (price snapshot at time of order)' }) items: unknown[];
  @ApiProperty({ description: 'Delivery address snapshot' })    shippingAddress: unknown;
  @ApiProperty({ description: 'Full price breakdown' })         pricing: unknown;
  @ApiProperty({ description: 'Payment status & details' })     payment: unknown;
  @ApiProperty({ description: 'Shipping/fulfillment details' }) shipping: unknown;
  @ApiProperty({ description: 'Status change history' })        statusHistory: unknown[];
  @ApiProperty({ example: '2024-01-15T10:30:00.000Z' })        createdAt: Date;
  @ApiProperty({ example: '2024-01-15T10:30:00.000Z' })        updatedAt: Date;
}
