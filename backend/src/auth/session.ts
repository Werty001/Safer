import { randomBytes, timingSafeEqual } from 'crypto';
import { corsOrigins } from '../config';

/**
 * Browser session for the admin panel.
 *
 * The JWT lives in an httpOnly cookie that scripts cannot read. Because the admin panel and
 * the API are different origins, the panel cannot read that cookie to build a CSRF token
 * either, so the token travels in the response body of login and /auth/me, is kept in memory,
 * and is sent back in a header. A request that arrives with the cookie and without a matching
 * header is refused.
 *
 * Mobile apps are unaffected: they send `Authorization: Bearer` and never a cookie.
 */

/**
 * Lifetime of every access token, and so of the session cookie: 1 hour. What keeps a person signed in
 * is the refresh token below; a stolen access token is useless after an hour, and a ban or a password change is felt
 * at the next refresh.
 */
export const JWT_TTL_SECONDS = 60 * 60;

/**
 * How long a refresh token lives from the moment it is issued. Each use hands out a new one, so a
 * rider who opens the app now and then stays signed in, and one who does not is signed out after this long. The
 * admin panel is shorter: a browser is easier to leave behind than a phone.
 */
export const REFRESH_TTL_SECONDS = { app: 60 * 60 * 24 * 30, browser: 60 * 60 * 24 * 7 } as const;

export const CSRF_HEADER = 'x-csrf-token';
const SESSION_COOKIE = 'safer_session';
const REFRESH_COOKIE = 'safer_refresh';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Secure cookies need https. ADMIN_URL is required, and production rejects a non-https one,
 * so it tells us whether this deployment is served over https (local development is http).
 */
export function cookieSecure(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.ADMIN_URL ?? '').trim().startsWith('https://');
}

/** `__Host-` makes the browser refuse a cookie with a Domain, so a sibling subdomain cannot plant one. It needs Secure. */
export function cookieName(secure: boolean): string {
  return secure ? `__Host-${SESSION_COOKIE}` : SESSION_COOKIE;
}

/**
 * SameSite=Strict: the browser sends the cookie only on requests from the same site, so the admin
 * panel and the API must share a registrable domain (admin.example.com and api.example.com).
 */
function attributes(secure: boolean, maxAge: number): string {
  return `Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
}

export function sessionCookie(token: string, secure: boolean): string {
  return `${cookieName(secure)}=${token}; ${attributes(secure, JWT_TTL_SECONDS)}`;
}

/** Expires the cookie now. Scripts cannot do this to an httpOnly cookie, so logout goes through the API. */
export function clearedSessionCookie(secure: boolean): string {
  return `${cookieName(secure)}=; ${attributes(secure, 0)}`;
}

/** The browser's refresh token. Same attributes as the session cookie, so the panel's scripts cannot read it either. */
export function refreshCookieName(secure: boolean): string {
  return secure ? `__Host-${REFRESH_COOKIE}` : REFRESH_COOKIE;
}

export function refreshCookie(token: string, secure: boolean): string {
  return `${refreshCookieName(secure)}=${token}; ${attributes(secure, REFRESH_TTL_SECONDS.browser)}`;
}

export function clearedRefreshCookie(secure: boolean): string {
  return `${refreshCookieName(secure)}=; ${attributes(secure, 0)}`;
}

/** The value of one cookie in a Cookie header, or null. */
function readCookie(header: unknown, name: string): string | null {
  if (typeof header !== 'string') return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    const value = part.slice(eq + 1).trim();
    return value || null;
  }
  return null;
}

/** The session token from a Cookie header, or null. */
export function readSessionCookie(header: unknown, secure: boolean): string | null {
  return readCookie(header, cookieName(secure));
}

/** The refresh token from a Cookie header, or null. */
export function readRefreshCookie(header: unknown, secure: boolean): string | null {
  return readCookie(header, refreshCookieName(secure));
}

export function newCsrfToken(): string {
  return randomBytes(24).toString('base64url');
}

/** Constant-time comparison. Anything that is not a non-empty string of the same length fails. */
export function csrfMatches(provided: unknown, expected: unknown): boolean {
  if (typeof provided !== 'string' || typeof expected !== 'string' || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** A request that can change something. Reads are not subject to CSRF checks. */
export function isStateChanging(method: unknown): boolean {
  return !SAFE_METHODS.has(String(method).toUpperCase());
}

/** Is this Origin one the API already trusts for browsers (CORS_ORIGINS, or localhost outside production)? */
export function originAllowed(origin: unknown, allowed: Array<string | RegExp> = corsOrigins()): boolean {
  if (typeof origin !== 'string' || !origin) return false;
  return allowed.some((rule) => (typeof rule === 'string' ? rule.replace(/\/+$/, '') === origin : rule.test(origin)));
}
