export const LOCAL_DEV_JWT_SECRET = 'local-dev-only-not-for-production-use!!';

/** X-Company-Id is the acting company (SF-002, SF-003). X-Tenant-Id picks the tenant on tenant-level routes (tenant admins). */
export const CORS_ALLOWED_HEADERS = ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Step-Up', 'X-Company-Id', 'X-Tenant-Id'];

/** Problems with the runtime environment. Empty when the process may start. */
export function configIssues(env: NodeJS.ProcessEnv = process.env): string[] {
  const issues: string[] = [];
  const prod = env.NODE_ENV === 'production';
  if (!env.DATABASE_URL?.trim()) issues.push('DATABASE_URL is not set.');
  if (prod) {
    if (!env.JWT_SECRET?.trim()) issues.push('JWT_SECRET is required in production.');
    if (!env.CORS_ORIGINS?.trim()) issues.push('CORS_ORIGINS is required in production (the admin origin).');
    if (env.JWT_SECRET === LOCAL_DEV_JWT_SECRET) issues.push('JWT_SECRET is the local development placeholder. Generate one with: openssl rand -base64 48');
    if (!env.TOTP_ENCRYPTION_KEY?.trim() || env.TOTP_ENCRYPTION_KEY.length < 32) issues.push('TOTP_ENCRYPTION_KEY is required in production (at least 32 characters). Generate one with: openssl rand -base64 48');
    if (env.TOTP_ENCRYPTION_KEY && env.TOTP_ENCRYPTION_KEY === env.JWT_SECRET) issues.push('TOTP_ENCRYPTION_KEY must differ from JWT_SECRET.');
    if (!env.ADMIN_URL?.trim().startsWith('https://')) issues.push('ADMIN_URL must be the https address of the admin panel (it builds the links in e-mails and decides secure cookies).');
    if (env.JWT_SECRET !== undefined && env.JWT_SECRET.length < 32) issues.push('JWT_SECRET must be at least 32 characters in production.');
  }
  return issues;
}

/** Throws with every problem at once, so the operator fixes them in one pass. */
export function assertRuntimeConfig(env: NodeJS.ProcessEnv = process.env): void {
  const issues = configIssues(env);
  if (issues.length) throw new Error(`Invalid configuration:\n- ${issues.join('\n- ')}`);
}

export function parseOriginList(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

/** Production: exactly the listed origins. Development: any localhost port, plus the list. */
export function corsOrigins(env: NodeJS.ProcessEnv = process.env): Array<string | RegExp> {
  const listed = parseOriginList(env.CORS_ORIGINS);
  if (env.NODE_ENV === 'production') return listed;
  return [...listed, /^http:\/\/localhost:\d+$/, /^http:\/\/127\.0\.0\.1:\d+$/];
}

/** The request path without the query string, so logs never carry tokens or search terms. */
export function requestPath(url: string | undefined): string {
  return String(url ?? '').split('?')[0];
}
