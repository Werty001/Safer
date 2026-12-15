/**
 * Keeps secrets and personal data out of the audit log. Fail-closed on shape: anything that is not plain JSON is
 * dropped, depth and size are bounded, and a key is redacted when its name, lower-cased with punctuation removed,
 * contains one of the fragments below or equals one of the exact names. A new sensitive column must be added here.
 */
export const REDACTED = '[redacted]';

const FRAGMENTS = [
  'password', 'passwd', 'secret', 'token', 'hash', 'authorization', 'cookie', 'apikey', 'otp', 'recovery',
  'email', 'phone', 'displayname', 'address', 'avatar', 'birth', 'location', 'nationalid', 'dni', 'cuil', 'cuit',
  'health', 'medical', 'signature', 'iban',
];
const EXACT = new Set(['code', 'codes', 'pin', 'lat', 'lng', 'lon', 'latitude', 'longitude', 'message', 'firstname', 'lastname']);

const MAX_DEPTH = 6;
const MAX_KEYS = 100;
const MAX_ITEMS = 100;
const MAX_STRING = 500;
/** A serialized body above this is replaced by its key list. */
export const MAX_DETAIL_BYTES = 8 * 1024;

export function isSensitiveKey(key: string): boolean {
  const k = key.toLowerCase().replace(/[^a-z0-9]/g, '');
  return EXACT.has(k) || FRAGMENTS.some((f) => k.includes(f));
}

export function redact(value: unknown, depth = 0): unknown {
  if (value === null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'string') return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
  if (depth >= MAX_DEPTH) return '[too deep]';
  if (Array.isArray(value)) return value.slice(0, MAX_ITEMS).map((v) => redact(v, depth + 1));
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value as Record<string, unknown>).slice(0, MAX_KEYS)) {
      out[key] = isSensitiveKey(key) ? REDACTED : redact(v, depth + 1);
    }
    return out;
  }
  return null;
}

/** The redacted body, or only its top-level key names when it would be larger than MAX_DETAIL_BYTES. */
export function boundedDetail(value: unknown): unknown {
  const clean = redact(value);
  if (JSON.stringify(clean).length <= MAX_DETAIL_BYTES) return clean;
  const keys = clean && typeof clean === 'object' && !Array.isArray(clean) ? Object.keys(clean) : [];
  return { _truncated: true, keys };
}
