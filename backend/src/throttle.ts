import { SkipThrottle, Throttle } from '@nestjs/throttler';

/** Ordinary API traffic, per client IP. High enough for the admin panel. */
export const DEFAULT_LIMIT = 300;
export const DEFAULT_TTL_MS = 60_000;

/** Login, sign-up, and password reset. These routes are unauthenticated. */
export const AUTH_LIMIT = 10;
export const AUTH_TTL_MS = 60_000;

const named = (limit: number, ttl: number) => Throttle({ default: { limit, ttl } });

export const AuthThrottle = () => named(AUTH_LIMIT, AUTH_TTL_MS);
export const NoThrottle = () => SkipThrottle();
