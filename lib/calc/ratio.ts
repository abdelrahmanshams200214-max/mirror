import type { GoalRow, PeriodRow } from '@/lib/supabase/types';
import {
  type CalcContext,
  EPSILON,
  type ISODate,
  diffDays,
  r4,
} from './date';
import { dayTotal } from './day-total';
import { stageStats } from './stages';
import { unitsMatch } from './units';

export interface GoalRatioResult {
  status: 'ok' | 'no_united_children' | 'no_calculable_stages';
  achieved: number;
  total: number;
  remaining: number;
  exceededBy: number;
  exactRatio: number;
  pct: number | null;
  isCompleted: boolean;
  excludedChildrenCount: number;
}

export interface ChildrenTargetSummary {
  childrenTargetSum: number;
  parentTarget: number;
  unitedCount: number;
  excludedCount: number;
}

export interface PeriodProgressResult {
  goalsCount: number;
  countedGoals: number;
  mixedUnits: boolean;
  unit: string | null;
  achieved: number;
  total: number;
  pct: number | null;
}

/** Returns non-deleted child goals whose measure_type and unit match the parent (§7.9). */
export function unitedChildren(
  ctx: CalcContext,
  parentGoal: GoalRow,
): GoalRow[] {
  return ctx.goals.filter(
    (g) =>
      g.parent_goal_id === parentGoal.id &&
      g.deleted_at === null &&
      unitsMatch(g, parentGoal),
  );
}

/** Counts non-deleted child goals excluded from parent aggregation due to differing measure_type or unit (§7.9, §10.24). */
export function excludedChildrenCount(
  ctx: CalcContext,
  parentGoal: GoalRow,
): number {
  return ctx.goals.filter(
    (g) =>
      g.parent_goal_id === parentGoal.id &&
      g.deleted_at === null &&
      !unitsMatch(g, parentGoal),
  ).length;
}

/** Returns all non-deleted child goals of a parent goal (§7.9). */
export function allChildren(ctx: CalcContext, parentGoal: GoalRow): GoalRow[] {
  return ctx.goals.filter(
    (g) => g.parent_goal_id === parentGoal.id && g.deleted_at === null,
  );
}

/** Returns true if the goal has at least one direct linked action (historical or open) (§7.9, §7.12). */
export function goalHasDirectActions(
  ctx: CalcContext,
  goal: GoalRow,
): boolean {
  return (
    ctx.actionGoalLinks.some((l) => l.goal_id === goal.id) ||
    ctx.actions.some((a) => a.goal_id === goal.id && a.deleted_at === null)
  );
}

/**
 * Sums logs contributed directly to `goal` strictly inside `action_goal_links` windows up to `untilDate` (§7.12, ADR-07 #3).
 * Period dates NEVER clip goal sums (`periods` are organizational only — §3.1, §10.1, ADR-07 #3).
 */
export function ownGoalSum(
  ctx: CalcContext,
  goal: GoalRow,
  untilDate: ISODate = ctx.today,
): number {
  const links = ctx.actionGoalLinks.filter((l) => l.goal_id === goal.id);
  if (links.length === 0) return 0;

  const linksByAction = new Map<string, Array<{ from: ISODate; to: ISODate }>>();
  for (const link of links) {
    const list = linksByAction.get(link.action_id) ?? [];
    const effectiveTo =
      link.to_date !== null && link.to_date < untilDate
        ? link.to_date
        : untilDate;
    if (link.from_date <= effectiveTo) {
      list.push({ from: link.from_date, to: effectiveTo });
    }
    linksByAction.set(link.action_id, list);
  }

  const candidatePairs = new Set<string>();
  for (const log of ctx.logs) {
    if (log.voided || log.deleted_at !== null || log.log_date > untilDate) {
      continue;
    }
    const windows = linksByAction.get(log.action_id);
    if (!windows) continue;
    const inWindow = windows.some(
      (w) => log.log_date >= w.from && log.log_date <= w.to,
    );
    if (inWindow) {
      candidatePairs.add(`${log.action_id}|${log.log_date}`);
    }
  }

  let sum = 0;
  for (const key of candidatePairs) {
    const sep = key.indexOf('|');
    const actionId = key.slice(0, sep);
    const date = key.slice(sep + 1);
    sum += dayTotal(ctx.logs, actionId, date);
  }
  return r4(sum);
}

/**
 * Computes total achieved amount for `goal` up to `untilDate` (§7.2, §7.9, §7.12).
 * - Stages goal: count of completed stages.
 * - Goal with direct actions: sum of own actions only (not combined with children — §7.9).
 * - Parent without direct actions: sum of united children only (§7.9).
 */
export function goalSum(
  ctx: CalcContext,
  goal: GoalRow,
  untilDate: ISODate = ctx.today,
): number {
  if (goal.measure_type === 'stages') {
    return stageStats(ctx.stages, goal.id, untilDate).done;
  }

  if (goalHasDirectActions(ctx, goal)) {
    return ownGoalSum(ctx, goal, untilDate);
  }

  const children = unitedChildren(ctx, goal);
  if (children.length === 0) return 0;

  let sum = 0;
  for (const child of children) {
    sum += goalSum(ctx, child, untilDate);
  }
  return r4(sum);
}

/** Returns the denominator (`T`) for `goal` (§7.1, §7.2, §10.9, ADR-01). */
export function goalTotal(ctx: CalcContext, goal: GoalRow): number {
  if (goal.measure_type === 'stages') {
    return stageStats(ctx.stages, goal.id).total;
  }
  return goal.total_target;
}

/**
 * Computes goal percentage, remaining, overflow, and derived completion state (§3.2, §7.2, §7.3, §7.9, §10.9, §10.24).
 * Uncapped: percentages above 100% are preserved verbatim (NO Math.min).
 */
export function goalRatio(
  ctx: CalcContext,
  goal: GoalRow,
  untilDate: ISODate = ctx.today,
): GoalRatioResult {
  const excluded = excludedChildrenCount(ctx, goal);
  const children = allChildren(ctx, goal);
  const united = unitedChildren(ctx, goal);
  const hasDirect = goalHasDirectActions(ctx, goal);

  if (
    goal.measure_type !== 'stages' &&
    !hasDirect &&
    children.length > 0 &&
    united.length === 0
  ) {
    return {
      status: 'no_united_children',
      achieved: 0,
      total: goal.total_target,
      remaining: goal.total_target,
      exceededBy: 0,
      exactRatio: 0,
      pct: null,
      isCompleted: false,
      excludedChildrenCount: excluded,
    };
  }

  if (goal.measure_type === 'stages') {
    const st = stageStats(ctx.stages, goal.id, untilDate);
    if (!st.hasCalculableStages) {
      return {
        status: 'no_calculable_stages',
        achieved: 0,
        total: 0,
        remaining: 0,
        exceededBy: 0,
        exactRatio: 0,
        pct: null,
        isCompleted: false,
        excludedChildrenCount: excluded,
      };
    }
    const exactRatio = st.done / st.total;
    return {
      status: 'ok',
      achieved: st.done,
      total: st.total,
      remaining: st.remaining,
      exceededBy: st.done > st.total ? st.done - st.total : 0,
      exactRatio,
      pct: Math.max(0, Math.round(exactRatio * 100)),
      isCompleted: exactRatio >= 1 - EPSILON,
      excludedChildrenCount: excluded,
    };
  }

  const achieved = goalSum(ctx, goal, untilDate);
  const total = goalTotal(ctx, goal);
  const exactRatio = total > 0 ? achieved / total : 0;
  const pct = total > 0 ? Math.max(0, Math.round(exactRatio * 100)) : 0;
  const remaining = Math.max(0, r4(total - achieved));
  const exceededBy = achieved > total ? r4(achieved - total) : 0;
  const isCompleted = total > 0 && exactRatio >= 1 - EPSILON;

  return {
    status: 'ok',
    achieved,
    total,
    remaining,
    exceededBy,
    exactRatio,
    pct,
    isCompleted,
    excludedChildrenCount: excluded,
  };
}

/** Convenience wrapper returning integer goal percentage (0 when non-calculable) (§7.2). */
export function goalPct(
  ctx: CalcContext,
  goal: GoalRow,
  untilDate: ISODate = ctx.today,
): number {
  return goalRatio(ctx, goal, untilDate).pct ?? 0;
}

/** Remaining amount (`max(T - A, 0)`) (§7.3). */
export function goalRemaining(ctx: CalcContext, goal: GoalRow): number {
  return goalRatio(ctx, goal).remaining;
}

/**
 * Summarizes united child goal TARGETS (not progress) vs parent target (§7.9):
 * e.g. "أهداف الأبناء: 180 من 600".
 */
export function childrenTargetSummary(
  ctx: CalcContext,
  parentGoal: GoalRow,
): ChildrenTargetSummary {
  const united = unitedChildren(ctx, parentGoal);
  const excluded = excludedChildrenCount(ctx, parentGoal);
  let sum = 0;
  for (const child of united) {
    sum += goalTotal(ctx, child);
  }
  return {
    childrenTargetSum: r4(sum),
    parentTarget: goalTotal(ctx, parentGoal),
    unitedCount: united.length,
    excludedCount: excluded,
  };
}

/**
 * Computes period progress bar as `sum(achieved) ÷ sum(total)` ONLY when active goals share one unit (§5.2 #4).
 * Never averages goal percentages; returns `mixedUnits: true, pct: null` when units differ.
 */
export function periodProgress(
  ctx: CalcContext,
  period: PeriodRow,
): PeriodProgressResult {
  const periodGoals = ctx.goals.filter(
    (g) => g.period_id === period.id && g.deleted_at === null,
  );

  let achieved = 0;
  let total = 0;
  let countedGoals = 0;
  let commonMeasure: string | null = null;
  let commonUnit: string | null = null;
  let mixedUnits = false;

  for (const g of periodGoals) {
    if (g.status !== 'active') continue;
    // Avoid double-counting a parent goal that aggregates its children
    const hasOwn =
      g.measure_type === 'stages' || goalHasDirectActions(ctx, g);
    if (!hasOwn && unitedChildren(ctx, g).length > 0) continue;

    const gTotal = goalTotal(ctx, g);
    if (gTotal <= 0) continue;

    const gAchieved = goalSum(ctx, g);
    achieved += gAchieved;
    total += gTotal;
    countedGoals++;

    const unitNorm = g.unit.trim();
    if (commonMeasure === null) {
      commonMeasure = g.measure_type;
      commonUnit = unitNorm;
    } else if (commonMeasure !== g.measure_type || commonUnit !== unitNorm) {
      mixedUnits = true;
    }
  }

  if (mixedUnits || total <= 0) {
    return {
      goalsCount: periodGoals.length,
      countedGoals,
      mixedUnits,
      unit: mixedUnits ? null : commonUnit,
      achieved: mixedUnits ? 0 : r4(achieved),
      total: mixedUnits ? 0 : r4(total),
      pct: mixedUnits ? null : 0,
    };
  }

  return {
    goalsCount: periodGoals.length,
    countedGoals,
    mixedUnits: false,
    unit: commonUnit,
    achieved: r4(achieved),
    total: r4(total),
    pct: Math.max(0, Math.round((achieved / total) * 100)),
  };
}

/** Days remaining until deadline (`L`), negative when past deadline, null when no deadline (§7.1, §7.4). */
export function timeRemainingDays(
  deadline: ISODate | null,
  today: ISODate,
): number | null {
  if (!deadline) return null;
  return diffDays(today, deadline);
}
