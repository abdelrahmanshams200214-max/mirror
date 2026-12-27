import type {
  ActionTargetRow,
  GoalRow,
  GoalWeekSnapshotRow,
  WeekSnapshotRow,
  WeekTargetRow,
} from '@/lib/supabase/types';
import { type CalcContext, type ISODate, weekEndOf } from './date';

/** Returns true if the 7-day week starting at `weekStart` has fully ended before `today` (§7.6). */
export function isWeekClosed(weekStart: ISODate, today: ISODate): boolean {
  return weekEndOf(weekStart) < today;
}

/** Finds frozen `week_targets` snapshot row for `(actionId, weekStart)` (§7.6). */
export function getWeekTargetSnap(
  ctx: CalcContext,
  actionId: string,
  weekStart: ISODate,
): WeekTargetRow | null {
  return (
    ctx.weekTargets.find(
      (wt) => wt.action_id === actionId && wt.week_start === weekStart,
    ) ?? null
  );
}

/** Finds frozen `week_snapshots` row for `weekStart` (§7.6, §12.5). */
export function getWeekSnap(
  ctx: CalcContext,
  weekStart: ISODate,
): WeekSnapshotRow | null {
  return ctx.weekSnapshots.find((ws) => ws.week_start === weekStart) ?? null;
}

/** Finds frozen `goal_week_snapshots` row for `(goalId, weekStart)` (§7.6, §11.2). */
export function getGoalWeekSnap(
  ctx: CalcContext,
  goalId: string,
  weekStart: ISODate,
): GoalWeekSnapshotRow | null {
  return (
    ctx.goalWeekSnapshots.find(
      (gws) => gws.goal_id === goalId && gws.week_start === weekStart,
    ) ?? null
  );
}

/**
 * Resolves the live effective `action_targets` row for `actionId` in `weekStart` (§3.3, §7.6).
 * Effective row is the latest `effective_from <= min(weekEnd, today)`, falling back to earliest row.
 */
export function resolveActionTargetLive(
  ctx: CalcContext,
  actionId: string,
  weekStart: ISODate,
): ActionTargetRow | null {
  const rows = ctx.actionTargets
    .filter((t) => t.action_id === actionId)
    .slice()
    .sort((a, b) =>
      a.effective_from < b.effective_from
        ? -1
        : a.effective_from > b.effective_from
          ? 1
          : 0,
    );

  if (rows.length === 0) return null;

  const end = weekEndOf(weekStart);
  const cutoff = end > ctx.today ? ctx.today : end;

  let chosen: ActionTargetRow | null = null;
  for (const row of rows) {
    if (row.effective_from <= cutoff) {
      chosen = row;
    } else {
      break;
    }
  }
  return chosen ?? rows[0] ?? null;
}

/**
 * Resolves original weekly target following §7.6 precedence:
 * 1) Closed week snapshot (`week_targets.original_target`)
 * 2) Dated `action_targets` effective for that week
 */
export function resolveActionTarget(
  ctx: CalcContext,
  actionId: string,
  weekStart: ISODate,
): number {
  if (isWeekClosed(weekStart, ctx.today)) {
    const snap = getWeekTargetSnap(ctx, actionId, weekStart);
    if (snap) return snap.original_target;
  }
  return resolveActionTargetLive(ctx, actionId, weekStart)?.weekly_target ?? 0;
}

/**
 * Resolves points weight following §7.6 precedence:
 * 1) Closed week snapshot (`week_targets.weight_snapshot`)
 * 2) Dated `action_targets.points_weight` effective for that week
 */
export function resolveWeekWeight(
  ctx: CalcContext,
  actionId: string,
  weekStart: ISODate,
): number {
  if (isWeekClosed(weekStart, ctx.today)) {
    const snap = getWeekTargetSnap(ctx, actionId, weekStart);
    if (snap && snap.weight_snapshot !== null) {
      return snap.weight_snapshot;
    }
  }
  return resolveActionTargetLive(ctx, actionId, weekStart)?.points_weight ?? 1;
}

/**
 * Resolves a goal's total target for a historical week (§7.6, §11.2):
 * Closed `goal_week_snapshots.total_target` takes precedence over current `goal.total_target`.
 */
export function resolveWeekGoalTotal(
  ctx: CalcContext,
  goal: GoalRow,
  weekStart: ISODate,
): number {
  if (isWeekClosed(weekStart, ctx.today)) {
    const snap = getGoalWeekSnap(ctx, goal.id, weekStart);
    if (snap) return snap.total_target;
  }
  return goal.total_target;
}
