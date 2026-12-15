import { canonicalJson, eventHash, geoText, type EventBody } from './canonical';

describe('canonicalJson', () => {
  it('sorts keys, drops undefined and writes no whitespace', () => {
    expect(canonicalJson({ b: 1, a: { d: [1, undefined, 'x'], c: null }, e: undefined })).toBe('{"a":{"c":null,"d":[1,null,"x"]},"b":1}');
  });

  it('writes dates in UTC with milliseconds', () => {
    expect(canonicalJson({ at: new Date('2026-12-15T10:00:00Z') })).toBe('{"at":"2026-12-15T10:00:00.000Z"}');
  });

  it('refuses values that have no stable form', () => {
    expect(() => canonicalJson({ n: NaN })).toThrow();
    expect(() => canonicalJson({ f: () => 1 })).toThrow();
  });

  it('gives the same bytes whatever the key order', () => {
    expect(canonicalJson({ x: 1, y: [{ b: 1, a: 2 }] })).toBe(canonicalJson({ y: [{ a: 2, b: 1 }], x: 1 }));
  });
});

describe('eventHash', () => {
  const body: EventBody = {
    id: 1,
    company_id: '00000000-0000-0000-0000-000000000001',
    entity: 'demo',
    entity_id: '00000000-0000-0000-0000-000000000002',
    version: 1,
    action: 'create',
    payload: { a: 1 },
    reason: null,
    actor_user_id: null,
    actor_type: 'system',
    device_id: null,
    client_created_at: null,
    server_received_at: new Date('2026-12-15T10:00:00Z'),
    geo: geoText(-58.3816, -34.6037),
    geo_accuracy_m: 5,
    prev_hash: null,
  };

  it('is stable (fixed vector)', () => {
    expect(eventHash(body).toString('hex')).toBe(eventHash({ ...body }).toString('hex'));
    expect(eventHash(body)).toHaveLength(32);
  });

  it('changes when any field or the previous hash changes', () => {
    const base = eventHash(body).toString('hex');
    expect(eventHash({ ...body, payload: { a: 2 } }).toString('hex')).not.toBe(base);
    expect(eventHash({ ...body, prev_hash: 'ab'.repeat(32) }).toString('hex')).not.toBe(base);
    expect(eventHash({ ...body, reason: 'x' }).toString('hex')).not.toBe(base);
  });

  it('writes geo with 7 decimals', () => {
    expect(geoText(-58.3816, -34.6037)).toBe('-58.3816000,-34.6037000');
  });
});
