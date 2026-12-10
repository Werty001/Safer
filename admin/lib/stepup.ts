import { api, ApiError, getSession } from './api';

/**
 * The founder's step-up token (AOP-16): what `POST /auth/step-up` gives for a code, sent as `X-Step-Up` on the calls
 * that need the second factor. Kept in memory only, never in storage, and only for the user it was issued to.
 * It is valid for 10 minutes on the server; here it is dropped a little earlier.
 */
let held: { value: string; userId: string; until: number } | null = null;

const userId = () => {
  const s = getSession();
  return s.status === 'in' ? s.me.id : null;
};

/** The headers to add to a call that needs the second factor: the token if there is a fresh one, else none. */
export function stepUpHeaders(): Record<string, string> {
  const id = userId();
  if (!held || !id || held.userId !== id || Date.now() >= held.until) {
    held = null;
    return {};
  }
  return { 'X-Step-Up': held.value };
}

export function forgetStepUp() {
  held = null;
}

/** Trades a code (6 digits from the app, or a recovery code) for a token and keeps it. The API says if the code is wrong or locked. */
export async function requestStepUp(code: string): Promise<void> {
  const id = userId();
  if (!id) throw new ApiError('Sign in first', 401);
  const out = await api<{ step_up_token: string; expires_in: number }>('/auth/step-up', { method: 'POST', body: { code: code.trim() } });
  // If the answer had no usable lifetime, the token is not kept: the next call asks again.
  const seconds = Number.isFinite(out.expires_in) ? Math.max(0, out.expires_in - 15) : 0;
  held = seconds > 0 ? { value: out.step_up_token, userId: id, until: Date.now() + seconds * 1000 } : null;
}

/** True when the API says the user has not enrolled an authenticator yet (it does not ask for a code in that case). */
export const needsEnrolment = (e: unknown) => e instanceof ApiError && e.code === 'STEP_UP_REQUIRED' && /set up/i.test(e.message);
