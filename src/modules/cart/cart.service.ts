import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import { Inject } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import { Product, ProductDocument } from '../products/schemas/product.schema';

// ─── Cart Types ───────────────────────────────────────────────────────────────

export interface CartItem {
  productId: string;
  variantId: string;
  sku: string;
  name: string;
  slug: string;
  imageUrl?: string;
  priceInCents: number;
  comparePriceInCents?: number;
  quantity: number;
  attributes: { name: string; value: string }[];
  addedAt: string;
}

export interface Cart {
  tenantId: string;
  sessionId: string;
  userId?: string;
  items: CartItem[];
  couponCode?: string;
  discountInCents: number;
  subtotalInCents: number;
  totalInCents: number;
  itemCount: number;
  updatedAt: string;
  expiresAt: string;
}

export class AddToCartDto {
  productId: string;
  variantId: string;
  quantity: number;
}

export class UpdateCartItemDto {
  quantity: number;
}

// ─── Cart Service ─────────────────────────────────────────────────────────────

@Injectable()
export class CartService {
  private readonly logger = new Logger(CartService.name);
  private readonly CART_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

  constructor(
    @InjectModel(Product.name) private productModel: Model<ProductDocument>,
    @Inject(CACHE_MANAGER) private cache: Cache,
    private readonly configService: ConfigService,
  ) {}

  // ─── Get Cart ───────────────────────────────────────────────────────────
  async getCart(tenantId: string, sessionId: string): Promise<Cart> {
    const key = this.cartKey(tenantId, sessionId);
    const cart = await this.cache.get<Cart>(key);
    return cart ?? this.emptyCart(tenantId, sessionId);
  }

  // ─── Add Item ───────────────────────────────────────────────────────────
  async addItem(
    tenantId: string,
    sessionId: string,
    dto: AddToCartDto,
  ): Promise<Cart> {
    const { product, variant } = await this.resolveProductVariant(
      tenantId,
      dto.productId,
      dto.variantId,
    );

    if (dto.quantity < 1) {
      throw new BadRequestException('Quantity must be at least 1');
    }

    const availableStock = variant.stock - (variant.reservedStock ?? 0);
    if (availableStock < dto.quantity) {
      throw new BadRequestException(
        `Only ${availableStock} unit(s) available in stock`,
      );
    }

    const cart = await this.getCart(tenantId, sessionId);

    const existingIdx = cart.items.findIndex(
      (i) => i.variantId === dto.variantId,
    );

    if (existingIdx >= 0) {
      const newQty = cart.items[existingIdx].quantity + dto.quantity;
      if (newQty > availableStock) {
        throw new BadRequestException(
          `Cannot add ${dto.quantity} more. Only ${availableStock - cart.items[existingIdx].quantity} additional unit(s) available.`,
        );
      }
      cart.items[existingIdx].quantity = newQty;
    } else {
      const primaryImage = product.images?.find((i) => i.isPrimary) ?? product.images?.[0];
      cart.items.push({
        productId: dto.productId,
        variantId: dto.variantId,
        sku: variant.sku,
        name: product.name,
        slug: product.slug,
        imageUrl: primaryImage?.url,
        priceInCents: variant.priceInCents,
        comparePriceInCents: variant.comparePriceInCents,
        quantity: dto.quantity,
        attributes: variant.attributes ?? [],
        addedAt: new Date().toISOString(),
      });
    }

    return this.saveCart(cart);
  }

  // ─── Update Item Quantity ────────────────────────────────────────────────
  async updateItem(
    tenantId: string,
    sessionId: string,
    variantId: string,
    dto: UpdateCartItemDto,
  ): Promise<Cart> {
    if (dto.quantity < 1) {
      return this.removeItem(tenantId, sessionId, variantId);
    }

    const cart = await this.getCart(tenantId, sessionId);
    const idx = cart.items.findIndex((i) => i.variantId === variantId);
    if (idx < 0) throw new NotFoundException('Item not found in cart');

    // Verify stock
    const { variant } = await this.resolveProductVariant(
      tenantId,
      cart.items[idx].productId,
      variantId,
    );
    const available = variant.stock - (variant.reservedStock ?? 0);
    if (dto.quantity > available) {
      throw new BadRequestException(`Only ${available} unit(s) available`);
    }

    cart.items[idx].quantity = dto.quantity;
    return this.saveCart(cart);
  }

  // ─── Remove Item ─────────────────────────────────────────────────────────
  async removeItem(
    tenantId: string,
    sessionId: string,
    variantId: string,
  ): Promise<Cart> {
    const cart = await this.getCart(tenantId, sessionId);
    const before = cart.items.length;
    cart.items = cart.items.filter((i) => i.variantId !== variantId);
    if (cart.items.length === before) {
      throw new NotFoundException('Item not found in cart');
    }
    return this.saveCart(cart);
  }

  // ─── Clear Cart ───────────────────────────────────────────────────────────
  async clearCart(tenantId: string, sessionId: string): Promise<Cart> {
    const cart = await this.getCart(tenantId, sessionId);
    cart.items = [];
    cart.couponCode = undefined;
    cart.discountInCents = 0;
    return this.saveCart(cart);
  }

  // ─── Merge Guest Cart into User Cart ─────────────────────────────────────
  async mergeGuestCart(
    tenantId: string,
    guestSessionId: string,
    userSessionId: string,
  ): Promise<Cart> {
    const [guestCart, userCart] = await Promise.all([
      this.getCart(tenantId, guestSessionId),
      this.getCart(tenantId, userSessionId),
    ]);

    for (const item of guestCart.items) {
      const existingIdx = userCart.items.findIndex(
        (i) => i.variantId === item.variantId,
      );
      if (existingIdx >= 0) {
        userCart.items[existingIdx].quantity += item.quantity;
      } else {
        userCart.items.push(item);
      }
    }

    // Delete guest cart
    await this.cache.del(this.cartKey(tenantId, guestSessionId));
    return this.saveCart(userCart);
  }

  // ─── Apply Coupon ─────────────────────────────────────────────────────────
  async applyCoupon(
    tenantId: string,
    sessionId: string,
    couponCode: string,
  ): Promise<Cart> {
    // Coupon validation logic goes here (integrate with promotions module)
    const cart = await this.getCart(tenantId, sessionId);
    cart.couponCode = couponCode.toUpperCase();
    // TODO: calculate actual discount from coupon service
    cart.discountInCents = 0;
    return this.saveCart(cart);
  }

  // ─── Remove Coupon ────────────────────────────────────────────────────────
  async removeCoupon(tenantId: string, sessionId: string): Promise<Cart> {
    const cart = await this.getCart(tenantId, sessionId);
    cart.couponCode = undefined;
    cart.discountInCents = 0;
    return this.saveCart(cart);
  }

  // ─── Get Cart for Checkout (validated) ───────────────────────────────────
  async getValidatedCartForCheckout(
    tenantId: string,
    sessionId: string,
  ): Promise<Cart> {
    const cart = await this.getCart(tenantId, sessionId);

    if (cart.items.length === 0) {
      throw new BadRequestException('Cart is empty');
    }

    // Re-validate all items against current stock and prices
    const validatedItems: CartItem[] = [];
    const warnings: string[] = [];

    for (const item of cart.items) {
      try {
        const { product, variant } = await this.resolveProductVariant(
          tenantId,
          item.productId,
          item.variantId,
        );

        const available = variant.stock - (variant.reservedStock ?? 0);
        const qty = Math.min(item.quantity, available);

        if (qty <= 0) {
          warnings.push(`"${item.name}" is out of stock and was removed from cart`);
          continue;
        }

        if (qty < item.quantity) {
          warnings.push(
            `"${item.name}" quantity adjusted to ${qty} (limited stock)`,
          );
        }

        validatedItems.push({
          ...item,
          quantity: qty,
          priceInCents: variant.priceInCents, // use latest price
          name: product.name,
        });
      } catch {
        warnings.push(`"${item.name}" is no longer available and was removed`);
      }
    }

    cart.items = validatedItems;
    const saved = await this.saveCart(cart);

    if (warnings.length > 0) {
      (saved as Cart & { warnings: string[] }).warnings = warnings;
    }

    return saved;
  }

  // ─── Private Helpers ──────────────────────────────────────────────────────

  private async resolveProductVariant(
    tenantId: string,
    productId: string,
    variantId: string,
  ): Promise<{ product: ProductDocument; variant: any }> {
    const product = await this.productModel
      .findOne({ _id: productId, tenantId })
      .lean()
      .exec();

    if (!product) throw new NotFoundException('Product not found');

    const variant = (product as any).variants?.find(
      (v: any) => v._id?.toString() === variantId,
    );
    if (!variant) throw new NotFoundException('Product variant not found');
    if (!variant.isActive) {
      throw new BadRequestException('This variant is currently unavailable');
    }

    return { product: product as ProductDocument, variant };
  }

  private recalculate(cart: Cart): Cart {
    cart.subtotalInCents = cart.items.reduce(
      (sum, item) => sum + item.priceInCents * item.quantity,
      0,
    );
    cart.itemCount = cart.items.reduce((sum, item) => sum + item.quantity, 0);
    cart.totalInCents = Math.max(
      0,
      cart.subtotalInCents - cart.discountInCents,
    );
    cart.updatedAt = new Date().toISOString();
    return cart;
  }

  private async saveCart(cart: Cart): Promise<Cart> {
    const recalculated = this.recalculate(cart);
    recalculated.expiresAt = new Date(
      Date.now() + this.CART_TTL_SECONDS * 1000,
    ).toISOString();

    await this.cache.set(
      this.cartKey(cart.tenantId, cart.sessionId),
      recalculated,
      this.CART_TTL_SECONDS * 1000,
    );
    return recalculated;
  }

  private cartKey(tenantId: string, sessionId: string): string {
    return `cart:${tenantId}:${sessionId}`;
  }

  private emptyCart(tenantId: string, sessionId: string): Cart {
    return {
      tenantId,
      sessionId,
      items: [],
      discountInCents: 0,
      subtotalInCents: 0,
      totalInCents: 0,
      itemCount: 0,
      updatedAt: new Date().toISOString(),
      expiresAt: new Date(
        Date.now() + this.CART_TTL_SECONDS * 1000,
      ).toISOString(),
    };
  }
}
