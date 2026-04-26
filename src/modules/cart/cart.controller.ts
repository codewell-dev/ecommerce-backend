import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Headers,
  HttpCode,
  HttpStatus,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiHeader,
  ApiSecurity,
  ApiBody,
} from '@nestjs/swagger';
import { CartService, AddToCartDto, UpdateCartItemDto } from './cart.service';
import { CurrentTenant, Public } from '../../common/decorators';
import { TenantGuard } from '../../common/guards';

@ApiTags('Cart')
@ApiSecurity('Tenant-ID')
@ApiHeader({
  name: 'X-Session-ID',
  description: 'Cart session ID (UUID). Generate client-side and persist in localStorage/cookie.',
  required: true,
  example: '550e8400-e29b-41d4-a716-446655440000',
})
@Public()
@UseGuards(TenantGuard)
@Controller({ path: 'cart', version: '1' })
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Get()
  @ApiOperation({
    summary: 'Get current cart',
    description:
      'Retrieves the cart for the given session. Returns an empty cart if none exists. Cart persists for **7 days** in Redis.',
  })
  @ApiResponse({
    status: 200,
    description: 'Cart contents',
    schema: {
      example: {
        tenantId: 'my-store',
        sessionId: '550e8400-e29b-41d4-a716-446655440000',
        items: [
          {
            productId: '65a1b2c3d4e5f6a7b8c9d0e1',
            variantId: '65a1b2c3d4e5f6a7b8c9d0e2',
            sku: 'SHIRT-RED-M',
            name: 'Classic Cotton Shirt',
            slug: 'classic-cotton-shirt',
            imageUrl: 'https://cdn.store.com/shirt-red.jpg',
            priceInCents: 2999,
            comparePriceInCents: 3999,
            quantity: 2,
            attributes: [{ name: 'Color', value: 'Red' }, { name: 'Size', value: 'M' }],
          },
        ],
        itemCount: 2,
        subtotalInCents: 5998,
        discountInCents: 0,
        totalInCents: 5998,
        updatedAt: '2024-01-15T10:30:00.000Z',
        expiresAt: '2024-01-22T10:30:00.000Z',
      },
    },
  })
  getCart(
    @CurrentTenant() tenantId: string,
    @Headers('x-session-id') sessionId: string,
  ) {
    this.assertSession(sessionId);
    return this.cartService.getCart(tenantId, sessionId);
  }

  @Post('items')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Add item to cart',
    description:
      'Adds a product variant to the cart. If the variant already exists, quantity is incremented. Stock availability is validated at this point.',
  })
  @ApiBody({
    schema: {
      required: ['productId', 'variantId', 'quantity'],
      properties: {
        productId:  { type: 'string', example: '65a1b2c3d4e5f6a7b8c9d0e1' },
        variantId:  { type: 'string', example: '65a1b2c3d4e5f6a7b8c9d0e2' },
        quantity:   { type: 'number', example: 1, minimum: 1 },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Updated cart' })
  @ApiResponse({ status: 400, description: 'Insufficient stock or invalid quantity' })
  @ApiResponse({ status: 404, description: 'Product or variant not found' })
  addItem(
    @CurrentTenant() tenantId: string,
    @Headers('x-session-id') sessionId: string,
    @Body() dto: AddToCartDto,
  ) {
    this.assertSession(sessionId);
    return this.cartService.addItem(tenantId, sessionId, dto);
  }

  @Patch('items/:variantId')
  @ApiOperation({
    summary: 'Update item quantity',
    description: 'Updates the quantity of a specific cart item. Set quantity to 0 to remove the item.',
  })
  @ApiParam({ name: 'variantId', description: 'Variant ObjectId' })
  @ApiBody({
    schema: {
      required: ['quantity'],
      properties: {
        quantity: { type: 'number', example: 3, minimum: 0 },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Updated cart' })
  updateItem(
    @CurrentTenant() tenantId: string,
    @Headers('x-session-id') sessionId: string,
    @Param('variantId') variantId: string,
    @Body() dto: UpdateCartItemDto,
  ) {
    this.assertSession(sessionId);
    return this.cartService.updateItem(tenantId, sessionId, variantId, dto);
  }

  @Delete('items/:variantId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove item from cart' })
  @ApiParam({ name: 'variantId', description: 'Variant ObjectId' })
  @ApiResponse({ status: 200, description: 'Updated cart' })
  @ApiResponse({ status: 404, description: 'Item not found in cart' })
  removeItem(
    @CurrentTenant() tenantId: string,
    @Headers('x-session-id') sessionId: string,
    @Param('variantId') variantId: string,
  ) {
    this.assertSession(sessionId);
    return this.cartService.removeItem(tenantId, sessionId, variantId);
  }

  @Delete()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Clear entire cart' })
  @ApiResponse({ status: 200, description: 'Empty cart' })
  clearCart(
    @CurrentTenant() tenantId: string,
    @Headers('x-session-id') sessionId: string,
  ) {
    this.assertSession(sessionId);
    return this.cartService.clearCart(tenantId, sessionId);
  }

  @Post('coupon')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Apply coupon code' })
  @ApiBody({
    schema: {
      properties: { couponCode: { type: 'string', example: 'SUMMER20' } },
    },
  })
  @ApiResponse({ status: 200, description: 'Coupon applied, cart updated with discount' })
  @ApiResponse({ status: 400, description: 'Invalid or expired coupon' })
  applyCoupon(
    @CurrentTenant() tenantId: string,
    @Headers('x-session-id') sessionId: string,
    @Body('couponCode') couponCode: string,
  ) {
    this.assertSession(sessionId);
    return this.cartService.applyCoupon(tenantId, sessionId, couponCode);
  }

  @Delete('coupon')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove applied coupon' })
  removeCoupon(
    @CurrentTenant() tenantId: string,
    @Headers('x-session-id') sessionId: string,
  ) {
    this.assertSession(sessionId);
    return this.cartService.removeCoupon(tenantId, sessionId);
  }

  @Post('merge')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Merge guest cart into user cart',
    description:
      'Call this after user login to merge their anonymous cart into their account cart.',
  })
  @ApiBody({
    schema: {
      properties: {
        guestSessionId: { type: 'string', description: 'Anonymous session ID from before login' },
        userSessionId:  { type: 'string', description: 'User-bound session ID after login' },
      },
    },
  })
  mergeCart(
    @CurrentTenant() tenantId: string,
    @Body('guestSessionId') guestSessionId: string,
    @Body('userSessionId') userSessionId: string,
  ) {
    if (!guestSessionId || !userSessionId) {
      throw new BadRequestException('Both guestSessionId and userSessionId are required');
    }
    return this.cartService.mergeGuestCart(tenantId, guestSessionId, userSessionId);
  }

  private assertSession(sessionId: string): void {
    if (!sessionId) {
      throw new BadRequestException('X-Session-ID header is required');
    }
  }
}
