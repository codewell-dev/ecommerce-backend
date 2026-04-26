import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ProductStatus } from '../../../common/types';

// ─── Sub-DTOs ─────────────────────────────────────────────────────────────────

export class ProductImageDto {
  @ApiProperty({ example: 'https://cdn.store.com/products/shirt-red.jpg' })
  @IsUrl()
  url: string;

  @ApiPropertyOptional({ example: 'Red cotton shirt - front view' })
  @IsOptional()
  @IsString()
  altText?: string;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class ProductAttributeDto {
  @ApiProperty({ example: 'Color' })
  @IsNotEmpty()
  @IsString()
  name: string;

  @ApiProperty({ example: 'Crimson Red' })
  @IsNotEmpty()
  @IsString()
  value: string;
}

export class CreateVariantDto {
  @ApiProperty({ example: 'SHIRT-RED-M', description: 'Unique SKU within the tenant' })
  @IsNotEmpty()
  @IsString()
  sku: string;

  @ApiProperty({
    type: [ProductAttributeDto],
    example: [
      { name: 'Color', value: 'Red' },
      { name: 'Size', value: 'M' },
    ],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductAttributeDto)
  attributes: ProductAttributeDto[];

  @ApiProperty({ example: 2999, description: 'Price in cents (e.g. 2999 = $29.99)' })
  @IsInt()
  @Min(0)
  priceInCents: number;

  @ApiPropertyOptional({ example: 3999, description: 'Original price before discount (cents)' })
  @IsOptional()
  @IsInt()
  @Min(0)
  comparePriceInCents?: number;

  @ApiPropertyOptional({ example: 1200, description: 'Cost of goods (cents), for margin calculation' })
  @IsOptional()
  @IsInt()
  @Min(0)
  costInCents?: number;

  @ApiPropertyOptional({ example: 50, description: 'Initial stock quantity' })
  @IsOptional()
  @IsInt()
  @Min(0)
  stock?: number;

  @ApiPropertyOptional({ example: '0123456789012' })
  @IsOptional()
  @IsString()
  barcode?: string;

  @ApiPropertyOptional({ example: 250, description: 'Weight in grams' })
  @IsOptional()
  @IsInt()
  @Min(0)
  weight?: number;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ type: [ProductImageDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductImageDto)
  images?: ProductImageDto[];
}

export class ProductSeoDto {
  @ApiPropertyOptional({ example: 'Classic Red Cotton Shirt | MyStore' })
  @IsOptional()
  @IsString()
  metaTitle?: string;

  @ApiPropertyOptional({ example: 'Shop our classic red cotton shirt. Available in S-XXL.' })
  @IsOptional()
  @IsString()
  metaDescription?: string;

  @ApiPropertyOptional({ type: [String], example: ['shirt', 'red', 'cotton', 'fashion'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywords?: string[];
}

// ─── Main DTOs ────────────────────────────────────────────────────────────────

export class CreateProductDto {
  @ApiProperty({ example: 'Classic Cotton Shirt', minLength: 2 })
  @IsNotEmpty()
  @IsString()
  @MinLength(2)
  name: string;

  @ApiPropertyOptional({
    example: 'classic-cotton-shirt',
    description: 'URL slug. Auto-generated from name if not provided.',
  })
  @IsOptional()
  @IsString()
  slug?: string;

  @ApiPropertyOptional({
    example: '<p>Premium quality cotton shirt, perfect for any occasion.</p>',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: 'Premium quality cotton shirt.' })
  @IsOptional()
  @IsString()
  shortDescription?: string;

  @ApiPropertyOptional({ example: '65a1b2c3d4e5f6a7b8c9d0e1', description: 'Category ObjectId' })
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional({ type: [String], example: ['shirt', 'summer', 'cotton'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ enum: ProductStatus, default: ProductStatus.DRAFT })
  @IsOptional()
  @IsEnum(ProductStatus)
  status?: ProductStatus;

  @ApiProperty({
    type: [CreateVariantDto],
    description: 'At least one variant required. Simple products have one variant.',
    minItems: 1,
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateVariantDto)
  variants: CreateVariantDto[];

  @ApiPropertyOptional({ type: [ProductImageDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductImageDto)
  images?: ProductImageDto[];

  @ApiPropertyOptional({ type: ProductSeoDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ProductSeoDto)
  seo?: ProductSeoDto;

  @ApiPropertyOptional({ example: 'Acme Corp' })
  @IsOptional()
  @IsString()
  vendor?: string;

  @ApiPropertyOptional({ example: 'Levi\'s' })
  @IsOptional()
  @IsString()
  brand?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isDigital?: boolean;
}

export class UpdateProductDto extends PartialType(
  OmitType(CreateProductDto, ['variants'] as const),
) {}

export class ProductQueryDto {
  @ApiPropertyOptional({ description: 'Filter by status', enum: ProductStatus })
  @IsOptional()
  @IsEnum(ProductStatus)
  status?: ProductStatus;

  @ApiPropertyOptional({ description: 'Filter by category ObjectId' })
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional({ description: 'Full-text search' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Filter by tag' })
  @IsOptional()
  @IsString()
  tag?: string;

  @ApiPropertyOptional({ description: 'Min price in cents', example: 1000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  minPrice?: number;

  @ApiPropertyOptional({ description: 'Max price in cents', example: 10000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  maxPrice?: number;

  @ApiPropertyOptional({ description: 'Filter featured products', example: true })
  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  isFeatured?: boolean;

  @ApiPropertyOptional({ description: 'Page number', default: 1, example: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  page: number = 1;

  @ApiPropertyOptional({ description: 'Items per page', default: 20, example: 20 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  limit: number = 20;

  @ApiPropertyOptional({
    description: 'Sort field',
    example: 'createdAt',
    enum: ['createdAt', 'name', 'basePriceInCents', 'totalSold', 'averageRating'],
  })
  @IsOptional()
  @IsString()
  sortBy?: string;

  @ApiPropertyOptional({ description: 'Sort direction', enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsString()
  sortOrder?: 'asc' | 'desc';

  get skip(): number {
    return (this.page - 1) * this.limit;
  }
}

// ─── Response DTOs ────────────────────────────────────────────────────────────

export class VariantResponseDto {
  @ApiProperty({ example: '65a1b2c3d4e5f6a7b8c9d0e1' })
  _id: string;

  @ApiProperty({ example: 'SHIRT-RED-M' })
  sku: string;

  @ApiProperty({ type: [ProductAttributeDto] })
  attributes: ProductAttributeDto[];

  @ApiProperty({ example: 2999 })
  priceInCents: number;

  @ApiPropertyOptional({ example: 3999 })
  comparePriceInCents?: number;

  @ApiProperty({ example: 50 })
  stock: number;

  @ApiProperty({ example: 2 })
  reservedStock: number;

  @ApiProperty({ example: true })
  isActive: boolean;
}

export class ProductResponseDto {
  @ApiProperty({ example: '65a1b2c3d4e5f6a7b8c9d0e1' })
  _id: string;

  @ApiProperty({ example: 'Classic Cotton Shirt' })
  name: string;

  @ApiProperty({ example: 'classic-cotton-shirt' })
  slug: string;

  @ApiPropertyOptional()
  description?: string;

  @ApiPropertyOptional()
  shortDescription?: string;

  @ApiPropertyOptional({ example: '65a1b2c3d4e5f6a7b8c9d0e2' })
  categoryId?: string;

  @ApiProperty({ enum: ProductStatus, example: ProductStatus.ACTIVE })
  status: ProductStatus;

  @ApiProperty({ example: 2999 })
  basePriceInCents: number;

  @ApiPropertyOptional({ example: 3999 })
  compareBasePriceInCents?: number;

  @ApiProperty({ type: [VariantResponseDto] })
  variants: VariantResponseDto[];

  @ApiProperty({ type: [ProductImageDto] })
  images: ProductImageDto[];

  @ApiProperty({ example: false })
  isFeatured: boolean;

  @ApiProperty({ example: 0 })
  totalSold: number;

  @ApiProperty({ example: 4.7 })
  averageRating: number;

  @ApiProperty({ example: '2024-01-15T10:30:00.000Z' })
  createdAt: Date;

  @ApiProperty({ example: '2024-01-15T10:30:00.000Z' })
  updatedAt: Date;
}
