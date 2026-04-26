import {
  Controller, Get, Post, Body, Param, Query,
  HttpCode, HttpStatus, UseGuards,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiResponse, ApiBearerAuth,
  ApiParam, ApiSecurity, ApiQuery,
} from '@nestjs/swagger';
import { InventoryService, AdjustStockDto, BulkAdjustStockDto } from './inventory.service';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { CurrentUser, CurrentTenant, Roles } from '../../common/decorators';
import { JwtAuthGuard, RolesGuard, TenantGuard } from '../../common/guards';
import { JwtPayload, InventoryChangeReason, UserRole } from '../../common/types';

@ApiTags('Inventory')
@ApiSecurity('Tenant-ID')
@ApiBearerAuth('JWT-auth')
@UseGuards(TenantGuard, JwtAuthGuard, RolesGuard)
@Roles(UserRole.TENANT_ADMIN, UserRole.STORE_MANAGER, UserRole.SUPER_ADMIN)
@Controller({ path: 'inventory', version: '1' })
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  @ApiOperation({
    summary: 'Get stock levels for all variants',
    description: 'Returns stock, reserved stock and available stock per variant with low-stock indicators.',
  })
  @ApiQuery({ name: 'lowStockOnly', type: Boolean, required: false, description: 'Filter to only low-stock items' })
  getStockLevels(
    @CurrentTenant() tenantId: string,
    @Query() pagination: PaginationDto,
    @Query('lowStockOnly') lowStockOnly?: boolean,
  ) {
    return this.inventoryService.getStockLevels(tenantId, pagination, lowStockOnly);
  }

  @Post('adjust')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Adjust stock for a single variant',
    description: 'Manually adjust stock level. Use positive delta to add stock, negative to remove. Every change is logged in the audit trail.',
  })
  @ApiResponse({
    status: 200,
    description: 'Stock adjusted',
    schema: {
      example: { sku: 'SHIRT-RED-M', stockBefore: 50, stockAfter: 55 },
    },
  })
  @ApiResponse({ status: 400, description: 'Would reduce stock below 0' })
  adjustStock(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: AdjustStockDto,
  ) {
    return this.inventoryService.adjustStock(tenantId, dto, user.sub);
  }

  @Post('adjust/bulk')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Bulk stock adjustment',
    description: 'Adjust stock for multiple variants in one request. Individual errors are returned without stopping the batch.',
  })
  @ApiResponse({
    status: 200,
    schema: {
      example: {
        results: [{ sku: 'SHIRT-RED-M', stockBefore: 50, stockAfter: 55 }],
        errors: [],
      },
    },
  })
  bulkAdjust(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: BulkAdjustStockDto,
  ) {
    return this.inventoryService.bulkAdjust(tenantId, dto, user.sub);
  }

  @Get('products/:productId/log')
  @ApiOperation({
    summary: 'Get inventory audit log for a product',
    description: 'Returns full history of stock changes with reasons, deltas, and who made the change.',
  })
  @ApiParam({ name: 'productId', description: 'Product ObjectId' })
  @ApiQuery({ name: 'variantId', required: false })
  getAuditLog(
    @CurrentTenant() tenantId: string,
    @Param('productId') productId: string,
    @Query('variantId') variantId: string | undefined,
    @Query() pagination: PaginationDto,
  ) {
    return this.inventoryService.getAuditLog(tenantId, productId, variantId, pagination);
  }
}
