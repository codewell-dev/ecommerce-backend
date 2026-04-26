import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiSecurity,
  ApiBody,
} from '@nestjs/swagger';
import { ProductsService } from './products.service';
import {
  CreateProductDto,
  UpdateProductDto,
  ProductQueryDto,
  ProductResponseDto,
  CreateVariantDto,
  VariantResponseDto,
} from './dto/product.dto';
import {
  CurrentTenant,
  Roles,
  Public,
  ApiPaginatedResponse,
} from '../../common/decorators';
import { JwtAuthGuard, RolesGuard, TenantGuard } from '../../common/guards';
import { UserRole, ProductStatus } from '../../common/types';

@ApiTags('Products')
@ApiSecurity('Tenant-ID')
@UseGuards(TenantGuard)
@Controller({ path: 'products', version: '1' })
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  // ─── Public Storefront Endpoints ─────────────────────────────────────────

  @Get()
  @Public()
  @ApiOperation({
    summary: 'List active products (storefront)',
    description:
      'Returns paginated active products for the tenant storefront. Supports full-text search, category filtering, and price range. No auth required.',
  })
  @ApiPaginatedResponse(ProductResponseDto, 'Paginated product list')
  findAll(
    @CurrentTenant() tenantId: string,
    @Query() query: ProductQueryDto,
  ) {
    return this.productsService.findAll(tenantId, query);
  }

  @Get('slug/:slug')
  @Public()
  @ApiOperation({
    summary: 'Get product by slug (storefront)',
    description: 'Returns a single active product by its URL slug. Increments view count.',
  })
  @ApiParam({ name: 'slug', example: 'classic-cotton-shirt' })
  @ApiResponse({ status: 200, type: ProductResponseDto })
  @ApiResponse({ status: 404, description: 'Product not found or inactive' })
  findBySlug(
    @CurrentTenant() tenantId: string,
    @Param('slug') slug: string,
  ) {
    return this.productsService.findBySlug(tenantId, slug);
  }

  @Get(':id')
  @Public()
  @ApiOperation({ summary: 'Get product by ID' })
  @ApiParam({ name: 'id', description: 'Product ObjectId' })
  @ApiResponse({ status: 200, type: ProductResponseDto })
  @ApiResponse({ status: 404, description: 'Product not found' })
  findOne(
    @CurrentTenant() tenantId: string,
    @Param('id') id: string,
  ) {
    return this.productsService.findById(tenantId, id);
  }

  // ─── Admin / Merchant Endpoints ───────────────────────────────────────────

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth('JWT-auth')
  @Roles(UserRole.TENANT_ADMIN, UserRole.STORE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a new product',
    description:
      'Creates a product with one or more variants. Each variant is a sellable SKU (e.g., Red/Small, Blue/Large). Simple products have a single variant.',
  })
  @ApiResponse({ status: 201, type: ProductResponseDto, description: 'Product created' })
  @ApiResponse({ status: 409, description: 'Slug or SKU already exists' })
  create(
    @CurrentTenant() tenantId: string,
    @Body() dto: CreateProductDto,
  ) {
    return this.productsService.create(tenantId, dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth('JWT-auth')
  @Roles(UserRole.TENANT_ADMIN, UserRole.STORE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update product details' })
  @ApiParam({ name: 'id', description: 'Product ObjectId' })
  @ApiResponse({ status: 200, type: ProductResponseDto })
  update(
    @CurrentTenant() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.productsService.update(tenantId, id, dto);
  }

  @Patch('bulk/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth('JWT-auth')
  @Roles(UserRole.TENANT_ADMIN, UserRole.STORE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary: 'Bulk update product status',
    description: 'Update status of multiple products in one request.',
  })
  @ApiBody({
    schema: {
      properties: {
        ids: { type: 'array', items: { type: 'string' }, example: ['id1', 'id2'] },
        status: { enum: Object.values(ProductStatus), example: ProductStatus.ACTIVE },
      },
    },
  })
  @ApiResponse({ status: 200, schema: { properties: { modifiedCount: { type: 'number' } } } })
  bulkUpdateStatus(
    @CurrentTenant() tenantId: string,
    @Body('ids') ids: string[],
    @Body('status') status: ProductStatus,
  ) {
    return this.productsService.bulkUpdateStatus(tenantId, ids, status);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth('JWT-auth')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Archive product (soft delete)',
    description: 'Sets product status to ARCHIVED. Products are never hard-deleted.',
  })
  @ApiParam({ name: 'id', description: 'Product ObjectId' })
  @ApiResponse({ status: 204, description: 'Product archived' })
  remove(@CurrentTenant() tenantId: string, @Param('id') id: string) {
    return this.productsService.remove(tenantId, id);
  }

  // ─── Variant Endpoints ────────────────────────────────────────────────────

  @Post(':id/variants')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth('JWT-auth')
  @Roles(UserRole.TENANT_ADMIN, UserRole.STORE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Add a variant to a product',
    description: 'Adds a new SKU variant (e.g., new color or size) to an existing product.',
  })
  @ApiParam({ name: 'id', description: 'Product ObjectId' })
  @ApiResponse({ status: 201, type: ProductResponseDto })
  addVariant(
    @CurrentTenant() tenantId: string,
    @Param('id') productId: string,
    @Body() dto: CreateVariantDto,
  ) {
    return this.productsService.addVariant(tenantId, productId, dto);
  }

  @Patch(':id/variants/:variantId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth('JWT-auth')
  @Roles(UserRole.TENANT_ADMIN, UserRole.STORE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update a specific variant' })
  @ApiParam({ name: 'id', description: 'Product ObjectId' })
  @ApiParam({ name: 'variantId', description: 'Variant ObjectId' })
  @ApiResponse({ status: 200, type: ProductResponseDto })
  updateVariant(
    @CurrentTenant() tenantId: string,
    @Param('id') productId: string,
    @Param('variantId') variantId: string,
    @Body() dto: Partial<CreateVariantDto>,
  ) {
    return this.productsService.updateVariant(tenantId, productId, variantId, dto);
  }

  @Delete(':id/variants/:variantId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth('JWT-auth')
  @Roles(UserRole.TENANT_ADMIN, UserRole.STORE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Remove a variant',
    description: 'Removes a variant. A product must retain at least one variant.',
  })
  @ApiParam({ name: 'id', description: 'Product ObjectId' })
  @ApiParam({ name: 'variantId', description: 'Variant ObjectId' })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 400, description: 'Cannot remove last variant' })
  removeVariant(
    @CurrentTenant() tenantId: string,
    @Param('id') productId: string,
    @Param('variantId') variantId: string,
  ) {
    return this.productsService.removeVariant(tenantId, productId, variantId);
  }
}
