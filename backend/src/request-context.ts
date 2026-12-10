import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/**
 * Who is calling and for which company. The guard fills it: SF-003 derives it from the session and the
 * membership; until that merges, `AuthStubGuard` reads it from headers (development and tests only).
 */
export type RequestContext = {
  userId: string | null;
  tenantId: string;
  /** The company the request acts for (X-Company-Id). Null on tenant-level routes. */
  companyId: string | null;
  permissions: ReadonlySet<string>;
  platformAdmin: boolean;
};

export const REQUEST_CONTEXT_KEY = 'saferContext';

export const Ctx = createParamDecorator((_data: unknown, host: ExecutionContext): RequestContext => {
  return host.switchToHttp().getRequest()[REQUEST_CONTEXT_KEY];
});
