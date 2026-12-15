import { REDACTED, boundedDetail, redact } from './redact';

describe('redact', () => {
  it('hides secrets and personal data by key name, at any depth', () => {
    expect(redact({ email: 'a@b.c', nested: { Password: 'x', national_id: '1', dni: '2', ok: 'yes' }, list: [{ token: 't' }] })).toEqual({
      email: REDACTED,
      nested: { Password: REDACTED, national_id: REDACTED, dni: REDACTED, ok: 'yes' },
      list: [{ token: REDACTED }],
    });
  });

  it('bounds depth, strings and size, and drops what is not JSON', () => {
    expect(redact({ f: () => 1, u: undefined })).toEqual({ f: null, u: null });
    expect((redact('x'.repeat(600)) as string).length).toBe(501);
    const wide = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`k${i}`, 'y'.repeat(400)]));
    const big = boundedDetail(wide) as { _truncated?: boolean };
    expect(big._truncated).toBe(true);
  });
});
