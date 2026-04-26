import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { ConfigService } from '@nestjs/config';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { CartService } from '../../../src/modules/cart/cart.service';
import { Product } from '../../../src/modules/products/schemas/product.schema';

// ─── Test Fixtures ────────────────────────────────────────────────────────────

const mockVariant = {
  _id: { toString: () => 'variant-1' },
  sku: 'SHIRT-RED-M',
  priceInCents: 2999,
  stock: 10,
  reservedStock: 2,
  isActive: true,
  attributes: [{ name: 'Color', value: 'Red' }],
};

const mockProduct = {
  _id: 'product-1',
  name: 'Classic Shirt',
  slug: 'classic-shirt',
  tenantId: 'test-store',
  variants: [mockVariant],
  images: [{ url: 'https://cdn.com/shirt.jpg', isPrimary: true }],
};

const mockCart = {
  tenantId: 'test-store',
  sessionId: 'session-abc',
  items: [],
  discountInCents: 0,
  subtotalInCents: 0,
  totalInCents: 0,
  itemCount: 0,
  updatedAt: new Date().toISOString(),
  expiresAt: new Date().toISOString(),
};

const mockProductModel = {
  findOne: jest.fn().mockReturnValue({
    lean: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(mockProduct),
    }),
  }),
};

const mockCache = {
  get: jest.fn(),
  set: jest.fn().mockResolvedValue(undefined),
  del: jest.fn().mockResolvedValue(undefined),
};

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('CartService', () => {
  let service: CartService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CartService,
        { provide: getModelToken(Product.name), useValue: mockProductModel },
        { provide: CACHE_MANAGER, useValue: mockCache },
        { provide: ConfigService, useValue: { get: jest.fn() } },
      ],
    }).compile();

    service = module.get<CartService>(CartService);
    jest.clearAllMocks();
  });

  describe('getCart()', () => {
    it('should return an empty cart when none exists in Redis', async () => {
      mockCache.get.mockResolvedValue(null);

      const cart = await service.getCart('test-store', 'session-abc');

      expect(cart.tenantId).toBe('test-store');
      expect(cart.sessionId).toBe('session-abc');
      expect(cart.items).toHaveLength(0);
      expect(cart.totalInCents).toBe(0);
    });

    it('should return existing cart from Redis', async () => {
      const existingCart = { ...mockCart, items: [{ variantId: 'v1', quantity: 2 }] };
      mockCache.get.mockResolvedValue(existingCart);

      const cart = await service.getCart('test-store', 'session-abc');
      expect(cart.items).toHaveLength(1);
    });
  });

  describe('addItem()', () => {
    it('should add a new item to an empty cart', async () => {
      mockCache.get.mockResolvedValue(null); // empty cart
      mockCache.set.mockResolvedValue(undefined);

      const cart = await service.addItem('test-store', 'session-abc', {
        productId: 'product-1',
        variantId: 'variant-1',
        quantity: 2,
      });

      expect(cart.items).toHaveLength(1);
      expect(cart.items[0].sku).toBe('SHIRT-RED-M');
      expect(cart.items[0].quantity).toBe(2);
      expect(cart.subtotalInCents).toBe(2999 * 2); // 5998
      expect(cart.totalInCents).toBe(5998);
    });

    it('should increment quantity when same variant added again', async () => {
      const existingCart = {
        ...mockCart,
        items: [{
          productId: 'product-1',
          variantId: 'variant-1',
          sku: 'SHIRT-RED-M',
          name: 'Classic Shirt',
          slug: 'classic-shirt',
          priceInCents: 2999,
          quantity: 1,
          attributes: [],
          addedAt: new Date().toISOString(),
        }],
      };
      mockCache.get.mockResolvedValue(existingCart);

      const cart = await service.addItem('test-store', 'session-abc', {
        productId: 'product-1',
        variantId: 'variant-1',
        quantity: 2,
      });

      expect(cart.items).toHaveLength(1);
      expect(cart.items[0].quantity).toBe(3); // 1 existing + 2 new
    });

    it('should throw BadRequestException when quantity exceeds stock', async () => {
      mockCache.get.mockResolvedValue(null);

      await expect(
        service.addItem('test-store', 'session-abc', {
          productId: 'product-1',
          variantId: 'variant-1',
          quantity: 50, // only 8 available (10 - 2 reserved)
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException for quantity < 1', async () => {
      mockCache.get.mockResolvedValue(null);

      await expect(
        service.addItem('test-store', 'session-abc', {
          productId: 'product-1',
          variantId: 'variant-1',
          quantity: 0,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException when product does not exist', async () => {
      mockProductModel.findOne.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(null),
        }),
      });
      mockCache.get.mockResolvedValue(null);

      await expect(
        service.addItem('test-store', 'session-abc', {
          productId: 'nonexistent',
          variantId: 'variant-1',
          quantity: 1,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('removeItem()', () => {
    it('should remove an item from the cart', async () => {
      const cartWithItem = {
        ...mockCart,
        items: [{
          variantId: 'variant-1',
          quantity: 2,
          priceInCents: 2999,
          productId: 'product-1',
          sku: 'SHIRT-RED-M',
          name: 'Classic Shirt',
          slug: 'classic-shirt',
          attributes: [],
          addedAt: new Date().toISOString(),
        }],
      };
      mockCache.get.mockResolvedValue(cartWithItem);

      const cart = await service.removeItem('test-store', 'session-abc', 'variant-1');
      expect(cart.items).toHaveLength(0);
      expect(cart.totalInCents).toBe(0);
    });

    it('should throw NotFoundException for non-existent item', async () => {
      mockCache.get.mockResolvedValue({ ...mockCart, items: [] });

      await expect(
        service.removeItem('test-store', 'session-abc', 'nonexistent-variant'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('clearCart()', () => {
    it('should clear all items and reset totals', async () => {
      const cartWithItems = {
        ...mockCart,
        items: [
          { variantId: 'v1', quantity: 2, priceInCents: 2999, productId: 'p1', sku: 'SKU1', name: 'Item 1', slug: 's1', attributes: [], addedAt: '' },
          { variantId: 'v2', quantity: 1, priceInCents: 4999, productId: 'p2', sku: 'SKU2', name: 'Item 2', slug: 's2', attributes: [], addedAt: '' },
        ],
      };
      mockCache.get.mockResolvedValue(cartWithItems);

      const cart = await service.clearCart('test-store', 'session-abc');
      expect(cart.items).toHaveLength(0);
      expect(cart.subtotalInCents).toBe(0);
      expect(cart.totalInCents).toBe(0);
      expect(cart.itemCount).toBe(0);
    });
  });

  describe('mergeGuestCart()', () => {
    it('should merge guest cart items into user cart', async () => {
      const guestCart = {
        ...mockCart,
        sessionId: 'guest-session',
        items: [{
          variantId: 'variant-2',
          quantity: 1,
          priceInCents: 1999,
          productId: 'product-2',
          sku: 'SKU-2',
          name: 'Other Product',
          slug: 'other-product',
          attributes: [],
          addedAt: new Date().toISOString(),
        }],
      };
      const userCart = {
        ...mockCart,
        sessionId: 'user-session',
        items: [{
          variantId: 'variant-1',
          quantity: 2,
          priceInCents: 2999,
          productId: 'product-1',
          sku: 'SHIRT-RED-M',
          name: 'Classic Shirt',
          slug: 'classic-shirt',
          attributes: [],
          addedAt: new Date().toISOString(),
        }],
      };

      mockCache.get
        .mockResolvedValueOnce(guestCart)  // first call → guest
        .mockResolvedValueOnce(userCart);  // second call → user

      const merged = await service.mergeGuestCart(
        'test-store',
        'guest-session',
        'user-session',
      );

      expect(merged.items).toHaveLength(2);
      expect(mockCache.del).toHaveBeenCalledWith('cart:test-store:guest-session');
    });
  });
});
