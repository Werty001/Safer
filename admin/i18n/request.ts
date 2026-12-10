import { getRequestConfig } from 'next-intl/server';

/** Spanish (Argentina) is the only locale of the MVP (ADR 0001). Add more here when a country needs it. */
export const LOCALE = 'es-AR';
export const TIME_ZONE = 'America/Argentina/Buenos_Aires';

export default getRequestConfig(async () => ({
  locale: LOCALE,
  timeZone: TIME_ZONE,
  messages: (await import(`../messages/${LOCALE}.json`)).default,
  formats: {
    dateTime: {
      date: { day: '2-digit', month: '2-digit', year: 'numeric' },
      time: { hour: '2-digit', minute: '2-digit', hour12: false },
      dateTime: { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false },
    },
  },
}));
