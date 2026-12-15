import { LOCALE, TIME_ZONE } from '@/i18n/request';

/** Argentine formats: 10/12/2026, 24 h time, "." for thousands and "," for decimals, Buenos Aires time zone. */
const date = new Intl.DateTimeFormat(LOCALE, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: TIME_ZONE });
const dateTime = new Intl.DateTimeFormat(LOCALE, {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: TIME_ZONE,
});
const number = new Intl.NumberFormat(LOCALE);

const toDate = (value: Date | string | number) => (value instanceof Date ? value : new Date(value));

/** `10/12/2026`. A plain `YYYY-MM-DD` string is a calendar date, so it is not shifted by the time zone. */
export function formatDate(value: Date | string | number): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-');
    return `${d}/${m}/${y}`;
  }
  return date.format(toDate(value));
}

/** `10/12/2026, 14:05` (24 h, Buenos Aires). */
export function formatDateTime(value: Date | string | number): string {
  return dateTime.format(toDate(value)).replace(',', '');
}

/** `1.234,5`. */
export function formatNumber(value: number): string {
  return number.format(value);
}
