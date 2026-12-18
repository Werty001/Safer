/** What the public verification page may show about a person: first letters and the last digits of the DNI (Ley 25.326). */
export function maskName(fullName: string): string {
  return fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => `${w[0].toUpperCase()}***`)
    .join(' ');
}

export function maskDni(dni: string | null | undefined): string | null {
  const digits = (dni ?? '').replace(/\D/g, '');
  return digits.length >= 3 ? `DNI ***${digits.slice(-3)}` : null;
}

export function publicPerson(fullName: string, dni?: string | null): string {
  const d = maskDni(dni);
  return d ? `${maskName(fullName)} · ${d}` : maskName(fullName);
}
