import type { AppLocale } from './routing';

/**
 * Formats a numeric value using Latin digits in both Arabic and English (§1.4).
 */
export function formatLatinNumber(value: number, maxFractionDigits = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-US', {
    useGrouping: false,
    maximumFractionDigits: maxFractionDigits,
  }).format(safe);
}

/**
 * Formats an integer percentage using Latin digits in both locales (§1.4, §7.2).
 */
export function formatPercent(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return `${formatLatinNumber(safe, 0)}%`;
}

/**
 * Formats an ISO YYYY-MM-DD local date according to the active locale while keeping Latin numerals (§1.4).
 */
export function formatLocalDate(
  isoDate: string,
  locale: AppLocale,
  options: Intl.DateTimeFormatOptions = {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  },
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMidday = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const intlLocale = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  return new Intl.DateTimeFormat(intlLocale, {
    ...options,
    timeZone: 'UTC',
  }).format(utcMidday);
}
