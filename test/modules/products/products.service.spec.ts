import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { ConflictException, NotFoundException, BadRequestException } from '@nestjs/common';
import { ProductsService } from '../../../src/modules/products/products.service';
import { Product } from '../../../src/modules/products/schemas/product.schema';
import { ProductStatus } from '../../../src/common/types';

const mockVariant = {
  _id: { toString: () => 'variant-id-1' },
  sku: 'SKU-001',
  priceInCents: 2999,
  comparePriceInCents: 3999,
  stock: 100,
  reservedStock: 5,
  isActive: true,
  attributes: [{ name: 'Color', value: 'Red' }],
};

const mockProduct = {
  _id: 'product-id-1',
  tenantId: 'test-store',
  name: 'Test Product',
  slug: 'test-product',
  status: ProductStatus.ACTIVE,
  variants: [mockVariant],
  images: [],
  basePriceInCents: 2999,
  save: jest.fn().mockResolvedValue(undefined),
};

function makeMockProductModel(overrides: Partial<typeof mockProduct> = {}) {
  const product = { ...mockProduct, ...overrides };
  const MockModel = jest.fn().mockImplementation(() => ({
    ...product,
    save: jest.fn().mockResolvedValue(product),
  }));

  MockModel.findOne = jest.fn().mockReturnValue({
    populate: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
  });
  MockModel.find = jest.fn().mockReturnValue({
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    populate: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([product]) }),
  });
  MockModel.countDocuments = jest.fn().mockResolvedValue(1);
  MockModel.findOneAndUpdate = jest.fn().mockReturnValue({
    lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(product) }),
  });

  return MockModel;
}

describe('ProductsService', () => {
  let service: ProductsService;
  let MockProductModel: any;

  beforeEach(async () => {
    MockProductModel = makeMockProductModel();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: getModelToken(Product.name), useValue: MockProductModel },
      ],
    }).compile();

    service = module.get<ProductsService>(ProductsService);
    jest.clearAllMocks();
  });

  describe('create()', () => {
    it('should create a product successfully', async () => {
      MockProductModel.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue(null), // slug not taken
      });

      const savedProduct = { ...mockProduct };
      MockProductModel.mockImplementation(() => ({
        ...savedProduct,
        save: jest.fn().mockResolvedValue(savedProduct),
      }));

      const result = await service.create('test-store', {
        name: 'Test Product',
        variants: [{
          sku: 'SKU-001',
          priceInCents: 2999,
          attributes: [],
        }],
      });

      expect(result.name).toBe('Test Product');
    });

    it('should throw ConflictException if slug already exists', async () => {
      MockProductModel.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue(mockProduct), // slug taken
      });

      await expect(
        service.create('test-store', {
          name: 'Test Product',
          slug: 'test-product',
          variants: [{ sku: 'SKU-001', priceInCents: 2999, attributes: [] }],
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw BadRequestException for duplicate SKUs in variants', async () => {
      MockProductModel.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue(null), // slug ok
      });

      await expect(
        service.create('test-store', {
          name: 'Test Product',
          variants: [
            { sku: 'DUPE-SKU', priceInCents: 2999, attributes: [] },
            { sku: 'DUPE-SKU', priceInCents: 3999, attributes: [] }, // same SKU!
          ],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should auto-generate slug from name when not provided', async () => {
      MockProductModel.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue(null),
      });

      let capturedSlug = '';
      MockProductModel.mockImplementation((data: any) => {
        capturedSlug = data.slug;
        return { ...data, save: jest.fn().mockResolvedValue(data) };
      });

      await service.create('test-store', {
        name: 'My Awesome Product 2024!',
        variants: [{ sku: 'SKU-X', priceInCents: 999, attributes: [] }],
      });

      expect(capturedSlug).toBe('my-awesome-product-2024');
    });
  });

  describe('findById()', () => {
    it('should return a product by ID', async () => {
      MockProductModel.findOne.mockReturnValue({
        populate: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(mockProduct) }),
      });

      const result = await service.findById('test-store', 'product-id-1');
      expect(result.name).toBe('Test Product');
    });

    it('should throw NotFoundException when product does not exist', async () => {
      MockProductModel.findOne.mockReturnValue({
        populate: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      });

      await expect(
        service.findById('test-store', 'nonexistent-id'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should not return products from other tenants', async () => {
      MockProductModel.findOne.mockReturnValue({
        populate: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      });

      await expect(
        service.findById('other-tenant', 'product-id-1'), // wrong tenant
      ).rejects.toThrow(NotFoundException);

      // Verify tenantId was used in query
      expect(MockProductModel.findOne).toHaveBeenCalledWith({
        _id: 'product-id-1',
        tenantId: 'other-tenant', // must scope to tenant
      });
    });
  });

  describe('bulkUpdateStatus()', () => {
    it('should update multiple products status', async () => {
      MockProductModel.updateMany = jest.fn().mockResolvedValue({ modifiedCount: 3 });

      const result = await service.bulkUpdateStatus(
        'test-store',
        ['id1', 'id2', 'id3'],
        ProductStatus.ACTIVE,
      );

      expect(result.modifiedCount).toBe(3);
      expect(MockProductModel.updateMany).toHaveBeenCalledWith(
        { _id: { $in: ['id1', 'id2', 'id3'] }, tenantId: 'test-store' },
        { $set: { status: ProductStatus.ACTIVE } },
      );
    });
  });

  describe('remove()', () => {
    it('should archive a product (soft delete)', async () => {
      MockProductModel.findOneAndUpdate.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockProduct),
      });

      await expect(service.remove('test-store', 'product-id-1')).resolves.not.toThrow();
      expect(MockProductModel.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: 'product-id-1', tenantId: 'test-store' },
        { $set: { status: ProductStatus.ARCHIVED } },
      );
    });

    it('should throw NotFoundException for non-existent product', async () => {
      MockProductModel.findOneAndUpdate.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      await expect(
        service.remove('test-store', 'nonexistent'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
