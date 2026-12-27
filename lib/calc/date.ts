import type {
  ActionExceptionRow,
  ActionGoalLinkRow,
  ActionRow,
  ActionTargetRow,
  DayMarkRow,
  GoalRow,
  GoalWeekSnapshotRow,
  LogRow,
  NegativeHabitRow,
  NegativeOccurrenceRow,
  PeriodRow,
  StageItemRow,
  WeekSnapshotRow,
  WeekTargetRow,
} from '@/lib/supabase/types';

/** Local ISO date string in YYYY-MM-DD format (§7.10). */
export type ISODate = string;

/** Decimal tolerance matching 4-decimal quantity precision (ADR-14 #4, §4.2). */
export const EPSILON = 1e-4;

/** Pure immutable input context passed to all lib/calc functions (§11.1). */
export interface CalcContext {
  today: ISODate;
  timezone: string;
  weekStart: number;
  restWeekday: number | null;
  showRate: boolean;
  periods: readonly PeriodRow[];
  goals: readonly GoalRow[];
  stages: readonly StageItemRow[];
  actions: readonly ActionRow[];
  actionGoalLinks: readonly ActionGoalLinkRow[];
  actionTargets: readonly ActionTargetRow[];
  logs: readonly LogRow[];
  weekTargets: readonly WeekTargetRow[];
  weekSnapshots: readonly WeekSnapshotRow[];
  goalWeekSnapshots: readonly GoalWeekSnapshotRow[];
  dayMarks: readonly DayMarkRow[];
  actionExceptions: readonly ActionExceptionRow[];
  negativeHabits: readonly NegativeHabitRow[];
  negativeOccurrences: readonly NegativeOccurrenceRow[];
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

/** Rounds points, adjusted quotas, weights, and display rates to 2 decimals (§4.2, §7.6). */
export function r2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Rounds quantities and ledger sums to 4 decimals (§4.2, §11.5). */
export function r4(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 10_000) / 10_000;
}

/** Validates YYYY-MM-DD calendar date format (§7.10). */
export function isIsoDate(value: string): boolean {
  const m = ISO_DATE_RE.exec(value);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === mo - 1 &&
    dt.getUTCDate() === d
  );
}

/** Validates an IANA timezone identifier via Intl.DateTimeFormat (§7.10, §10.7). */
export function isValidIanaTimezone(timeZone: string): boolean {
  if (!timeZone || typeof timeZone !== 'string') return false;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

/**
 * Converts an explicit instant (Date or epoch ms) into YYYY-MM-DD in an explicit IANA timezone (§7.10, §10.7).
 * Never slices UTC ISO timestamps.
 */
export function localDateInTimezone(
  instant: Date | number,
  timeZone: string,
): ISODate {
  const dateObj = typeof instant === 'number' ? new Date(instant) : instant;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(dateObj);

  let year = '';
  let month = '';
  let day = '';
  for (const part of parts) {
    if (part.type === 'year') year = part.value;
    else if (part.type === 'month') month = part.value;
    else if (part.type === 'day') day = part.value;
  }
  return `${year}-${month}-${day}`;
}

function toUtcEpochDay(iso: ISODate): number {
  const m = ISO_DATE_RE.exec(iso);
  if (!m) {
    throw new Error(`Invalid ISO date: ${iso}`);
  }
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function fromUtcEpochDay(ms: number): ISODate {
  const dt = new Date(ms);
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Adds signed integer days to a local ISO date without DST drift (§7.10). */
export function addDays(iso: ISODate, deltaDays: number): ISODate {
  return fromUtcEpochDay(toUtcEpochDay(iso) + deltaDays * MS_PER_DAY);
}

/** Signed calendar day difference (toIso - fromIso) (§7.1, §7.5). */
export function diffDays(fromIso: ISODate, toIso: ISODate): number {
  return Math.round((toUtcEpochDay(toIso) - toUtcEpochDay(fromIso)) / MS_PER_DAY);
}

/** Day of week 0 (Sunday) .. 6 (Saturday) for a local ISO date (§3.3, §7.6). */
export function dayOfWeek(iso: ISODate): number {
  return new Date(toUtcEpochDay(iso)).getUTCDay();
}

/** Returns the start date of the week containing `iso` for a given `weekStart` (0..6, default 6 Saturday) (§7.6). */
export function weekStartOf(iso: ISODate, weekStart = 6): ISODate {
  const dow = dayOfWeek(iso);
  const offset = (dow - weekStart + 7) % 7;
  return addDays(iso, -offset);
}

/** Returns the inclusive last day (7th day) of a week starting at `weekStartIso` (§7.6). */
export function weekEndOf(weekStartIso: ISODate): ISODate {
  return addDays(weekStartIso, 6);
}

/** Returns all 7 ISO dates of a week starting at `weekStartIso` (§7.6). */
export function weekDates(weekStartIso: ISODate): ISODate[] {
  return [
    weekStartIso,
    addDays(weekStartIso, 1),
    addDays(weekStartIso, 2),
    addDays(weekStartIso, 3),
    addDays(weekStartIso, 4),
    addDays(weekStartIso, 5),
    addDays(weekStartIso, 6),
  ];
}

/** Enumerates inclusive ISO dates from `fromIso` through `toIso` (§7.7, §8.4). */
export function enumerateDates(fromIso: ISODate, toIso: ISODate): ISODate[] {
  if (fromIso > toIso) return [];
  const total = diffDays(fromIso, toIso);
  const out: ISODate[] = [];
  for (let i = 0; i <= total; i++) {
    out.push(addDays(fromIso, i));
  }
  return out;
}
