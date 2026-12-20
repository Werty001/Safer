import { CODE_ALPHABET, CODE_LENGTH, generateVerificationCode, normaliseCode } from './verification-code';
import { maskDni, maskName, publicPerson } from './mask';

describe('verification codes', () => {
  it('has no ambiguous characters and the right length', () => {
    expect(CODE_ALPHABET).not.toMatch(/[01ILO]/);
    for (let i = 0; i < 200; i++) {
      const c = generateVerificationCode();
      expect(c).toHaveLength(CODE_LENGTH);
      expect(normaliseCode(c)).toBe(c);
    }
  });
  it('accepts a code typed in lower case with dashes and spaces, and refuses the rest', () => {
    expect(normaliseCode('abcd-efgh jk')).toBe('ABCDEFGHJK');
    expect(normaliseCode('ABC')).toBeNull();
    expect(normaliseCode('ABCDEFGHI0')).toBeNull();
  });
});

describe('masking people for the public page', () => {
  it('keeps only initials and the last three digits of the DNI', () => {
    expect(maskName('Juan Pérez')).toBe('J*** P***');
    expect(maskDni('12.345.678')).toBe('DNI ***678');
    expect(maskDni('12')).toBeNull();
    expect(publicPerson('juan carlos pérez', '30111222')).toBe('J*** C*** P*** · DNI ***222');
    expect(publicPerson('Ana López')).toBe('A*** L***');
  });
});
