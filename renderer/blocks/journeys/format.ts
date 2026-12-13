/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */

import type { PluralForms } from '../../widgets/calendar/locale';

import { formatDay, intlLocale, pluralText } from '../../widgets/calendar/locale';

/*
 * The Journeys blocks' formatters: pure, shared by the server shells and the
 * island. Money is integer minor units; a stay day is a local `YYYY-MM-DD`
 * formatted in UTC, so no browser time zone moves it (JD « Other calls »).
 */

/* -------------------------------------------------------------------------- */
/*                                  FUNCTIONS                                 */
/* -------------------------------------------------------------------------- */

/** `{name}` placeholders filled with their values; unknown ones stay. */
export function fill(template: string, values: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match
  );
}

/** « 3 nuits », « 2 adultes »: the plural form the locale picks. */
export function plural(n: number, forms: PluralForms, locale: string): string {
  return pluralText(n, forms, locale);
}

/* ISO 4217 currencies whose minor unit is not the hundredth: the app's own list
   (`EXPONENT_EXCEPTIONS`). Never `Intl`'s digits: it counts cash (0 for HUF, IDR, COP…)
   where the booking API counts hundredths, which would write a price a hundred times over. */
const THREE_DIGITS = 'BHD IQD JOD KWD LYD OMR TND';
const NO_DIGITS = 'BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX VND VUV XAF XOF XPF';

/** The currency's minor digits, as the app counts them (TND 3, EUR 2, JPY 0). */
export function currencyExponent(currency: string): number {
  const code = currency.toUpperCase();
  return THREE_DIGITS.includes(code) ? 3 : NO_DIGITS.includes(code) ? 0 : 2;
}

/** The tag an amount is formatted with, by language: the app's own (`moneyLocale`). */
const MONEY_LOCALES: Readonly<Record<string, string>> = {
  fr: 'fr-FR',
  en: 'en-GB',
  ar: 'ar-TN-u-nu-latn',
};

/**
 * An amount in minor units as the JD design writes it: the code after the
 * figure (« 240 TND »), a whole amount without its zeros, a fractional one
 * with all its digits (« 418,500 TND »); Arabic says « د.ت » for the dinar
 * and keeps Latin digits. A copy of `formatMoney` (`@hlou/contracts/payments`,
 * which a site cannot import): `journeys-money-parity.test.ts` holds the two
 * together, so the site, the mails and the owner's screen write one amount.
 */
export function money(minor: number, currency: string, locale: string): string {
  const code = currency.toUpperCase();
  const digits = currencyExponent(code);
  const scale = 10 ** digits;
  const fractional = minor % scale !== 0;
  const tag = MONEY_LOCALES[locale.slice(0, 2).toLowerCase()] ?? intlLocale(locale);
  const figure = new Intl.NumberFormat(tag, {
    minimumFractionDigits: fractional ? digits : 0,
    maximumFractionDigits: digits,
  }).format(minor / scale);
  const arabic = /^ar\b/i.test(locale);
  return `${figure}\u00a0${arabic && code === 'TND' ? 'د.ت' : code}`;
}

/** « 2 déc. »: a stay day, short. */
export function dayShort(iso: string, locale: string): string {
  return formatDay(iso, locale, { day: 'numeric', month: 'short' });
}

/** « mer. 2 déc. »: a departure's day. */
export function dayWeek(iso: string, locale: string): string {
  return formatDay(iso, locale, { weekday: 'short', day: 'numeric', month: 'short' });
}

/** « 2 déc. → 4 déc. » (« ← » in Arabic). */
export function dayRange(from: string, to: string, locale: string, dir: 'ltr' | 'rtl'): string {
  return `${dayShort(from, locale)} ${dir === 'rtl' ? '←' : '→'} ${dayShort(to, locale)}`;
}

/** « 09:27 »: an instant's clock time, in the visitor's own zone (a hold, a deadline). */
export function clock(instant: string, locale: string): string {
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(intlLocale(locale), {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/** « mer. 5 déc., 14:52 »: a deadline days away (a transfer's), in the visitor's zone. */
export function dayClock(instant: string, locale: string): string {
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(intlLocale(locale), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/** « 16:30 »: a departure's local start, read from its ISO instant in the property's zone. */
export function departureTime(startsAt: string, timezone: string, locale: string): string {
  const date = new Date(startsAt);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(intlLocale(locale), {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: timezone,
    }).format(date);
  } catch {
    return clock(startsAt, locale);
  }
}

/** Whole nights between two stay days. */
export function nightsBetween(from: string, to: string): number {
  const day = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  return Math.round((day(to) - day(from)) / 86_400_000);
}

/** A stay day plus `n` days. */
export function shiftDay(iso: string, n: number): string {
  const date = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + n));
  return date.toISOString().slice(0, 10);
}

/** `YYYY-MM-DD`, a real day. */
export function isStayDay(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value))
  );
}
