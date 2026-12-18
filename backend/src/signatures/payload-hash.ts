import { createHash } from 'node:crypto';

/** JSON with sorted keys, so the same data always gives the same text. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

/** The hash stored with a signature: of the exact record that was shown and signed. */
export const hashPayload = (payload: unknown): Buffer => createHash('sha256').update(canonicalJson(payload)).digest();
