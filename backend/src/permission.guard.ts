import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Permission, PERMISSIONS } from './permissions';
import { REQUEST_CONTEXT_KEY, RequestContext } from './request-context';

export const REQUIRED_PERMISSION = 'requiredPermission';
export const RequirePermission = (permission: Permission) => SetMetadata(REQUIRED_PERMISSION, permission);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * STUB until SF-003 (auth, users, roles). Reads the caller from headers and grants every permission, so it must
 * never run in production: it only works when AUTH_STUB=true, and the process refuses to start with it in production
 * (see config.ts). SF-003 replaces this class with the real guard; controllers keep `@RequirePermission`.
 *
 * Headers: X-Tenant-Id (required), X-Company-Id (optional), X-Platform-Admin: true (optional).
 */
@Injectable()
export class AuthStubGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Permission | undefined>(REQUIRED_PERMISSION, [context.getHandler(), context.getClass()]);
    if (!required) return true; // public route, e.g. /health
    if (process.env.AUTH_STUB !== 'true') throw new UnauthorizedException();
    const req = context.switchToHttp().getRequest();
    const tenantId = String(req.headers['x-tenant-id'] ?? '');
    if (!UUID.test(tenantId)) throw new UnauthorizedException();
    const companyHeader = req.headers['x-company-id'];
    const companyId = companyHeader === undefined ? null : String(companyHeader);
    if (companyId !== null && !UUID.test(companyId)) throw new ForbiddenException();
    const ctx: RequestContext = {
      userId: null,
      tenantId,
      companyId,
      permissions: new Set(PERMISSIONS.map((p) => p.key)),
      platformAdmin: req.headers['x-platform-admin'] === 'true',
    };
    req[REQUEST_CONTEXT_KEY] = ctx;
    return ctx.permissions.has(required);
  }
}
