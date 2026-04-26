import {
  Injectable,
  NestMiddleware,
  UnauthorizedException,
} from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Tenant } from '../../modules/tenants/schemas/tenant.schema';
import { TenantStatus } from '../types';

@Injectable()
export class TenantMiddleware implements NestMiddleware {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @InjectModel(Tenant.name) private tenantModel: Model<Tenant>,
  ) {}

  async use(req: Request & { tenantId?: string }, _res: Response, next: NextFunction): Promise<void> {
    // 1. Try explicit header first
    let tenantId = req.headers['x-tenant-id'] as string | undefined;

    // 2. Fall back to JWT payload
    if (!tenantId) {
      const authHeader = req.headers.authorization;
      if (authHeader?.startsWith('Bearer ')) {
        try {
          const token = authHeader.slice(7);
          const payload = this.jwtService.verify(token, {
            secret: this.configService.get<string>('jwt.secret'),
          }) as { tenantId?: string };
          tenantId = payload.tenantId;
        } catch {
          // token invalid — let JWT guard handle it later
        }
      }
    }

    if (tenantId) {
      // Validate tenant exists and is active (with cache-friendly lean query)
      const tenant = await this.tenantModel
        .findOne({ slug: tenantId, status: TenantStatus.ACTIVE })
        .select('_id slug status')
        .lean()
        .exec();

      if (!tenant) {
        throw new UnauthorizedException(
          `Tenant '${tenantId}' not found or suspended`,
        );
      }

      req.tenantId = tenantId;
    }

    next();
  }
}
