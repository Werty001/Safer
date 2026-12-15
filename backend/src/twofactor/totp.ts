import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

/** RFC 6238 time-based codes: SHA-1, 6 digits, 30-second steps (what every authenticator app does). */
export const STEP_SECONDS = 30;
export const DIGITS = 6;
/** One step of clock drift either way. */
export const DRIFT_STEPS = 1;

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** RFC 4648 base32, no padding: how an authenticator app is given a secret. */
export function base32Encode(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function newSecret(): Buffer {
  return randomBytes(20); // 160 bits, the size RFC 4226 recommends
}

/** The code for one time step (HOTP, RFC 4226, with the counter being the step). */
export function codeAt(secret: Buffer, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', secret).update(counter).digest();
  const offset = h[h.length - 1] & 0x0f;
  const bin = ((h[offset] & 0x7f) << 24) | (h[offset + 1] << 16) | (h[offset + 2] << 8) | h[offset + 3];
  return String(bin % 10 ** DIGITS).padStart(DIGITS, '0');
}

export const stepAt = (epochMs: number) => Math.floor(epochMs / 1000 / STEP_SECONDS);

/**
 * The time step a code belongs to, within the drift window, or null. A step at or before `lastStep` is
 * refused, so a code that was already used (or an older one) cannot be used again.
 */
export function matchStep(secret: Buffer, code: string, epochMs: number, lastStep: number | null): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const now = stepAt(epochMs);
  let found: number | null = null;
  // Every step in the window is compared, so the time taken does not say which one matched.
  for (let s = now - DRIFT_STEPS; s <= now + DRIFT_STEPS; s++) {
    const a = Buffer.from(codeAt(secret, s));
    const b = Buffer.from(code);
    if (a.length === b.length && timingSafeEqual(a, b) && found === null && (lastStep === null || s > lastStep)) found = s;
  }
  return found;
}

/** What an authenticator app scans (the otpauth key URI format). */
export function otpauthUri(secret: Buffer, account: string, issuer = 'Safer'): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  return `otpauth://totp/${label}?secret=${base32Encode(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
}
