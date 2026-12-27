import type { GoalRow } from '@/lib/supabase/types';
import {
  type CalcContext,
  EPSILON,
  type ISODate,
  addDays,
  diffDays,
  r2,
  r4,
} from './date';
import { dayTotal } from './day-total';
import {
  goalHasDirectActions,
  goalRatio,
  unitedChildren,
} from './ratio';
import { toUserUnits } from './units';

export interface GoalRateResult {
  state: 'ok' | 'young' | 'nodata' | 'done' | 'no_deadline' | 'no_actions';
  achieved: number;
  remaining: number;
  elapsedDays: number;
  firstLogDate: ISODate | null;
  /** Canonical daily rate (seconds/day for duration, count/day for count, stages/day for stages). */
  ratePerDay: number | null;
  /** Display daily rate in user units (hours/day or minutes/day for duration) rounded to 2 decimals (ADR-14 #1, §7.5). */
  rateUserUnitsPerDay: number | null;
  daysNeeded: number | null;
  etaDate: ISODate | null;
  /** Hiding rate in Settings hides display only; calculation stays ready (§7.5). */
  hiddenBySetting: boolean;
}

/**
 * Finds the earliest log date contributing to `goal` within `action_goal_links` windows (§7.1, §7.5).
 */
export function goalFirstLogDate(
  ctx: CalcContext,
  goal: GoalRow,
): ISODate | null {
  let first: ISODate | null = null;

  if (goal.measure_type === 'stages') {
    for (const s of ctx.stages) {
      if (
        s.goal_id === goal.id &&
        s.deleted_at === null &&
        s.status === 'done' &&
        s.completed_on !== null &&
        s.completed_on <= ctx.today
      ) {
        if (first === null || s.completed_on < first) {
          first = s.completed_on;
        }
      }
    }
    return first;
  }

  const targetGoals: GoalRow[] = goalHasDirectActions(ctx, goal)
    ? [goal]
    : unitedChildren(ctx, goal);

  for (const g of targetGoals) {
    const links = ctx.actionGoalLinks.filter((l) => l.goal_id === g.id);
    for (const log of ctx.logs) {
      if (log.voided || log.deleted_at !== null || log.log_date > ctx.today) {
        continue;
      }
      const matchesLink = links.some((l) => {
        if (l.action_id !== log.action_id) return false;
        const to = l.to_date ?? ctx.today;
        return log.log_date >= l.from_date && log.log_date <= to;
      });
      if (!matchesLink) continue;
      if (dayTotal(ctx.logs, log.action_id, log.log_date) > EPSILON) {
        if (first === null || log.log_date < first) {
          first = log.log_date;
        }
      }
    }
  }

  return first;
}

/**
 * Computes arrival rate as an explicit division from first log date (never rolling 28-day window) (§7.5, ADR-14 #1).
 * - Hides rate (no substitute number) when `elapsedDays < 7` (`state: 'young'`).
 * - Includes rest and justified days in `elapsedDays` because calendar time passes (§7.5).
 */
export function goalRate(ctx: CalcContext, goal: GoalRow): GoalRateResult {
  const hiddenBySetting = !ctx.showRate;
  const ratio = goalRatio(ctx, goal);

  if (!goal.deadline) {
    return {
      state: 'no_deadline',
      achieved: ratio.achieved,
      remaining: ratio.remaining,
      elapsedDays: 0,
      firstLogDate: null,
      ratePerDay: null,
      rateUserUnitsPerDay: null,
      daysNeeded: null,
      etaDate: null,
      hiddenBySetting,
    };
  }

  const hasActions =
    goal.measure_type === 'stages'
      ? ratio.status === 'ok' && ratio.total > 0
      : goalHasDirectActions(ctx, goal) || unitedChildren(ctx, goal).length > 0;

  if (!hasActions || ratio.status !== 'ok' || ratio.total <= EPSILON) {
    return {
      state: 'no_actions',
      achieved: ratio.achieved,
      remaining: ratio.remaining,
      elapsedDays: 0,
      firstLogDate: null,
      ratePerDay: null,
      rateUserUnitsPerDay: null,
      daysNeeded: null,
      etaDate: null,
      hiddenBySetting,
    };
  }

  if (ratio.remaining <= EPSILON) {
    return {
      state: 'done',
      achieved: ratio.achieved,
      remaining: 0,
      elapsedDays: 0,
      firstLogDate: goalFirstLogDate(ctx, goal),
      ratePerDay: null,
      rateUserUnitsPerDay: null,
      daysNeeded: 0,
      etaDate: ctx.today,
      hiddenBySetting,
    };
  }

  const first = goalFirstLogDate(ctx, goal);
  if (!first || ratio.achieved <= EPSILON) {
    return {
      state: 'nodata',
      achieved: 0,
      remaining: ratio.remaining,
      elapsedDays: 0,
      firstLogDate: null,
      ratePerDay: null,
      rateUserUnitsPerDay: null,
      daysNeeded: null,
      etaDate: null,
      hiddenBySetting,
    };
  }

  const elapsedDays = Math.max(1, diffDays(first, ctx.today) + 1);
  if (elapsedDays < 7) {
    return {
      state: 'young',
      achieved: ratio.achieved,
      remaining: ratio.remaining,
      elapsedDays,
      firstLogDate: first,
      ratePerDay: null,
      rateUserUnitsPerDay: null,
      daysNeeded: null,
      etaDate: null,
      hiddenBySetting,
    };
  }

  const rateCanonical = ratio.achieved / elapsedDays;
  const rateUserUnitsPerDay = r2(
    toUserUnits(rateCanonical, goal.measure_type, goal.unit_key, goal.unit),
  );
  const daysNeeded = Math.ceil(ratio.remaining / rateCanonical);
  const etaDate = addDays(ctx.today, daysNeeded);

  return {
    state: 'ok',
    achieved: ratio.achieved,
    remaining: ratio.remaining,
    elapsedDays,
    firstLogDate: first,
    ratePerDay: r4(rateCanonical),
    rateUserUnitsPerDay,
    daysNeeded,
    etaDate,
    hiddenBySetting,
  };
}
