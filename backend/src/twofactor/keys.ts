import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, randomInt, timingSafeEqual } from 'crypto';

/**
 * Everything secret about the second factor comes from one key, TOTP_ENCRYPTION_KEY, split into separate
 * sub-keys with HKDF so no sub-key is used for two things: one encrypts the TOTP secrets, one signs the
 * step-up tokens, one hashes the recovery codes. The key is checked at startup (config.ts) and is never
 * the JWT secret or the pseudonym key.
 */
export function totpKey(env: NodeJS.ProcessEnv = process.env): string | null {
  const v = (env.TOTP_ENCRYPTION_KEY ?? '').trim();
  return v ? v : null;
}

type Purpose = 'totp-secret' | 'step-up-token' | 'recovery-code';

function subKey(master: string, purpose: Purpose): Buffer {
  return Buffer.from(hkdfSync('sha256', Buffer.from(master, 'utf8'), Buffer.alloc(0), `safer/2fa/${purpose}`, 32));
}

/** AES-256-GCM. The output is iv (12) + tag (16) + ciphertext. The user id is authenticated, so a row cannot be moved to another user. */
export function encryptSecret(master: string, plain: Buffer, userId: string): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', subKey(master, 'totp-secret'), iv);
  c.setAAD(Buffer.from(userId));
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
}

/** The secret, or null when the data was changed, belongs to another user, or the key is not the one it was made with. */
export function decryptSecret(master: string, data: Buffer, userId: string): Buffer | null {
  if (data.length < 12 + 16 + 1) return null;
  try {
    const d = createDecipheriv('aes-256-gcm', subKey(master, 'totp-secret'), data.subarray(0, 12));
    d.setAAD(Buffer.from(userId));
    d.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([d.update(data.subarray(28)), d.final()]);
  } catch {
    return null;
  }
}

/** Recovery codes look like `abcde-fghij`: 10 characters of a 31-letter alphabet (about 49.5 bits), easy to type. */
export function newRecoveryCode(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const chars = Array.from({ length: 10 }, () => alphabet[randomInt(alphabet.length)]).join(''); // randomInt has no modulo bias
  return `${chars.slice(0, 5)}-${chars.slice(5)}`;
}

export const normalizeRecovery = (code: string) => code.trim().toLowerCase().replace(/\s+/g, '');
export const looksLikeRecovery = (code: string) => /^[a-z0-9]{5}-[a-z0-9]{5}$/.test(normalizeRecovery(code));

/** Keyed hash of a recovery code: the database alone cannot be used to guess them offline. */
export function hashRecovery(master: string, code: string): string {
  return createHmac('sha256', subKey(master, 'recovery-code')).update(normalizeRecovery(code)).digest('hex');
}

// ---- the step-up token -----------------------------------------------------------------------------

export const STEP_UP_TTL_SECONDS = 10 * 60;

export interface StepUpClaims {
  /** user id */
  u: string;
  /** what ties it to one session: the CSRF claim of a panel session, else the issue time of the login token */
  s: string;
  /** expiry, epoch seconds */
  e: number;
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');

/** Not a JWT on purpose: it must never be accepted as a login token. */
export function signStepUp(master: string, claims: StepUpClaims): string {
  const body = b64(JSON.stringify(claims));
  const sig = createHmac('sha256', subKey(master, 'step-up-token')).update(`v1.${body}`).digest();
  return `v1.${body}.${b64(sig)}`;
}

export function readStepUp(master: string, token: unknown, nowSeconds: number): StepUpClaims | null {
  if (typeof token !== 'string' || token.length > 600) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  const want = createHmac('sha256', subKey(master, 'step-up-token')).update(`v1.${parts[1]}`).digest();
  let got: Buffer;
  try {
    got = Buffer.from(parts[2], 'base64url');
  } catch {
    return null;
  }
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const c = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as StepUpClaims;
    if (typeof c.u !== 'string' || typeof c.s !== 'string' || typeof c.e !== 'number' || c.e <= nowSeconds) return null;
    return c;
  } catch {
    return null;
  }
}

/** What ties a step-up token to the session that asked for it. */
export function sessionBinding(user: { csrf?: unknown; iat?: unknown }): string {
  return typeof user.csrf === 'string' ? `csrf:${user.csrf}` : `iat:${typeof user.iat === 'number' ? user.iat : ''}`;
}
