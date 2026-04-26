import {
  Injectable,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
  CanActivate,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY, ROLES_KEY } from '../decorators';
import { UserRole, JwtPayload } from '../types';

// ─── JWT Guard ────────────────────────────────────────────────────────────────
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    return super.canActivate(context);
  }

  handleRequest<T = JwtPayload>(err: Error | null, user: T | false): T {
    if (err || !user) {
      throw err ?? new UnauthorizedException('Invalid or missing JWT token');
    }
    return user;
  }
}

// ─── Roles Guard ─────────────────────────────────────────────────────────────
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) return true;

    const request = context.switchToHttp().getRequest();
    const user = request.user as JwtPayload | undefined;

    if (!user) throw new UnauthorizedException();

    const hasRole = requiredRoles.some((role) => {
      if (role === UserRole.SUPER_ADMIN) return user.role === UserRole.SUPER_ADMIN;
      if (user.role === UserRole.SUPER_ADMIN) return true; // super admin bypasses all
      return user.role === role;
    });

    if (!hasRole) {
      throw new ForbiddenException(
        `Access denied. Required role(s): ${requiredRoles.join(', ')}`,
      );
    }

    return true;
  }
}

// ─── Tenant Guard — ensures tenantId is present on protected routes ───────────
@Injectable()
export class TenantGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const tenantId =
      request.tenantId ??
      (request.user as JwtPayload | undefined)?.tenantId;

    if (!tenantId) {
      throw new UnauthorizedException(
        'Missing tenant context. Provide X-Tenant-ID header.',
      );
    }

    request.tenantId = tenantId;
    return true;
  }
}
