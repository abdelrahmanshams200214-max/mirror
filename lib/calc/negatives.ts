import type { NegativeHabitRow } from '@/lib/supabase/types';
import {
  type CalcContext,
  type ISODate,
  addDays,
  diffDays,
  localDateInTimezone,
  r2,
  weekEndOf,
} from './date';
import { getWeekSnap, isWeekClosed } from './snap';

export interface CleanStreakResult {
  streak: number;
  recordedDays: number;
  totalDays: number;
}

/**
 * Computes total negative-habit deduction for a week (§12.5, §7.6).
 * - Closed week with `week_snapshots` returns frozen `deduction`.
 * - Open/unsnapshotted week sums `weight_applied` across live occurrences (`occurred === true`).
 *   Rest and justified days do NOT exempt negative occurrences (§12.9).
 */
export function weekDeduction(ctx: CalcContext, weekStart: ISODate): number {
  if (isWeekClosed(weekStart, ctx.today)) {
    const snap = getWeekSnap(ctx, weekStart);
    if (snap) return r2(snap.deduction);
  }

  const end = weekEndOf(weekStart);
  let sum = 0;
  for (const occ of ctx.negativeOccurrences) {
    if (occ.deleted_at !== null || !occ.occurred) continue;
    if (occ.log_date >= weekStart && occ.log_date <= end) {
      sum += occ.weight_applied;
    }
  }
  return r2(sum);
}

/**
 * Computes consecutive clean days and recording coverage for a single negative habit (§12.6, ADR-07 #6).
 * - Any occurrence (`occurred === true`) breaks the clean streak regardless of reason.
 * - Recording coverage counts explicit `occurred` (`true` or `false`) entries across the habit's active span.
 */
export function cleanStreak(
  ctx: CalcContext,
  habit: NegativeHabitRow,
): CleanStreakResult {
  const byDate = new Map<ISODate, boolean>();
  let earliestDate: ISODate = localDateInTimezone(
    new Date(habit.created_at),
    ctx.timezone,
  );

  for (const occ of ctx.negativeOccurrences) {
    if (occ.negative_id !== habit.id || occ.deleted_at !== null) continue;
    if (occ.log_date > ctx.today) continue;
    byDate.set(occ.log_date, occ.occurred);
    if (occ.log_date < earliestDate) {
      earliestDate = occ.log_date;
    }
  }

  const totalDays =
    earliestDate <= ctx.today ? diffDays(earliestDate, ctx.today) + 1 : 0;

  let recordedDays = 0;
  for (const d of byDate.keys()) {
    if (d >= earliestDate && d <= ctx.today) {
      recordedDays++;
    }
  }

  let streak = 0;
  let cursor = ctx.today;
  let guard = 0;
  while (cursor >= earliestDate && guard++ < 3650) {
    if (byDate.get(cursor) === true) break;
    streak++;
    cursor = addDays(cursor, -1);
  }

  return {
    streak,
    recordedDays,
    totalDays,
  };
}
