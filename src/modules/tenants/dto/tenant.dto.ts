import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { TenantPlan, TenantStatus } from '../../../common/types';

export class CreateTenantDto {
  @ApiProperty({
    description: 'Display name of the store/tenant',
    example: 'Awesome Store',
    minLength: 2,
    maxLength: 100,
  })
  @IsNotEmpty()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @ApiProperty({
    description: 'Unique URL-safe slug (used as tenantId in API headers)',
    example: 'awesome-store',
    pattern: '^[a-z0-9-]+$',
  })
  @IsNotEmpty()
  @IsString()
  @Matches(/^[a-z0-9-]+$/, {
    message: 'Slug must contain only lowercase letters, numbers, and hyphens',
  })
  @MinLength(3)
  @MaxLength(50)
  slug: string;

  @ApiProperty({
    description: 'Primary contact email',
    example: 'owner@awesome-store.com',
  })
  @IsEmail()
  email: string;

  @ApiPropertyOptional({
    description: 'Subscription plan',
    enum: TenantPlan,
    default: TenantPlan.FREE,
  })
  @IsOptional()
  @IsEnum(TenantPlan)
  plan?: TenantPlan;
}

export class UpdateTenantDto extends PartialType(CreateTenantDto) {
  @ApiPropertyOptional({
    description: 'Tenant operational status',
    enum: TenantStatus,
  })
  @IsOptional()
  @IsEnum(TenantStatus)
  status?: TenantStatus;
}

export class TenantResponseDto {
  @ApiProperty({ example: '65a1b2c3d4e5f6a7b8c9d0e1' })
  _id: string;

  @ApiProperty({ example: 'Awesome Store' })
  name: string;

  @ApiProperty({ example: 'awesome-store' })
  slug: string;

  @ApiProperty({ example: 'owner@awesome-store.com' })
  email: string;

  @ApiProperty({ enum: TenantStatus, example: TenantStatus.ACTIVE })
  status: TenantStatus;

  @ApiProperty({ enum: TenantPlan, example: TenantPlan.STARTER })
  plan: TenantPlan;

  @ApiProperty({ example: '2024-01-15T10:30:00.000Z' })
  createdAt: Date;

  @ApiProperty({ example: '2024-01-15T10:30:00.000Z' })
  updatedAt: Date;
}
