import { cuilCheckDigit, isValidCuil, normaliseCuil } from './cuil';

describe('CUIL', () => {
  it('accepts numbers whose check digit is right, written in any common way', () => {
    expect(isValidCuil('20-12345678-6')).toBe(true);
    expect(isValidCuil('20123456786')).toBe(true);
    expect(isValidCuil(' 20 12345678 6 ')).toBe(true);
    expect(isValidCuil('27-20123456-0')).toBe(true);
    expect(isValidCuil('30-71234567-1')).toBe(true);
    expect(isValidCuil('30-71234567-5')).toBe(false);
  });

  it('rejects a wrong check digit, a wrong length and letters', () => {
    expect(isValidCuil('20-12345678-5')).toBe(false);
    expect(isValidCuil('20-1234567-6')).toBe(false);
    expect(isValidCuil('2012345678X')).toBe(false);
    expect(isValidCuil('')).toBe(false);
  });

  it('computes the digit, with 11 becoming 0 and 10 being impossible', () => {
    expect(cuilCheckDigit('2012345678')).toBe(6);
    expect(cuilCheckDigit('2010000013')).toBe(0);
    expect(cuilCheckDigit('2010000005')).toBeNull();
    expect(cuilCheckDigit('abc')).toBeNull();
  });

  it('normalises separators', () => {
    expect(normaliseCuil('20-12345678-6')).toBe('20123456786');
  });
});
