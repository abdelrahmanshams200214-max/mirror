import type { ActionRow } from '@/lib/supabase/types';
import {
  type CalcContext,
  EPSILON,
  type ISODate,
  r2,
  r4,
  weekDates,
  weekEndOf,
} from './date';
import { dayTotal } from './day-total';
import { adjustedTarget } from './expected-days';
import { weekDeduction } from './negatives';
import {
  getWeekTargetSnap,
  isWeekClosed,
  resolveWeekWeight,
} from './snap';
import { toUserUnits } from './units';

export interface WeekScoreResult {
  earned: number;
  deduction: number;
  net: number;
  target: number;
  pct: number;
  excessDeduction: number;
}

/** Sums canonical quantities logged for `actionId` across the 7 days of `weekStart` (§3.4, §7.6). */
export function actionWeekAmount(
  ctx: CalcContext,
  actionId: string,
  weekStart: ISODate,
): number {
  let sum = 0;
  for (const d of weekDates(weekStart)) {
    sum += dayTotal(ctx.logs, actionId, d);
  }
  return r4(sum);
}

/**
 * Computes weekly earned points for a single action (`userUnits × weight`, uncapped — §7.6, ADR-14 #1).
 * Never caps at quota (zero Math.min).
 */
export function actionWeekPoints(
  ctx: CalcContext,
  action: ActionRow,
  weekStart: ISODate,
): number {
  const rawQty = actionWeekAmount(ctx, action.id, weekStart);
  const userQty = toUserUnits(
    rawQty,
    action.measure_type,
    action.unit_key,
    action.unit,
  );
  const weight = resolveWeekWeight(ctx, action.id, weekStart);
  return r2(userQty * weight);
}

/**
 * Computes raw earned action points for `weekStart` BEFORE negative-habit deductions (§5.4, §7.6, ADR-07 #5, ADR-14 #5).
 * - Closed week with `week_targets` snapshots uses snapshotted actions & weights.
 * - Open week includes all active actions (even logs recorded on non-due days); paused/archived actions are excluded.
 */
export function weekPoints(ctx: CalcContext, weekStart: ISODate): number {
  const closed = isWeekClosed(weekStart, ctx.today);
  const end = weekEndOf(weekStart);
  const snapsForWeek = closed
    ? ctx.weekTargets.filter((wt) => wt.week_start === weekStart)
    : [];

  if (closed && snapsForWeek.length > 0) {
    const actionById = new Map(ctx.actions.map((a) => [a.id, a]));
    let total = 0;
    for (const snap of snapsForWeek) {
      const action = actionById.get(snap.action_id);
      if (!action) continue;
      const rawQty = actionWeekAmount(ctx, action.id, weekStart);
      const userQty = toUserUnits(
        rawQty,
        action.measure_type,
        action.unit_key,
        action.unit,
      );
      const weight =
        snap.weight_snapshot !== null
          ? snap.weight_snapshot
          : resolveWeekWeight(ctx, action.id, weekStart);
      total += userQty * weight;
    }
    return r2(total);
  }

  let total = 0;
  for (const action of ctx.actions) {
    if (action.deleted_at !== null || action.is_paused || action.is_archived) {
      continue;
    }
    if (action.starts_on > end) continue;
    const rawQty = actionWeekAmount(ctx, action.id, weekStart);
    if (rawQty <= EPSILON) continue;
    const userQty = toUserUnits(
      rawQty,
      action.measure_type,
      action.unit_key,
      action.unit,
    );
    const weight = resolveWeekWeight(ctx, action.id, weekStart);
    total += userQty * weight;
  }
  return r2(total);
}

/**
 * Computes required target points for `weekStart` (`sum(toUserUnits(adjusted_target) × weight)`) (§7.6, ADR-14 #1, ADR-14 #5).
 */
export function weekTargetPoints(ctx: CalcContext, weekStart: ISODate): number {
  const closed = isWeekClosed(weekStart, ctx.today);
  const end = weekEndOf(weekStart);
  const snapsForWeek = closed
    ? ctx.weekTargets.filter((wt) => wt.week_start === weekStart)
    : [];

  if (closed && snapsForWeek.length > 0) {
    const actionById = new Map(ctx.actions.map((a) => [a.id, a]));
    let total = 0;
    for (const snap of snapsForWeek) {
      if (snap.required_points !== null) {
        total += snap.required_points;
        continue;
      }
      const action = actionById.get(snap.action_id);
      if (!action || snap.adjusted_target <= EPSILON) continue;
      const adjUser = toUserUnits(
        snap.adjusted_target,
        action.measure_type,
        action.unit_key,
        action.unit,
      );
      const weight =
        snap.weight_snapshot !== null
          ? snap.weight_snapshot
          : resolveWeekWeight(ctx, action.id, weekStart);
      total += adjUser * weight;
    }
    return r2(total);
  }

  let total = 0;
  for (const action of ctx.actions) {
    if (action.deleted_at !== null || action.is_paused || action.is_archived) {
      continue;
    }
    if (action.starts_on > end) continue;
    const adj = adjustedTarget(ctx, action, weekStart);
    if (adj <= EPSILON) continue;
    const adjUser = toUserUnits(
      adj,
      action.measure_type,
      action.unit_key,
      action.unit,
    );
    const weight = resolveWeekWeight(ctx, action.id, weekStart);
    total += adjUser * weight;
  }
  return r2(total);
}

/**
 * Computes full weekly score breakdown (`earned − deduction = net`, floored at 0) and NET uncapped percentage (§7.6, §12.5, ADR-07 #5).
 * Percentages above 100% (e.g., 118% or 125%) are displayed verbatim (NO Math.min).
 */
export function weekScore(
  ctx: CalcContext,
  weekStart: ISODate,
): WeekScoreResult {
  const earned = weekPoints(ctx, weekStart);
  const deduction = weekDeduction(ctx, weekStart);
  const net = Math.max(0, r2(earned - deduction));
  const excessDeduction = deduction > earned ? r2(deduction - earned) : 0;
  const target = weekTargetPoints(ctx, weekStart);
  const pct =
    target > EPSILON ? Math.max(0, Math.round((net / target) * 100)) : 0;

  return {
    earned,
    deduction,
    net,
    target,
    pct,
    excessDeduction,
  };
}

/** Returns NET weekly percentage after negative deductions, uncapped (§5.4, §7.6, §12.5, ADR-07 #5). */
export function weekPct(ctx: CalcContext, weekStart: ISODate): number {
  return weekScore(ctx, weekStart).pct;
}

/** Computes raw earned points on a single day across active actions (`toUserUnits × weight`) (§7.6, ADR-14 #1). */
export function dayPoints(
  ctx: CalcContext,
  date: ISODate,
  weekStart: ISODate,
): number {
  let sum = 0;
  for (const action of ctx.actions) {
    if (action.deleted_at !== null || action.is_paused || action.is_archived) {
      continue;
    }
    const qty = dayTotal(ctx.logs, action.id, date);
    if (qty <= EPSILON) continue;
    const userQty = toUserUnits(
      qty,
      action.measure_type,
      action.unit_key,
      action.unit,
    );
    const snap = isWeekClosed(weekStart, ctx.today)
      ? getWeekTargetSnap(ctx, action.id, weekStart)
      : null;
    const weight =
      snap && snap.weight_snapshot !== null
        ? snap.weight_snapshot
        : resolveWeekWeight(ctx, action.id, weekStart);
    sum += userQty * weight;
  }
  return r2(sum);
}
