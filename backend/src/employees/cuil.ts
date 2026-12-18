const WEIGHTS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

/** The CUIL/CUIT check digit (modulo 11) of the first ten digits, or null when the digits give no valid one. */
export function cuilCheckDigit(first10: string): number | null {
  if (!/^[0-9]{10}$/.test(first10)) return null;
  const sum = [...first10].reduce((acc, d, i) => acc + Number(d) * WEIGHTS[i], 0);
  const rest = sum % 11;
  const digit = rest === 0 ? 0 : 11 - rest;
  return digit === 10 ? null : digit;
}

/** Keeps only the digits: people write 20-12345678-6, 20 12345678 6 or 20123456786. */
export const normaliseCuil = (value: string): string => value.replace(/[\s.-]/g, '');

export function isValidCuil(value: string): boolean {
  const cuil = normaliseCuil(value);
  if (!/^[0-9]{11}$/.test(cuil)) return false;
  return cuilCheckDigit(cuil.slice(0, 10)) === Number(cuil[10]);
}
