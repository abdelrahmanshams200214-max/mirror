import type { ActionRow } from '@/lib/supabase/types';
import {
  type CalcContext,
  EPSILON,
  type ISODate,
  addDays,
  diffDays,
  weekEndOf,
  weekStartOf,
} from './date';
import { dayTotal } from './day-total';
import {
  adjustedTarget,
  dailyQuota,
  expectedDaysInWeek,
  isActionExcluded,
  isDueRaw,
  isJustifiedDay,
  isRestDay,
} from './expected-days';
import { actionWeekAmount } from './points';
import { resolveActionTarget } from './snap';

export interface CycleRegularityResult {
  achieved: number;
  elapsed: number;
  pct: number | null;
}

export type HabitStreakResult =
  | { kind: 'days'; current: number; longest: number }
  | { kind: 'weeks'; current: number; longest: number }
  | { kind: 'cycles'; pct: number | null; achieved: number; elapsed: number };

export interface BestStreaksByKind {
  days: number | null;
  weeks: number | null;
  cycles: number | null;
}

function isDayMet(ctx: CalcContext, action: ActionRow, date: ISODate): boolean {
  const ws = weekStartOf(date, ctx.weekStart);
  const quota = dailyQuota(ctx, action, ws);
  if (quota <= EPSILON) return false;
  return dayTotal(ctx.logs, action.id, date) >= quota - EPSILON;
}

/**
 * Consecutive achieved due days for `daily` and `specific_days` actions (§7.8 #1, §3.5, §10.25).
 * - Rest, justified (all 5 reasons), and action-excluded days neither break nor increment the streak.
 * - Today does not break the streak if not yet met (walks back from yesterday).
 */
export function dayStreak(ctx: CalcContext, action: ActionRow): number {
  let cursor = ctx.today;
  if (
    !isDueRaw(action, cursor) ||
    isRestDay(ctx, cursor) ||
    isJustifiedDay(ctx, cursor) ||
    isActionExcluded(ctx, action, cursor) ||
    !isDayMet(ctx, action, cursor)
  ) {
    cursor = addDays(cursor, -1);
  }

  let streak = 0;
  let guard = 0;
  while (cursor >= action.starts_on && guard++ < 3650) {
    if (
      isRestDay(ctx, cursor) ||
      isJustifiedDay(ctx, cursor) ||
      isActionExcluded(ctx, action, cursor)
    ) {
      cursor = addDays(cursor, -1);
      continue;
    }
    if (!isDueRaw(action, cursor)) {
      cursor = addDays(cursor, -1);
      continue;
    }
    if (!isDayMet(ctx, action, cursor)) break;
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/** Longest historical consecutive day streak from `action.starts_on` to `ctx.today` (§7.8). */
export function longestDayStreak(ctx: CalcContext, action: ActionRow): number {
  if (action.starts_on > ctx.today) return 0;
  let best = 0;
  let current = 0;
  const span = Math.min(3650, diffDays(action.starts_on, ctx.today));

  for (let i = 0; i <= span; i++) {
    const d = addDays(action.starts_on, i);
    if (
      isRestDay(ctx, d) ||
      isJustifiedDay(ctx, d) ||
      isActionExcluded(ctx, action, d) ||
      !isDueRaw(action, d)
    ) {
      continue;
    }
    if (isDayMet(ctx, action, d)) {
      current++;
      if (current > best) best = current;
    } else {
      current = 0;
    }
  }
  return best;
}

/**
 * Consecutive achieved weeks for `weekly_count` actions (§7.8 #2).
 * - Week is achieved when weekly logged amount >= `adjustedTarget - EPSILON`.
 * - Open current week increments if already achieved, and does not break the streak if not yet complete.
 * - All-rest/zero-available weeks (`adjustedTarget <= EPSILON`) are skipped without breaking.
 */
export function weekStreak(ctx: CalcContext, action: ActionRow): number {
  let ws = weekStartOf(ctx.today, ctx.weekStart);
  let streak = 0;

  const currentAdj = adjustedTarget(ctx, action, ws);
  if (
    currentAdj > EPSILON &&
    actionWeekAmount(ctx, action.id, ws) >= currentAdj - EPSILON
  ) {
    streak++;
  }

  ws = addDays(ws, -7);
  let guard = 0;
  while (guard++ < 520) {
    const we = weekEndOf(ws);
    if (action.starts_on > we) break;
    if (expectedDaysInWeek(action, ws) === 0) {
      ws = addDays(ws, -7);
      continue;
    }
    const adj = adjustedTarget(ctx, action, ws);
    if (adj <= EPSILON) {
      // All-rest/justified/excluded week is skipped without breaking (§7.8 #2)
      ws = addDays(ws, -7);
      continue;
    }
    if (actionWeekAmount(ctx, action.id, ws) >= adj - EPSILON) {
      streak++;
      ws = addDays(ws, -7);
    } else {
      break;
    }
  }
  return streak;
}

/** Longest historical consecutive week streak for a `weekly_count` action (§7.8). */
export function longestWeekStreak(ctx: CalcContext, action: ActionRow): number {
  if (action.starts_on > ctx.today) return 0;
  let ws = weekStartOf(action.starts_on, ctx.weekStart);
  const lastWs = weekStartOf(ctx.today, ctx.weekStart);
  let best = 0;
  let current = 0;
  let guard = 0;

  while (ws <= lastWs && guard++ < 520) {
    const adj = adjustedTarget(ctx, action, ws);
    if (adj <= EPSILON) {
      ws = addDays(ws, 7);
      continue;
    }
    if (actionWeekAmount(ctx, action.id, ws) >= adj - EPSILON) {
      current++;
      if (current > best) best = current;
    } else if (ws < lastWs) {
      current = 0;
    }
    ws = addDays(ws, 7);
  }
  return best;
}

/**
 * Cycle regularity percentage across ALL completed elapsed cycles from `interval_anchor` to `today` (§7.8 #3, ADR-14 #3).
 * - Cycle of length `k` is achieved if total logged amount in the cycle >= `(weekly_target × k / 7) - EPSILON`.
 * - Cycles where every day is rest, justified, or action-excluded are skipped.
 */
export function cycleRegularity(
  ctx: CalcContext,
  action: ActionRow,
): CycleRegularityResult {
  const k = Math.max(2, Math.round(action.interval_days ?? 2));
  const anchor = action.interval_anchor ?? action.starts_on;
  const totalElapsedDays = diffDays(anchor, ctx.today);
  const completedCycles = Math.floor(totalElapsedDays / k);

  if (completedCycles <= 0) {
    return { achieved: 0, elapsed: 0, pct: null };
  }

  let achieved = 0;
  let elapsed = 0;

  for (let i = 0; i < completedCycles; i++) {
    const cycleStart = addDays(anchor, i * k);
    let allExempt = true;
    let cycleSum = 0;

    for (let j = 0; j < k; j++) {
      const d = addDays(cycleStart, j);
      if (
        !isRestDay(ctx, d) &&
        !isJustifiedDay(ctx, d) &&
        !isActionExcluded(ctx, action, d)
      ) {
        allExempt = false;
      }
      cycleSum += dayTotal(ctx.logs, action.id, d);
    }

    if (allExempt) continue;

    const ws = weekStartOf(cycleStart, ctx.weekStart);
    const weeklyTarget = resolveActionTarget(ctx, action.id, ws);
    if (weeklyTarget <= EPSILON) continue;

    elapsed++;
    const needed = (weeklyTarget * k) / 7;
    if (cycleSum >= needed - EPSILON) {
      achieved++;
    }
  }

  return {
    achieved,
    elapsed,
    pct: elapsed > 0 ? Math.round((achieved / elapsed) * 100) : null,
  };
}

/** Dispatches to the exact streak metric for an action's recurrence type without cross-converting (§7.8). */
export function habitStreak(
  ctx: CalcContext,
  action: ActionRow,
): HabitStreakResult {
  if (action.recurrence === 'weekly_count') {
    return {
      kind: 'weeks',
      current: weekStreak(ctx, action),
      longest: longestWeekStreak(ctx, action),
    };
  }
  if (action.recurrence === 'interval_days') {
    const cyc = cycleRegularity(ctx, action);
    return {
      kind: 'cycles',
      pct: cyc.pct,
      achieved: cyc.achieved,
      elapsed: cyc.elapsed,
    };
  }
  return {
    kind: 'days',
    current: dayStreak(ctx, action),
    longest: longestDayStreak(ctx, action),
  };
}

/**
 * Returns the three strictly separated headline streak metrics for Today's header (§5.1, §7.8, ADR-08).
 * Returns `null` for any category where the user has zero active actions so the UI hides unused slots.
 */
export function bestStreaksByKind(ctx: CalcContext): BestStreaksByKind {
  let days: number | null = null;
  let weeks: number | null = null;
  let cycles: number | null = null;

  for (const action of ctx.actions) {
    if (action.deleted_at !== null || action.is_paused || action.is_archived) {
      continue;
    }
    const s = habitStreak(ctx, action);
    if (s.kind === 'days') {
      days = days === null ? s.current : Math.max(days, s.current);
    } else if (s.kind === 'weeks') {
      weeks = weeks === null ? s.current : Math.max(weeks, s.current);
    } else if (s.pct !== null) {
      cycles = cycles === null ? s.pct : Math.max(cycles, s.pct);
    }
  }

  return { days, weeks, cycles };
}
