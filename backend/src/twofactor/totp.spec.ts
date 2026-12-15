import { base32Encode, codeAt, matchStep, otpauthUri, stepAt } from './totp';
import { decryptSecret, encryptSecret, hashRecovery, looksLikeRecovery, newRecoveryCode, readStepUp, signStepUp } from './keys';

// RFC 6238 appendix B: secret "12345678901234567890", SHA-1.
const RFC_SECRET = Buffer.from('12345678901234567890');

describe('totp', () => {
  it('matches the RFC 6238 test vectors (last six digits)', () => {
    expect(codeAt(RFC_SECRET, stepAt(59_000))).toBe('287082');
    expect(codeAt(RFC_SECRET, stepAt(1_111_111_109_000))).toBe('081804');
    expect(codeAt(RFC_SECRET, stepAt(20_000_000_000_000))).toBe('353130');
  });

  it('accepts a code once, and one step of drift', () => {
    const now = 1_111_111_109_000;
    const code = codeAt(RFC_SECRET, stepAt(now));
    const step = matchStep(RFC_SECRET, code, now, null);
    expect(step).toBe(stepAt(now));
    expect(matchStep(RFC_SECRET, code, now, step)).toBeNull(); // replay
    expect(matchStep(RFC_SECRET, code, now + 30_000, null)).toBe(stepAt(now)); // clock drift
    expect(matchStep(RFC_SECRET, code, now + 120_000, null)).toBeNull();
    expect(matchStep(RFC_SECRET, 'abcdef', now, null)).toBeNull();
  });

  it('builds the otpauth link with the Safer issuer', () => {
    const uri = otpauthUri(RFC_SECRET, 'ana@example.org');
    expect(uri.startsWith('otpauth://totp/Safer:ana%40example.org?secret=' + base32Encode(RFC_SECRET))).toBe(true);
    expect(uri).toContain('issuer=Safer');
  });
});

describe('second-factor keys', () => {
  const master = 'm'.repeat(40);
  it('encrypts a secret to one user only', () => {
    const blob = encryptSecret(master, RFC_SECRET, 'user-1');
    expect(decryptSecret(master, blob, 'user-1')?.equals(RFC_SECRET)).toBe(true);
    expect(decryptSecret(master, blob, 'user-2')).toBeNull();
    expect(decryptSecret('x'.repeat(40), blob, 'user-1')).toBeNull();
  });

  it('makes recovery codes that look right and hash the same however they are typed', () => {
    const code = newRecoveryCode();
    expect(looksLikeRecovery(code)).toBe(true);
    expect(hashRecovery(master, code.toUpperCase())).toBe(hashRecovery(master, code));
  });

  it('signs a step-up token that is not a login token and expires', () => {
    const token = signStepUp(master, { u: 'u1', s: 's', e: 2000 });
    expect(token.startsWith('v1.')).toBe(true);
    expect(readStepUp(master, token, 1000)?.u).toBe('u1');
    expect(readStepUp(master, token, 3000)).toBeNull();
    expect(readStepUp('y'.repeat(40), token, 1000)).toBeNull();
  });
});
