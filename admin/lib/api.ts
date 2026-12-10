export const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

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

export type Me = {
  id: string;
  email: string;
  displayName: string;
  role: string;
};

export type Session =
  | { status: 'unknown' } // the API has not been asked yet (server render, first paint)
  | { status: 'out' }
  | { status: 'in'; me: Me };

// The session and its CSRF token arrive with SF-003 (auth, users, roles). Until then nobody is signed in.
const session = { status: 'unknown' } as Session;
export const getSession = (): Session => session;

export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown; form?: FormData; headers?: Record<string, string> } = {},
): Promise<T> {
  const method = options.method ?? 'GET';
  const res = await fetch(`${API}${path}`, {
    method,
    // Sends the session cookie. The API answers a request with credentials only for an origin in CORS_ORIGINS.
    credentials: 'include',
    headers: {
      ...(options.headers ?? {}),
      ...(options.form ? {} : { 'Content-Type': 'application/json' }),
    },
    body: options.form ?? (options.body ? JSON.stringify(options.body) : undefined),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.message ?? `Error ${res.status}`, res.status, typeof data.code === 'string' ? data.code : undefined);
  return data as T;
}
