import { isValidIanaTimezone } from '@/lib/calc/date';
import { DEFAULT_TIMEZONE } from './constants';

const FALLBACK_TIMEZONES: readonly string[] = [
  'Africa/Cairo',
  'Africa/Casablanca',
  'Africa/Tunis',
  'Africa/Algiers',
  'Africa/Khartoum',
  'Africa/Tripoli',
  'Africa/Nairobi',
  'Africa/Johannesburg',
  'Asia/Riyadh',
  'Asia/Dubai',
  'Asia/Kuwait',
  'Asia/Qatar',
  'Asia/Bahrain',
  'Asia/Muscat',
  'Asia/Amman',
  'Asia/Beirut',
  'Asia/Damascus',
  'Asia/Baghdad',
  'Asia/Jerusalem',
  'Asia/Gaza',
  'Asia/Aden',
  'Asia/Istanbul',
  'Asia/Karachi',
  'Asia/Kolkata',
  'Asia/Jakarta',
  'Asia/Kuala_Lumpur',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Asia/Seoul',
  'Asia/Shanghai',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Madrid',
  'Europe/Rome',
  'Europe/Amsterdam',
  'Europe/Stockholm',
  'Europe/Athens',
  'Europe/Moscow',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Toronto',
  'America/Sao_Paulo',
  'America/Mexico_City',
  'Australia/Sydney',
  'Pacific/Auckland',
  'UTC',
];

let cachedTimezones: readonly string[] | null = null;

/** Returns the full sorted list of valid IANA timezones via Intl.supportedValuesOf with fallback. */
export function getAllIanaTimezones(): readonly string[] {
  if (cachedTimezones) return cachedTimezones;
  try {
    const intlWithValues = Intl as unknown as {
      supportedValuesOf?: (key: string) => string[];
    };
    if (typeof intlWithValues.supportedValuesOf === 'function') {
      const list = intlWithValues.supportedValuesOf('timeZone');
      if (Array.isArray(list) && list.length > 0) {
        const merged = Array.from(new Set([...list, 'UTC'])).sort((a, b) =>
          a.localeCompare(b),
        );
        cachedTimezones = merged;
        return cachedTimezones;
      }
    }
  } catch {
    // Fallback below
  }
  cachedTimezones = [...FALLBACK_TIMEZONES].sort((a, b) => a.localeCompare(b));
  return cachedTimezones;
}

/** Case-insensitive search over IANA timezones (matches city, region, or spaces/underscores). */
export function searchTimezones(
  query: string,
  all: readonly string[] = getAllIanaTimezones(),
): string[] {
  const norm = query.trim().toLowerCase().replace(/\s+/g, '_');
  if (!norm) return [...all];
  return all.filter((tz) => tz.toLowerCase().includes(norm));
}

/** Detects the browser's current IANA timezone with validation and `Africa/Cairo` fallback. */
export function detectDeviceTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && isValidIanaTimezone(tz)) {
      return tz;
    }
  } catch {
    // Fallback below
  }
  return DEFAULT_TIMEZONE;
}
