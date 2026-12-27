import type { MeasureType } from '@/lib/supabase/types';

export type UnitKey =
  | 'u_hour'
  | 'u_minute'
  | 'u_page'
  | 'u_verse'
  | 'u_course'
  | 'u_book'
  | 'u_day'
  | 'u_lecture'
  | 'u_session'
  | 'u_level'
  | 'u_stage'
  | 'u_time';

const KNOWN_UNIT_ALIASES: ReadonlyArray<readonly [UnitKey, readonly string[]]> = [
  ['u_hour', ['ساعة', 'ساعه', 'ساعات', 'hour', 'hours', 'hr', 'hrs']],
  ['u_minute', ['دقيقة', 'دقيقه', 'دقائق', 'minute', 'minutes', 'min', 'mins']],
  ['u_page', ['صفحة', 'صفحه', 'صفحات', 'page', 'pages']],
  ['u_verse', ['بيت', 'أبيات', 'آية', 'آيه', 'آيات', 'verse', 'verses']],
  ['u_course', ['دورة', 'دوره', 'دورات', 'course', 'courses']],
  ['u_book', ['كتاب', 'كتب', 'book', 'books']],
  ['u_day', ['يوم', 'أيام', 'ايام', 'day', 'days']],
  ['u_lecture', ['محاضرة', 'محاضره', 'محاضرات', 'lecture', 'lectures']],
  ['u_session', ['جلسة', 'جلسه', 'جلسات', 'session', 'sessions']],
  ['u_level', ['مستوى', 'مستويات', 'level', 'levels']],
  ['u_stage', ['مرحلة', 'مرحله', 'مراحل', 'stage', 'stages']],
  ['u_time', ['مرة', 'مره', 'مرات', 'time', 'times']],
];

/** Normalizes free-text unit label for matching (§4.2). */
export function normalizeUnitText(unit: string): string {
  return unit.trim().toLowerCase();
}

/**
 * Derives canonical `unit_key` from user-written unit text, or null for unknown free text (§4.2, §11.5).
 */
export function deriveUnitKey(unit: string): UnitKey | null {
  const norm = normalizeUnitText(unit);
  if (!norm) return null;
  for (const [key, aliases] of KNOWN_UNIT_ALIASES) {
    if (aliases.includes(norm)) return key;
  }
  return null;
}

/**
 * Returns seconds-per-user-unit factor for duration units: 3600 for hours, 60 for minutes, null if unknown (§4.2, §11.5).
 */
export function durationSecondsFactor(
  unitKey: string | null,
  unit?: string,
): number | null {
  const effectiveKey = unitKey ?? (unit ? deriveUnitKey(unit) : null);
  if (effectiveKey === 'u_hour') return 3600;
  if (effectiveKey === 'u_minute') return 60;
  return null;
}

/**
 * Converts canonical DB quantity into user display/weight units (ADR-14 #1, §4.2, §11.5).
 * Duration is stored in seconds (hour = 3600s, minute = 60s), while `points_weight` is per user unit.
 */
export function toUserUnits(
  value: number,
  measureType: MeasureType,
  unitKey: string | null,
  unit?: string,
): number {
  if (!Number.isFinite(value)) return 0;
  if (measureType !== 'duration') return value;
  const factor = durationSecondsFactor(unitKey, unit);
  if (factor === null) return value;
  return value / factor;
}

/**
 * Converts user-unit quantity into canonical DB storage units (seconds for duration) (§4.2, §11.5).
 */
export function toCanonicalUnits(
  value: number,
  measureType: MeasureType,
  unitKey: string | null,
  unit?: string,
): number {
  if (!Number.isFinite(value)) return 0;
  if (measureType !== 'duration') return value;
  const factor = durationSecondsFactor(unitKey, unit);
  if (factor === null) return value;
  return value * factor;
}

/** Checks whether two entities share identical measure_type and unit text (§3.3, §7.9, §10.21). */
export function unitsMatch(
  a: { measure_type: MeasureType; unit: string },
  b: { measure_type: MeasureType; unit: string },
): boolean {
  return (
    a.measure_type === b.measure_type &&
    a.unit.trim() === b.unit.trim()
  );
}
