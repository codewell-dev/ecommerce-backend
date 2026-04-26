import {
  Controller, Get, Post, Patch, Delete,
  Body, Param, Query, HttpCode, HttpStatus, UseGuards,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiParam, ApiSecurity,
} from '@nestjs/swagger';
import { ShippingService, CreateShippingMethodDto, GetRatesDto } from './shipping.service';
import { CurrentTenant, Roles, Public } from '../../common/decorators';
import { JwtAuthGuard, RolesGuard, TenantGuard } from '../../common/guards';
import { UserRole } from '../../common/types';

@ApiTags('Shipping')
@ApiSecurity('Tenant-ID')
@UseGuards(TenantGuard)
@Controller({ path: 'shipping', version: '1' })
export class ShippingController {
  constructor(private readonly shippingService: ShippingService) {}

  @Get('methods')
  @Public()
  @ApiOperation({ summary: 'Get all active shipping methods (storefront)' })
  @ApiResponse({ status: 200, description: 'Available shipping methods' })
  findAll(@CurrentTenant() tenantId: string) {
    return this.shippingService.findAll(tenantId);
  }

  @Post('rates')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get available shipping rates for an address',
    description: 'Returns filtered shipping options based on destination country, order value, and weight.',
  })
  @ApiResponse({
    status: 200,
    description: 'Available rates with effective price (free shipping applied if eligible)',
  })
  getRates(@CurrentTenant() tenantId: string, @Body() dto: GetRatesDto) {
    return this.shippingService.getAvailableRates(tenantId, dto);
  }

  @Post('methods')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth('JWT-auth')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a shipping method (admin)' })
  create(@CurrentTenant() tenantId: string, @Body() dto: CreateShippingMethodDto) {
    return this.shippingService.create(tenantId, dto);
  }

  @Patch('methods/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth('JWT-auth')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update a shipping method (admin)' })
  @ApiParam({ name: 'id' })
  update(
    @CurrentTenant() tenantId: string,
    @Param('id') id: string,
    @Body() dto: Partial<CreateShippingMethodDto>,
  ) {
    return this.shippingService.update(tenantId, id, dto);
  }

  @Delete('methods/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth('JWT-auth')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a shipping method (admin)' })
  @ApiParam({ name: 'id' })
  remove(@CurrentTenant() tenantId: string, @Param('id') id: string) {
    return this.shippingService.remove(tenantId, id);
  }
}
