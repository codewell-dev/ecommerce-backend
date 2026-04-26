import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { applyDecorators, Type } from '@nestjs/common';
import { ApiExtraModels, ApiOkResponse, getSchemaPath } from '@nestjs/swagger';
import { JwtPayload, UserRole } from '../types';

// ─── Current User ─────────────────────────────────────────────────────────────
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): JwtPayload => {
    const request = ctx.switchToHttp().getRequest();
    return request.user as JwtPayload;
  },
);

// ─── Current Tenant ───────────────────────────────────────────────────────────
export const CurrentTenant = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest();
    return (request.tenantId as string) ?? (request.user?.tenantId as string);
  },
);

// ─── Roles ────────────────────────────────────────────────────────────────────
export const ROLES_KEY = 'roles';
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

// ─── Public endpoint (skip JWT guard) ────────────────────────────────────────
export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

// ─── Skip global transform interceptor ───────────────────────────────────────
export const SKIP_TRANSFORM_KEY = 'skipTransform';
export const SkipTransform = () => SetMetadata(SKIP_TRANSFORM_KEY, true);

// ─── Api Paginated Response (Swagger) ────────────────────────────────────────
export const ApiPaginatedResponse = <TModel extends Type<unknown>>(
  model: TModel,
  description = 'Paginated list',
) =>
  applyDecorators(
    ApiExtraModels(model),
    ApiOkResponse({
      description,
      schema: {
        allOf: [
          {
            properties: {
              success: { type: 'boolean', example: true },
              data: {
                type: 'object',
                properties: {
                  data: {
                    type: 'array',
                    items: { $ref: getSchemaPath(model) },
                  },
                  meta: {
                    type: 'object',
                    properties: {
                      total:      { type: 'number', example: 100 },
                      page:       { type: 'number', example: 1 },
                      limit:      { type: 'number', example: 20 },
                      totalPages: { type: 'number', example: 5 },
                      hasNextPage: { type: 'boolean', example: true },
                      hasPrevPage: { type: 'boolean', example: false },
                    },
                  },
                },
              },
              timestamp: { type: 'string', example: '2024-01-15T10:30:00.000Z' },
            },
          },
        ],
      },
    }),
  );

// ─── Api Tenant Header (Swagger) ─────────────────────────────────────────────
export const ApiTenantHeader = () =>
  applyDecorators(
    // Decorator placeholder - the actual header is documented globally in Swagger setup
    SetMetadata('requiresTenant', true),
  );
