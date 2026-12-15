export const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3101';

/** An error answer from the API. `code` is the machine-readable code when the API sends one (STEP_UP_REQUIRED, STALE, ...). */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** What the browser holds about the sign-in: the CSRF token (memory only) and the acting company. */
export const sessionStore = { csrf: '', companyId: '', tenantId: '', userId: '' };

export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown; form?: FormData; headers?: Record<string, string>; retry?: boolean } = {},
): Promise<T> {
  const method = options.method ?? 'GET';
  const res = await fetch(`${API}${path}`, {
    method,
    // Sends the session cookie. The API answers a request with credentials only for an origin in CORS_ORIGINS.
    credentials: 'include',
    headers: {
      ...(sessionStore.csrf ? { 'X-CSRF-Token': sessionStore.csrf } : {}),
      ...(sessionStore.companyId ? { 'X-Company-Id': sessionStore.companyId } : sessionStore.tenantId ? { 'X-Tenant-Id': sessionStore.tenantId } : {}),
      ...(options.headers ?? {}),
      ...(options.form ? {} : { 'Content-Type': 'application/json' }),
    },
    body: options.form ?? (options.body ? JSON.stringify(options.body) : undefined),
  });
  // The access cookie lives one hour: renew it once from the refresh cookie and repeat the request.
  if (res.status === 401 && options.retry !== false && !path.startsWith('/v1/auth/')) {
    try {
      const renewed = await api<{ csrf?: string }>('/v1/auth/refresh', { method: 'POST', body: {}, retry: false });
      if (renewed.csrf) sessionStore.csrf = renewed.csrf;
      return api<T>(path, { ...options, retry: false });
    } catch {
      // fall through: the original 401 is what the caller reports
    }
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.message ?? `Error ${res.status}`, res.status, typeof data.code === 'string' ? data.code : undefined);
  return data as T;
}
