import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/**
 * Who is calling and for which company. `AuthGuard` fills it from the session and the membership (SF-003) on every
 * route that declares `@RequirePermission`.
 */
export type RequestContext = {
  userId: string;
  tenantId: string;
  /** The company the request acts for (X-Company-Id). Null on tenant-level routes (tenant administrators only). */
  companyId: string | null;
  permissions: ReadonlySet<string>;
  platformAdmin: boolean;
  /** Tenant or platform administrator: may see every company of the tenant. Everyone else sees only their acting company. */
  tenantWide: boolean;
  /** The system or custom role held in the acting company; null for tenant and platform administrators. */
  roleId: string | null;
  /** The contractor company the person belongs to (a `contractor_admin`), or null. */
  contractorCompanyId: string | null;
};

/** The signed-in person, on every route that is not public. */
export type AuthUser = {
  id: string;
  email: string;
  display_name: string;
  platform_admin: boolean;
  totp_enabled_at: Date | null;
  /** CSRF claim of a browser session; null for apps. */
  csrf: string | null;
  iat: number | null;
};

export const REQUEST_CONTEXT_KEY = 'saferContext';
export const REQUEST_USER_KEY = 'saferUser';

export const Ctx = createParamDecorator((_data: unknown, host: ExecutionContext): RequestContext => {
  return host.switchToHttp().getRequest()[REQUEST_CONTEXT_KEY];
});

export const CurrentUser = createParamDecorator((_data: unknown, host: ExecutionContext): AuthUser => {
  return host.switchToHttp().getRequest()[REQUEST_USER_KEY];
});
