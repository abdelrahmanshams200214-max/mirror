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
 * Uncapped — displays 112% or 125% verbatim.
 */
export function formatPercent(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return `${formatLatinNumber(safe, 0)}%`;
}

/**
 * Clamps a percentage strictly to 0..100 for CSS visual progress-bar width ONLY.
 * Lives outside app/ and components/ so UI stays arithmetic-free and uncapped values stay in lib/calc/.
 */
export function clampBarWidth(pct: number | null): number {
  if (pct === null || !Number.isFinite(pct) || pct <= 0) return 0;
  if (pct >= 100) return 100;
  return Math.round(pct);
}

/**
 * Formats a quantity paired with its user unit (`§5.1 #3`: never show a bare number without its unit).
 */
export function formatQuantityWithUnit(
  value: number,
  unit: string,
  maxFractionDigits = 2,
): string {
  return `${formatLatinNumber(value, maxFractionDigits)} ${unit.trim()}`;
}

/**
 * Splits a positive day count into whole weeks + remainder days for neutral display (`§7.4`, `§7.5`).
 */
export function splitDaysToWeeks(totalDays: number): {
  totalDays: number;
  weeks: number;
  days: number;
} {
  const safe = Math.max(0, Math.round(Number.isFinite(totalDays) ? totalDays : 0));
  return {
    totalDays: safe,
    weeks: Math.floor(safe / 7),
    days: safe % 7,
  };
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

/** Formats day + short month (e.g. "15 مارس" / "15 Mar") for recent logs & date chips (§5.3 #7). */
export function formatShortDate(isoDate: string, locale: AppLocale): string {
  return formatLocalDate(isoDate, locale, {
    day: 'numeric',
    month: 'short',
  });
}

/** Formats weekday + full date for Today header (§5.1 #1). */
export function formatFullDateWithWeekday(
  isoDate: string,
  locale: AppLocale,
): string {
  return formatLocalDate(isoDate, locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/** Formats an ISO timestamptz in the user's explicit IANA timezone with Latin digits. */
export function formatLocalTime(
  isoTimestamp: string,
  locale: AppLocale,
  timeZone: string,
): string {
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return '';
  const intlLocale = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  try {
    return new Intl.DateTimeFormat(intlLocale, {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone,
    }).format(dt);
  } catch {
    return new Intl.DateTimeFormat(intlLocale, {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'UTC',
    }).format(dt);
  }
}

/** Formats an ISO timestamptz as date + time in the user's explicit IANA timezone. */
export function formatLocalDateTime(
  isoTimestamp: string,
  locale: AppLocale,
  timeZone: string,
): string {
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return isoTimestamp;
  const intlLocale = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  try {
    return new Intl.DateTimeFormat(intlLocale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone,
    }).format(dt);
  } catch {
    return isoTimestamp;
  }
}

/** Formats byte size in KB/MB using Latin numerals. */
export function formatByteSize(bytes: number): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe < 1024) return `${formatLatinNumber(safe, 0)} B`;
  if (safe < 1024 * 1024) return `${formatLatinNumber(safe / 1024, 1)} KB`;
  return `${formatLatinNumber(safe / (1024 * 1024), 2)} MB`;
}
