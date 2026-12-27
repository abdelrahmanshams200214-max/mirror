import type { ActionRow } from '@/lib/supabase/types';
import {
  type CalcContext,
  EPSILON,
  type ISODate,
  addDays,
  weekStartOf,
} from './date';
import {
  adjustedTarget,
  availableDaysInWeek,
  expectedDaysInWeek,
} from './expected-days';
import { actionWeekAmount } from './points';

export interface StalledEvaluation {
  isStalled: boolean;
  weeksChecked: ISODate[];
  latestTarget: number;
}

/**
 * Evaluates the struggling-habit prompt condition (§8.3):
 * - Action is active (not paused, not archived, not deleted).
 * - Shown at most ONCE per action (`stalled_ack_on === null`).
 * - Existed from the beginning of the 3rd completed week back (never triggers in week 1 or mid-week creation).
 * - In each of the 3 consecutive completed weeks, had real expected/available days and achieved `< 50%` of its target.
 */
export function evaluateStalled(
  ctx: CalcContext,
  action: ActionRow,
): StalledEvaluation {
  if (
    action.deleted_at !== null ||
    action.is_paused ||
    action.is_archived ||
    action.stalled_ack_on !== null
  ) {
    return { isStalled: false, weeksChecked: [], latestTarget: 0 };
  }

  const currentWeekStart = weekStartOf(ctx.today, ctx.weekStart);
  const weeks: ISODate[] = [
    addDays(currentWeekStart, -7),
    addDays(currentWeekStart, -14),
    addDays(currentWeekStart, -21),
  ];

  // Must have existed across all 3 completed weeks (not created mid-week of the 3rd week — §8.3)
  const earliestWeek = weeks[2];
  if (!earliestWeek || action.starts_on > earliestWeek) {
    return { isStalled: false, weeksChecked: weeks, latestTarget: 0 };
  }

  let latestTarget = 0;
  for (let i = 0; i < weeks.length; i++) {
    const ws = weeks[i];
    if (!ws) return { isStalled: false, weeksChecked: weeks, latestTarget: 0 };
    if (expectedDaysInWeek(action, ws) <= 0) {
      return { isStalled: false, weeksChecked: weeks, latestTarget: 0 };
    }
    if (availableDaysInWeek(ctx, action, ws) <= 0) {
      return { isStalled: false, weeksChecked: weeks, latestTarget: 0 };
    }
    const target = adjustedTarget(ctx, action, ws);
    if (target <= EPSILON) {
      return { isStalled: false, weeksChecked: weeks, latestTarget: 0 };
    }
    const achieved = actionWeekAmount(ctx, action.id, ws);
    if (achieved >= target * 0.5 - EPSILON) {
      return { isStalled: false, weeksChecked: weeks, latestTarget: 0 };
    }
    if (i === 0) latestTarget = target;
  }

  return { isStalled: true, weeksChecked: weeks, latestTarget };
}

/** Boolean helper for struggling-habit prompt eligibility (§8.3). */
export function isStalled(ctx: CalcContext, action: ActionRow): boolean {
  return evaluateStalled(ctx, action).isStalled;
}

/** Lists all currently stalled actions ordered by manual `sort_order` (§8.3). */
export function stalledActions(ctx: CalcContext): ActionRow[] {
  return ctx.actions
    .filter((a) => isStalled(ctx, a))
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order);
}
