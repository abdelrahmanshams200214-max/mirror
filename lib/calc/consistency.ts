import type { ActionRow } from '@/lib/supabase/types';
import {
  type CalcContext,
  EPSILON,
  type ISODate,
  addDays,
  enumerateDates,
  weekDates,
  weekEndOf,
  weekStartOf,
} from './date';
import { dayTotal } from './day-total';
import {
  availableDaysInWeek,
  dailyQuota,
  isActionExcluded,
  isDueRaw,
  isJustifiedDay,
  isRestDay,
} from './expected-days';
import { resolveWeekWeight } from './snap';

export type DayCompletionStatus = 'met' | 'partial' | 'none';

export interface ActionConsistencyRow {
  actionId: string;
  name: string;
  kind: 'days' | 'weeks';
  ratio: number | null;
  expected: number;
  achieved: number;
  weight: number;
}

export interface ConsistencyDetailResult {
  pct: number | null;
  rows: ActionConsistencyRow[];
  from: ISODate;
  to: ISODate;
}

/**
 * Evaluates a single day's completion status against full daily quota (§5.1, §7.7).
 * A day counts as `met` ONLY when logged quantity reaches full `dailyQuota` (partial is not met).
 */
export function dayStatus(
  ctx: CalcContext,
  action: ActionRow,
  date: ISODate,
): DayCompletionStatus {
  const ws = weekStartOf(date, ctx.weekStart);
  const quota = dailyQuota(ctx, action, ws);
  const logged = dayTotal(ctx.logs, action.id, date);
  if (quota <= EPSILON) return 'none';
  if (logged >= quota - EPSILON) return 'met';
  if (logged > EPSILON) return 'partial';
  return 'none';
}

/**
 * Computes consistency for a single action across `[fromDate, toDate]` (§7.7, ADR-07 #2, ADR-14 #2).
 * - `weekly_count`: evaluated per full week inside range as `min(1, achievedDays / effectiveTimesPerWeek)`,
 *   where `effectiveTimesPerWeek = times_per_week × available_days / 7` (weeks with `available_days = 0` excluded).
 * - `daily`, `specific_days`, `interval_days`: `metDays ÷ expectedDays`, excluding rest, all 5 justified reasons,
 *   action exceptions, and days before `action.starts_on`.
 */
export function actionConsistency(
  ctx: CalcContext,
  action: ActionRow,
  fromDate: ISODate,
  toDate: ISODate,
): ActionConsistencyRow | null {
  if (action.deleted_at !== null || action.is_paused || action.is_archived) {
    return null;
  }

  const weight = resolveWeekWeight(
    ctx,
    action.id,
    weekStartOf(toDate, ctx.weekStart),
  );

  if (action.recurrence === 'weekly_count') {
    const requiredTimes = Math.max(1, action.times_per_week ?? 1);
    let ratioSum = 0;
    let evaluatedWeeks = 0;
    let totalAchievedDays = 0;

    let ws = weekStartOf(fromDate, ctx.weekStart);
    if (ws < fromDate) {
      ws = addDays(ws, 7);
    }

    while (ws <= toDate) {
      const we = weekEndOf(ws);
      if (we <= toDate && action.starts_on <= we) {
        const avail = availableDaysInWeek(ctx, action, ws);
        if (avail > 0) {
          const effectiveTimes = (requiredTimes * avail) / 7;
          let achievedDays = 0;
          for (const d of weekDates(ws)) {
            if (d < action.starts_on) continue;
            if (
              isRestDay(ctx, d) ||
              isJustifiedDay(ctx, d) ||
              isActionExcluded(ctx, action, d)
            ) {
              continue;
            }
            if (dayTotal(ctx.logs, action.id, d) > EPSILON) {
              achievedDays++;
            }
          }
          ratioSum += Math.min(1, achievedDays / effectiveTimes);
          totalAchievedDays += achievedDays;
          evaluatedWeeks++;
        }
      }
      ws = addDays(ws, 7);
    }

    return {
      actionId: action.id,
      name: action.name,
      kind: 'weeks',
      ratio: evaluatedWeeks > 0 ? ratioSum / evaluatedWeeks : null,
      expected: evaluatedWeeks,
      achieved: totalAchievedDays,
      weight,
    };
  }

  let expected = 0;
  let achieved = 0;
  for (const d of enumerateDates(fromDate, toDate)) {
    if (!isDueRaw(action, d)) continue;
    if (isRestDay(ctx, d) || isJustifiedDay(ctx, d)) continue;
    if (isActionExcluded(ctx, action, d)) continue;
    expected++;
    if (dayStatus(ctx, action, d) === 'met') {
      achieved++;
    }
  }

  return {
    actionId: action.id,
    name: action.name,
    kind: 'days',
    ratio: expected > 0 ? achieved / expected : null,
    expected,
    achieved,
    weight,
  };
}

/**
 * Computes weighted average consistency across all active actions over the last 30 days (default) (§7.7).
 * Returns `pct: null` when denominator is zero ("لا توقع في هذه المدة").
 */
export function consistencyDetail(
  ctx: CalcContext,
  fromDate: ISODate = addDays(ctx.today, -29),
  toDate: ISODate = ctx.today,
): ConsistencyDetailResult {
  const rows: ActionConsistencyRow[] = [];
  let weightedSum = 0;
  let weightSum = 0;

  for (const action of ctx.actions) {
    const row = actionConsistency(ctx, action, fromDate, toDate);
    if (!row || row.ratio === null) continue;
    rows.push(row);
    weightedSum += row.ratio * row.weight;
    weightSum += row.weight;
  }

  if (rows.length === 0) {
    return { pct: null, rows, from: fromDate, to: toDate };
  }

  const pct =
    weightSum > EPSILON
      ? Math.round((weightedSum / weightSum) * 100)
      : Math.round(
          (rows.reduce((acc, r) => acc + (r.ratio ?? 0), 0) / rows.length) *
            100,
        );

  return { pct, rows, from: fromDate, to: toDate };
}

/** Convenience wrapper returning overall integer consistency percentage or null (§7.7). */
export function consistencyValue(
  ctx: CalcContext,
  fromDate?: ISODate,
  toDate?: ISODate,
): number | null {
  return consistencyDetail(ctx, fromDate, toDate).pct;
}
