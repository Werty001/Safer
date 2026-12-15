import { createHash } from 'crypto';

/**
 * Canonical JSON: object keys sorted, no whitespace, `undefined` dropped, dates as ISO-8601 UTC with milliseconds.
 * The same value always gives the same bytes, so a hash made today can be recomputed in ten years.
 * Numbers must be finite; payload numbers should stay within the safe integer range (use strings for larger ones).
 */
export function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new Error('Invalid date in canonical JSON');
    return JSON.stringify(value.toISOString());
  }
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return JSON.stringify(value);
    case 'number':
      if (!Number.isFinite(value)) throw new Error('Non-finite number in canonical JSON');
      return JSON.stringify(value);
    case 'object': {
      if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? 'null' : canonicalJson(v))).join(',')}]`;
      const entries = Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
      return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
    }
    default:
      throw new Error(`Cannot serialise ${typeof value} in canonical JSON`);
  }
}

/** The fields that make an event, without its own hash. Timestamps are Dates, `prev_hash` is hex or null. */
export type EventBody = {
  id: number;
  company_id: string;
  entity: string;
  entity_id: string;
  version: number;
  action: 'create' | 'update' | 'void' | 'sign';
  payload: unknown;
  reason: string | null;
  actor_user_id: string | null;
  actor_type: 'user' | 'system' | 'integration';
  device_id: string | null;
  client_created_at: Date | null;
  server_received_at: Date;
  /** `lng,lat` with 7 decimals (about 1 cm), or null. */
  geo: string | null;
  geo_accuracy_m: number | null;
  prev_hash: string | null;
};

/** sha256(prev_hash || canonical_json(body)). The first event of a chain has no previous hash. */
export function eventHash(body: EventBody): Buffer {
  const prev = body.prev_hash ? Buffer.from(body.prev_hash, 'hex') : Buffer.alloc(0);
  return createHash('sha256').update(prev).update(canonicalJson(body), 'utf8').digest();
}

export const geoText = (lng: number, lat: number) => `${lng.toFixed(7)},${lat.toFixed(7)}`;
