import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { DbService } from '../db.service';
import { AppError } from '../i18n/app-error';
import { ALL_PERMISSIONS, type Permission } from '../permissions';
import { REQUEST_CONTEXT_KEY, REQUEST_USER_KEY, type AuthUser, type RequestContext } from '../request-context';
import { accessIn, tenantFor, twoFactorMissing } from './access';
import { cookieSecure, CSRF_HEADER, csrfMatches, isStateChanging, originAllowed, readSessionCookie } from './session';

export const REQUIRED_PERMISSION = 'requiredPermission';
export const IS_PUBLIC = 'isPublic';
export const REQUIRE_COMPANY = 'requireCompany';
/** The route needs this permission in the company named by X-Company-Id (or, for tenant administrators, in the tenant). */
export const RequirePermission = (permission: Permission) => SetMetadata(REQUIRED_PERMISSION, permission);
/** The route needs a company context (X-Company-Id) but no single permission; the handler checks what the person may see. */
export const RequireCompany = () => SetMetadata(REQUIRE_COMPANY, true);
/** No session needed: health check, sign-in, password reset. Everything else requires a session by default. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The only guard. A route is public only when it says so. A session comes from `Authorization: Bearer` (apps) or the
 * httpOnly cookie (admin panel); a cookie session must also pass the CSRF check on writes. A route with
 * `@RequirePermission` additionally needs X-Company-Id naming a company where the person has a role (404 otherwise,
 * so another company's existence is not revealed), and gets a `RequestContext` for row-level security.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly db: DbService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, targets)) return true;
    const req = context.switchToHttp().getRequest();

    const user = await this.authenticate(req);
    req[REQUEST_USER_KEY] = user;

    const required = this.reflector.getAllAndOverride<Permission | undefined>(REQUIRED_PERMISSION, targets);
    const needsCompany = this.reflector.getAllAndOverride<boolean | undefined>(REQUIRE_COMPANY, targets) === true;
    if (!required && !needsCompany) return true;

    const companyHeader = req.headers['x-company-id'];
    let ctx: RequestContext;
    let access = null;
    if (companyHeader !== undefined) {
      const companyId = String(companyHeader);
      if (!UUID.test(companyId)) throw new AppError('NOT_FOUND', 404);
      access = await accessIn(this.db, user, companyId);
      if (!access) throw new AppError('NOT_FOUND', 404);
      ctx = { userId: user.id, tenantId: access.tenantId, companyId, permissions: new Set(access.permissions), platformAdmin: user.platform_admin, tenantWide: access.source !== 'membership', roleId: access.roleId, contractorCompanyId: access.contractorCompanyId };
    } else {
      const requested = req.headers['x-tenant-id'] === undefined ? null : String(req.headers['x-tenant-id']);
      if (requested !== null && !UUID.test(requested)) throw new AppError('NOT_FOUND', 404);
      const tenantId = await tenantFor(this.db, user, requested);
      if (!tenantId) throw new AppError('COMPANY_REQUIRED', 400);
      ctx = { userId: user.id, tenantId, companyId: null, permissions: new Set(ALL_PERMISSIONS), platformAdmin: user.platform_admin, tenantWide: true, roleId: null, contractorCompanyId: null };
    }
    if (twoFactorMissing(user, access)) throw new AppError('TWO_FACTOR_SETUP_REQUIRED', 403);
    if (required && !ctx.permissions.has(required)) throw new AppError('FORBIDDEN', 403);
    req[REQUEST_CONTEXT_KEY] = ctx;
    return true;
  }

  private async authenticate(req: any): Promise<AuthUser> {
    const secure = cookieSecure();
    const header = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
    const cookie = bearer ? null : readSessionCookie(req.headers.cookie, secure);
    const token = bearer ?? cookie;
    if (!token) throw new AppError('UNAUTHORIZED', 401);

    let claims: { sub?: unknown; csrf?: unknown; iat?: unknown };
    try {
      claims = await this.jwt.verifyAsync(token, { algorithms: ['HS256'] });
    } catch {
      throw new AppError('UNAUTHORIZED', 401);
    }
    if (typeof claims.sub !== 'string' || !UUID.test(claims.sub)) throw new AppError('UNAUTHORIZED', 401);

    // A cookie is sent by the browser on its own, so a write needs proof that our panel made it.
    if (cookie && isStateChanging(req.method)) {
      const origin = req.headers.origin;
      if (origin !== undefined && !originAllowed(origin)) throw new AppError('FORBIDDEN', 403);
      if (!csrfMatches(req.headers[CSRF_HEADER], claims.csrf)) throw new AppError('FORBIDDEN', 403);
    }

    const { rows } = await this.db.query(
      "SELECT id, email, display_name, platform_admin, totp_enabled_at, (status = 'active') AS active, password_changed_at FROM users WHERE id = $1",
      [claims.sub],
    );
    const u = rows[0];
    if (!u || !u.active) throw new AppError('UNAUTHORIZED', 401);
    // A password change ends every older session (the token is compared by whole seconds).
    const iat = typeof claims.iat === 'number' ? claims.iat : null;
    if (u.password_changed_at && (iat === null || Math.floor(u.password_changed_at.getTime() / 1000) > iat)) throw new AppError('UNAUTHORIZED', 401);
    return {
      id: u.id,
      email: u.email,
      display_name: u.display_name,
      platform_admin: u.platform_admin,
      totp_enabled_at: u.totp_enabled_at,
      csrf: typeof claims.csrf === 'string' ? claims.csrf : null,
      iat,
    };
  }
}
