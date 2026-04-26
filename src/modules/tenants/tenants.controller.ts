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
} from '@nestjs/swagger';
import { TenantsService } from './tenants.service';
import {
  CreateTenantDto,
  UpdateTenantDto,
  TenantResponseDto,
} from './dto/tenant.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { Roles } from '../../common/decorators';
import { JwtAuthGuard, RolesGuard } from '../../common/guards';
import { UserRole } from '../../common/types';
import { ApiPaginatedResponse } from '../../common/decorators';

@ApiTags('Tenants')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'tenants', version: '1' })
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Post()
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a new tenant (store)',
    description:
      'Creates a new store/tenant on the platform. Only super admins can create tenants. A 14-day trial is automatically applied.',
  })
  @ApiResponse({
    status: 201,
    description: 'Tenant created successfully',
    type: TenantResponseDto,
  })
  @ApiResponse({ status: 409, description: 'Slug already taken' })
  @ApiResponse({ status: 403, description: 'Forbidden — super admin only' })
  async create(@Body() dto: CreateTenantDto) {
    return this.tenantsService.create(dto);
  }

  @Get()
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary: 'List all tenants',
    description: 'Returns paginated list of all platform tenants. Super admin only.',
  })
  @ApiPaginatedResponse(TenantResponseDto, 'Paginated list of tenants')
  async findAll(@Query() pagination: PaginationDto) {
    return this.tenantsService.findAll(pagination);
  }

  @Get(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Get tenant by ID' })
  @ApiParam({ name: 'id', description: 'Tenant MongoDB ObjectId' })
  @ApiResponse({ status: 200, type: TenantResponseDto })
  @ApiResponse({ status: 404, description: 'Tenant not found' })
  async findOne(@Param('id') id: string) {
    return this.tenantsService.findById(id);
  }

  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update tenant' })
  @ApiParam({ name: 'id', description: 'Tenant MongoDB ObjectId' })
  @ApiResponse({ status: 200, type: TenantResponseDto })
  async update(@Param('id') id: string, @Body() dto: UpdateTenantDto) {
    return this.tenantsService.update(id, dto);
  }

  @Patch(':id/suspend')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Suspend a tenant' })
  @ApiParam({ name: 'id', description: 'Tenant MongoDB ObjectId' })
  @ApiResponse({ status: 200, description: 'Tenant suspended', type: TenantResponseDto })
  async suspend(
    @Param('id') id: string,
    @Body('reason') reason: string,
  ) {
    return this.tenantsService.suspend(id, reason);
  }

  @Patch(':id/activate')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Activate / reinstate a tenant' })
  @ApiParam({ name: 'id', description: 'Tenant MongoDB ObjectId' })
  @ApiResponse({ status: 200, type: TenantResponseDto })
  async activate(@Param('id') id: string) {
    return this.tenantsService.activate(id);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a tenant permanently' })
  @ApiParam({ name: 'id', description: 'Tenant MongoDB ObjectId' })
  @ApiResponse({ status: 204, description: 'Tenant deleted' })
  async remove(@Param('id') id: string) {
    return this.tenantsService.remove(id);
  }
}
