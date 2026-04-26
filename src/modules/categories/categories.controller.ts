import {
  Controller, Get, Post, Patch, Delete,
  Body, Param, HttpCode, HttpStatus, UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiParam, ApiSecurity } from '@nestjs/swagger';
import { CategoriesService, CreateCategoryDto } from './categories.service';
import { CurrentTenant, Roles, Public } from '../../common/decorators';
import { JwtAuthGuard, RolesGuard, TenantGuard } from '../../common/guards';
import { UserRole } from '../../common/types';

@ApiTags('Categories')
@ApiSecurity('Tenant-ID')
@UseGuards(TenantGuard)
@Controller({ path: 'categories', version: '1' })
export class CategoriesController {
  constructor(private readonly svc: CategoriesService) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'List all categories (flat)' })
  @ApiResponse({ status: 200, description: 'Flat list of active categories' })
  findAll(@CurrentTenant() tenantId: string) {
    return this.svc.findAll(tenantId);
  }

  @Get('tree')
  @Public()
  @ApiOperation({
    summary: 'Get category tree',
    description: 'Returns the full nested category hierarchy for building navigation menus.',
  })
  @ApiResponse({ status: 200, description: 'Nested category tree' })
  getTree(@CurrentTenant() tenantId: string) {
    return this.svc.getTree(tenantId);
  }

  @Get(':id')
  @Public()
  @ApiOperation({ summary: 'Get category by ID' })
  @ApiParam({ name: 'id', description: 'Category ObjectId' })
  @ApiResponse({ status: 200 })
  @ApiResponse({ status: 404, description: 'Category not found' })
  findOne(@CurrentTenant() tenantId: string, @Param('id') id: string) {
    return this.svc.findById(tenantId, id);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth('JWT-auth')
  @Roles(UserRole.TENANT_ADMIN, UserRole.STORE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a category' })
  @ApiResponse({ status: 201, description: 'Category created' })
  create(@CurrentTenant() tenantId: string, @Body() dto: CreateCategoryDto) {
    return this.svc.create(tenantId, dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth('JWT-auth')
  @Roles(UserRole.TENANT_ADMIN, UserRole.STORE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update a category' })
  @ApiParam({ name: 'id', description: 'Category ObjectId' })
  update(
    @CurrentTenant() tenantId: string,
    @Param('id') id: string,
    @Body() dto: Partial<CreateCategoryDto>,
  ) {
    return this.svc.update(tenantId, id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth('JWT-auth')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete category (must have no children)' })
  @ApiParam({ name: 'id', description: 'Category ObjectId' })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 409, description: 'Category has sub-categories' })
  remove(@CurrentTenant() tenantId: string, @Param('id') id: string) {
    return this.svc.remove(tenantId, id);
  }
}
