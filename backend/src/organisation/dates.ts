/** `YYYY-MM-DD` that is a real calendar date. */
export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** ISO dates compare correctly as strings. */
export const plannedEndIsValid = (start: string, plannedEnd: string) => plannedEnd >= start;

/** Today in Argentina (UTC-3, no daylight saving), as YYYY-MM-DD. */
export function todayInBuenosAires(now: Date = new Date()): string {
  return new Date(now.getTime() - 3 * 3600_000).toISOString().slice(0, 10);
}
