import type { ActionRow } from '@/lib/supabase/types';
import {
  type CalcContext,
  type ISODate,
  dayOfWeek,
  diffDays,
  r2,
  r4,
  weekDates,
} from './date';
import {
  getWeekTargetSnap,
  isWeekClosed,
  resolveActionTargetLive,
} from './snap';
import { toCanonicalUnits, toUserUnits } from './units';

/** Returns the active day mark for `date`, if any (§3.5). */
export function dayMarkOf(ctx: CalcContext, date: ISODate) {
  return (
    ctx.dayMarks.find((m) => m.day_date === date && m.deleted_at === null) ??
    null
  );
}

/**
 * Returns true if `date` is a justified interruption day (§3.5, §8.4, ADR-07 #2).
 * All five reasons (`travel`, `illness`, `busy`, `other`, `none`) count as justified.
 */
export function isJustifiedDay(ctx: CalcContext, date: ISODate): boolean {
  const mark = dayMarkOf(ctx, date);
  return mark !== null && mark.kind === 'justified';
}

/**
 * Returns true if `date` is a rest day via explicit `day_marks` (`kind='rest'`)
 * or weekly `restWeekday` setting, unless overridden by a `justified` mark (§3.5).
 */
export function isRestDay(ctx: CalcContext, date: ISODate): boolean {
  const mark = dayMarkOf(ctx, date);
  if (mark !== null) {
    return mark.kind === 'rest';
  }
  return ctx.restWeekday !== null && dayOfWeek(date) === ctx.restWeekday;
}

/**
 * Returns true if `action` has a per-action exception covering `date` (§3.5, §10.25).
 * Exceptions starting before `action.starts_on` are clipped to `action.starts_on`.
 */
export function isActionExcluded(
  ctx: CalcContext,
  action: ActionRow,
  date: ISODate,
): boolean {
  if (date < action.starts_on) return false;
  return ctx.actionExceptions.some((ex) => {
    if (ex.action_id !== action.id || ex.deleted_at !== null) return false;
    const effectiveFrom =
      ex.from_date < action.starts_on ? action.starts_on : ex.from_date;
    return date >= effectiveFrom && date <= ex.to_date;
  });
}

/**
 * Checks whether an action's recurrence rule expects `date` before rest/justified/exception filtering (§7.6, §10.15).
 */
export function isDueRaw(action: ActionRow, date: ISODate): boolean {
  if (action.deleted_at !== null || action.is_paused || action.is_archived) {
    return false;
  }
  if (date < action.starts_on) return false;

  switch (action.recurrence) {
    case 'daily':
    case 'weekly_count':
      return true;
    case 'specific_days':
      return (action.days_of_week ?? []).includes(dayOfWeek(date));
    case 'interval_days': {
      const k = Math.max(2, Math.round(action.interval_days ?? 2));
      const anchor = action.interval_anchor ?? action.starts_on;
      const d = diffDays(anchor, date);
      return d >= 0 && d % k === 0;
    }
  }
}

/** Checks whether an action is actively due on `date` after rest, justified, and exception checks (§5.1, §7.6). */
export function isDueOn(
  ctx: CalcContext,
  action: ActionRow,
  date: ISODate,
): boolean {
  if (!isDueRaw(action, date)) return false;
  if (isRestDay(ctx, date) || isJustifiedDay(ctx, date)) return false;
  if (isActionExcluded(ctx, action, date)) return false;
  return true;
}

/**
 * Counts expected days for `action` within `weekStart` based on its recurrence rule (§7.6, §10.14, §10.15).
 * For `weekly_count` and `daily`, expected days is 7 (or remaining days from `starts_on` so mid-week actions keep full quota).
 */
export function expectedDaysInWeek(
  action: ActionRow,
  weekStart: ISODate,
): number {
  let count = 0;
  for (const d of weekDates(weekStart)) {
    if (isDueRaw(action, d)) count++;
  }
  return count;
}

/**
 * Counts available days in `weekStart` = expected days minus rest, justified, and action-exception days,
 * with overlapping exemptions counted once (no double deduction) (§7.6, §10.25).
 */
export function availableDaysInWeek(
  ctx: CalcContext,
  action: ActionRow,
  weekStart: ISODate,
): number {
  let count = 0;
  for (const d of weekDates(weekStart)) {
    if (!isDueRaw(action, d)) continue;
    if (isRestDay(ctx, d) || isJustifiedDay(ctx, d)) continue;
    if (isActionExcluded(ctx, action, d)) continue;
    count++;
  }
  return count;
}

/**
 * Computes the adjusted weekly target in canonical DB units (§7.6, ADR-14 #1, ADR-14 #2).
 * - Closed week with `week_targets` snapshot returns frozen `adjusted_target`.
 * - Open/unsnapshotted week: `original_target × (available / expected)`, rounded to 2 decimals in user units.
 * - Zero available days yields 0 (action excluded from week denominator, streak unbroken).
 */
export function adjustedTarget(
  ctx: CalcContext,
  action: ActionRow,
  weekStart: ISODate,
): number {
  if (isWeekClosed(weekStart, ctx.today)) {
    const snap = getWeekTargetSnap(ctx, action.id, weekStart);
    if (snap) return snap.adjusted_target;
  }

  const targetRow = resolveActionTargetLive(ctx, action.id, weekStart);
  if (!targetRow || targetRow.weekly_target <= 0) return 0;

  const expected = expectedDaysInWeek(action, weekStart);
  if (expected <= 0) return 0;

  const available = availableDaysInWeek(ctx, action, weekStart);
  if (available <= 0) return 0;
  if (available >= expected) return targetRow.weekly_target;

  const origInUserUnits = toUserUnits(
    targetRow.weekly_target,
    action.measure_type,
    action.unit_key,
    action.unit,
  );
  const adjustedUserUnits = r2((origInUserUnits * available) / expected);
  return r4(
    toCanonicalUnits(
      adjustedUserUnits,
      action.measure_type,
      action.unit_key,
      action.unit,
    ),
  );
}

/**
 * Daily quota for an action in `weekStart`: `adjusted_target ÷ available_days` (§5.1, §7.6, §7.7).
 * Basis for marking a day as "met" in consistency and day streaks.
 */
export function dailyQuota(
  ctx: CalcContext,
  action: ActionRow,
  weekStart: ISODate,
): number {
  const available = availableDaysInWeek(ctx, action, weekStart);
  if (available <= 0) return 0;
  return r4(adjustedTarget(ctx, action, weekStart) / available);
}
