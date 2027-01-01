import {
  Calc,
  EPSILON,
  addDays,
  dayOfWeek,
  isIsoDate,
  r2,
  toUserUnits,
  weekDates,
  weekEndOf,
  weekStartOf,
  type CalcContext,
  type GoalRatioResult,
  type ISODate,
  type WeekScoreResult,
} from '@/lib/calc';
import {
  clampBarWidth,
  formatLatinNumber,
  formatPercent,
  formatShortDate,
} from '@/lib/i18n/format';
import type { AppLocale } from '@/lib/i18n/routing';
import type {
  ActionRow,
  DayMarkReason,
  DayMarkRow,
  GoalRow,
  MeasureType,
  NegativeReason,
  PeriodRow,
} from '@/lib/supabase/types';

/* -------------------------------------------------------------------------- */
/*  Progress Range Resolution (§5.4 #1)                                       */
/* -------------------------------------------------------------------------- */

export type ProgressRangeKey =
  | 'this_week'
  | 'last_week'
  | 'last_4_weeks'
  | 'current_period';

export interface ResolvedProgressRange {
  key: ProgressRangeKey;
  effectiveKey: ProgressRangeKey;
  from: ISODate;
  to: ISODate;
  weekStarts: ISODate[];
  periodName: string | null;
  hasActivePeriod: boolean;
  fellBackToThisWeek: boolean;
}

function findActivePeriodForToday(ctx: CalcContext): PeriodRow | null {
  const candidates = ctx.periods
    .filter(
      (p) =>
        p.deleted_at === null &&
        !p.is_archived &&
        p.starts_on <= ctx.today &&
        p.ends_on >= ctx.today,
    )
    .sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  return candidates[0] ?? null;
}

function enumerateWeekStarts(
  fromDate: ISODate,
  toDate: ISODate,
  weekStartDay: number,
): ISODate[] {
  if (fromDate > toDate) return [];
  const first = weekStartOf(fromDate, weekStartDay);
  const last = weekStartOf(toDate, weekStartDay);
  const out: ISODate[] = [];
  let cursor = first;
  let guard = 0;
  while (cursor <= last && guard++ < 520) {
    out.push(cursor);
    cursor = addDays(cursor, 7);
  }
  return out;
}

/**
 * Resolves a progress screen range key into concrete ISO dates and week starts (§5.4 #1).
 * Safely falls back to `this_week` if `current_period` is selected while no active period covers today.
 */
export function resolveProgressRange(
  ctx: CalcContext,
  rangeKey: ProgressRangeKey,
): ResolvedProgressRange {
  const currentWs = weekStartOf(ctx.today, ctx.weekStart);
  const activePeriod = findActivePeriodForToday(ctx);

  if (rangeKey === 'last_week') {
    const ws = addDays(currentWs, -7);
    return {
      key: rangeKey,
      effectiveKey: 'last_week',
      from: ws,
      to: weekEndOf(ws),
      weekStarts: [ws],
      periodName: activePeriod?.name ?? null,
      hasActivePeriod: activePeriod !== null,
      fellBackToThisWeek: false,
    };
  }

  if (rangeKey === 'last_4_weeks') {
    const firstWs = addDays(currentWs, -21);
    return {
      key: rangeKey,
      effectiveKey: 'last_4_weeks',
      from: firstWs,
      to: weekEndOf(currentWs),
      weekStarts: [
        firstWs,
        addDays(firstWs, 7),
        addDays(firstWs, 14),
        currentWs,
      ],
      periodName: activePeriod?.name ?? null,
      hasActivePeriod: activePeriod !== null,
      fellBackToThisWeek: false,
    };
  }

  if (rangeKey === 'current_period') {
    if (activePeriod) {
      const upper =
        activePeriod.ends_on < ctx.today ? activePeriod.ends_on : ctx.today;
      const weekStarts = enumerateWeekStarts(
        activePeriod.starts_on,
        upper,
        ctx.weekStart,
      );
      return {
        key: rangeKey,
        effectiveKey: 'current_period',
        from: activePeriod.starts_on,
        to: activePeriod.ends_on,
        weekStarts: weekStarts.length > 0 ? weekStarts : [currentWs],
        periodName: activePeriod.name,
        hasActivePeriod: true,
        fellBackToThisWeek: false,
      };
    }

    return {
      key: rangeKey,
      effectiveKey: 'this_week',
      from: currentWs,
      to: weekEndOf(currentWs),
      weekStarts: [currentWs],
      periodName: null,
      hasActivePeriod: false,
      fellBackToThisWeek: true,
    };
  }

  return {
    key: 'this_week',
    effectiveKey: 'this_week',
    from: currentWs,
    to: weekEndOf(currentWs),
    weekStarts: [currentWs],
    periodName: activePeriod?.name ?? null,
    hasActivePeriod: activePeriod !== null,
    fellBackToThisWeek: false,
  };
}

/* -------------------------------------------------------------------------- */
/*  Shared Snapshot & Completion Helpers                                      */
/* -------------------------------------------------------------------------- */

function isWeekFrozen(ctx: CalcContext, weekStart: ISODate): boolean {
  if (!Calc.snap.closed(weekStart, ctx.today)) return false;
  return (
    Calc.snap.week(ctx, weekStart) !== null ||
    ctx.weekTargets.some((wt) => wt.week_start === weekStart)
  );
}

function countWeekActionCompletions(
  ctx: CalcContext,
  weekStart: ISODate,
): { completedActionsCount: number; totalActionsCount: number } {
  const closed = Calc.snap.closed(weekStart, ctx.today);
  const weekEnd = weekEndOf(weekStart);
  const snapsForWeek = closed
    ? ctx.weekTargets.filter((wt) => wt.week_start === weekStart)
    : [];

  if (closed && snapsForWeek.length > 0) {
    const actionById = new Map(ctx.actions.map((a) => [a.id, a]));
    let totalActionsCount = 0;
    let completedActionsCount = 0;

    for (const snap of snapsForWeek) {
      const action = actionById.get(snap.action_id);
      if (!action) continue;
      if (snap.adjusted_target <= EPSILON) continue;
      totalActionsCount += 1;
      const logged = Calc.points.actionWeekAmount(ctx, action.id, weekStart);
      if (logged >= snap.adjusted_target - EPSILON) {
        completedActionsCount += 1;
      }
    }
    return { completedActionsCount, totalActionsCount };
  }

  let totalActionsCount = 0;
  let completedActionsCount = 0;

  for (const action of ctx.actions) {
    if (action.deleted_at !== null || action.is_paused || action.is_archived) {
      continue;
    }
    if (action.starts_on > weekEnd) continue;
    const adj = Calc.expectedDays.adjustedTarget(ctx, action, weekStart);
    if (adj <= EPSILON) continue;
    totalActionsCount += 1;
    const logged = Calc.points.actionWeekAmount(ctx, action.id, weekStart);
    if (logged >= adj - EPSILON) {
      completedActionsCount += 1;
    }
  }

  return { completedActionsCount, totalActionsCount };
}

function buildContextAtDate(ctx: CalcContext, cutoffDate: ISODate): CalcContext {
  const filteredLogs = ctx.logs.filter(
    (l) => !l.voided && l.deleted_at === null && l.log_date <= cutoffDate,
  );
  const filteredStages = ctx.stages.map((s) => {
    if (
      s.status === 'done' &&
      (s.completed_on === null || s.completed_on > cutoffDate)
    ) {
      return { ...s, status: 'active' as const, completed_on: null };
    }
    return s;
  });
  return {
    ...ctx,
    today: cutoffDate,
    logs: filteredLogs,
    stages: filteredStages,
  };
}

function formatIsoWeekdayShort(isoDate: ISODate, locale: AppLocale): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const utcMidday = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0),
  );
  const intlLocale = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  return new Intl.DateTimeFormat(intlLocale, {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(utcMidday);
}

/* -------------------------------------------------------------------------- */
/*  Progress Screen View Model (§5.4 #1–#6, §7.6–§7.8, §12.5)                 */
/* -------------------------------------------------------------------------- */

export interface ProgressPointsVM {
  earned: number;
  deduction: number;
  net: number;
  target: number;
  pct: number;
  barWidth: number;
  excessDeduction: number;
  isClosed: boolean;
  isFrozen: boolean;
  weekCount: number;
}

export interface EightWeekRowVM {
  weekStart: ISODate;
  weekEnd: ISODate;
  startLabel: string;
  endLabel: string;
  earned: number;
  deduction: number;
  net: number;
  target: number;
  netPct: number;
  completedActionsCount: number;
  totalActionsCount: number;
  isClosed: boolean;
  isFrozen: boolean;
}

export interface ConsistencyActionVM {
  actionId: string;
  name: string;
  kind: 'days' | 'weeks';
  pct: number | null;
  barWidth: number;
  achieved: number;
  expected: number;
  weight: number;
}

export interface ProgressConsistencyVM {
  pct: number | null;
  barWidth: number;
  from: ISODate;
  to: ISODate;
  fromLabel: string;
  toLabel: string;
  rows: ConsistencyActionVM[];
}

export interface ProgressDayWeekStreakItemVM {
  actionId: string;
  name: string;
  current: number;
  longest: number;
}

export interface ProgressCycleStreakItemVM {
  actionId: string;
  name: string;
  pct: number | null;
  achieved: number;
  elapsed: number;
}

export interface ProgressStreaksVM {
  days: {
    hasActions: boolean;
    currentBest: number;
    longestBest: number;
    items: ProgressDayWeekStreakItemVM[];
  };
  weeks: {
    hasActions: boolean;
    currentBest: number;
    longestBest: number;
    items: ProgressDayWeekStreakItemVM[];
  };
  cycles: {
    hasActions: boolean;
    bestPct: number | null;
    items: ProgressCycleStreakItemVM[];
  };
  hasAny: boolean;
}

export interface ProgressGoalDeltaVM {
  goalId: string;
  name: string;
  unit: string;
  measureType: MeasureType;
  status: GoalRatioResult['status'];
  startPct: number | null;
  currentPct: number | null;
  deltaPct: number | null;
  deltaPctSign: 'pos' | 'neg' | 'zero' | null;
  deltaPctLabel: string | null;
  startValue: number;
  currentValue: number;
  deltaValue: number;
  deltaValueSign: 'pos' | 'neg' | 'zero';
  deltaValueLabel: string;
  totalTarget: number;
  currentBarWidth: number;
  isCompleted: boolean;
}

export interface ProgressWeekDayBarVM {
  date: ISODate;
  weekdayIndex: number;
  earnedPoints: number;
  barHeightPct: number;
  isToday: boolean;
  isFuture: boolean;
  hasActivity: boolean;
}

export interface ProgressNegativeStreakItemVM {
  habitId: string;
  name: string;
  currentStreak: number;
  recordedDays: number;
  totalDays: number;
}

export interface ProgressViewModel {
  range: ResolvedProgressRange;
  rangeStartLabel: string;
  rangeEndLabel: string;
  heroWeekStart: ISODate;
  heroWeekDayBars: ProgressWeekDayBarVM[];
  points: ProgressPointsVM;
  eightWeeks: EightWeekRowVM[];
  consistency: ProgressConsistencyVM;
  streaks: ProgressStreaksVM;
  negativeStreaks: ProgressNegativeStreakItemVM[];
  goals: ProgressGoalDeltaVM[];
}

/**
 * Builds the complete pure view model for Tab 5 (`/progress`) delegating strictly to `lib/calc/*`.
 * Preserves uncapped percentages across single-week and multi-week ranges (no `Math.min` cap).
 */
export function buildProgressViewModel(
  ctx: CalcContext,
  rangeKey: ProgressRangeKey,
  locale: AppLocale,
): ProgressViewModel {
  const range = resolveProgressRange(ctx, rangeKey);
  const currentWs = weekStartOf(ctx.today, ctx.weekStart);

  // 1. Points section (§5.4 #3, §12.5)
  let points: ProgressPointsVM;
  if (range.weekStarts.length === 1) {
    const ws = range.weekStarts[0]!;
    const score = Calc.points.score(ctx, ws);
    const closed = Calc.snap.closed(ws, ctx.today);
    points = {
      earned: score.earned,
      deduction: score.deduction,
      net: score.net,
      target: score.target,
      pct: score.pct,
      barWidth: clampBarWidth(score.pct),
      excessDeduction: score.excessDeduction,
      isClosed: closed,
      isFrozen: isWeekFrozen(ctx, ws),
      weekCount: 1,
    };
  } else {
    let earned = 0;
    let deduction = 0;
    let net = 0;
    let target = 0;
    let excessDeduction = 0;

    for (const ws of range.weekStarts) {
      const score = Calc.points.score(ctx, ws);
      earned = r2(earned + score.earned);
      deduction = r2(deduction + score.deduction);
      net = r2(net + score.net);
      target = r2(target + score.target);
      excessDeduction = r2(excessDeduction + score.excessDeduction);
    }

    const pct =
      target > EPSILON ? Math.max(0, Math.round((net / target) * 100)) : 0;

    points = {
      earned,
      deduction,
      net,
      target,
      pct,
      barWidth: clampBarWidth(pct),
      excessDeduction,
      isClosed: false,
      isFrozen: false,
      weekCount: range.weekStarts.length,
    };
  }

  // 2. 8-Week Numeric Table (newest first; Points = raw earned, Pct = net after deduction) (§5.4 #3)
  const eightWeeks: EightWeekRowVM[] = [];
  for (let i = 0; i < 8; i++) {
    const ws = addDays(currentWs, -7 * i);
    const we = weekEndOf(ws);
    const score = Calc.points.score(ctx, ws);
    const counts = countWeekActionCompletions(ctx, ws);
    const closed = Calc.snap.closed(ws, ctx.today);
    eightWeeks.push({
      weekStart: ws,
      weekEnd: we,
      startLabel: formatShortDate(ws, locale),
      endLabel: formatShortDate(we, locale),
      earned: score.earned,
      deduction: score.deduction,
      net: score.net,
      target: score.target,
      netPct: score.pct,
      completedActionsCount: counts.completedActionsCount,
      totalActionsCount: counts.totalActionsCount,
      isClosed: closed,
      isFrozen: isWeekFrozen(ctx, ws),
    });
  }

  // 3. 30-Day Weighted Consistency (§5.4 #4–#5, §7.7)
  const consistencyRaw = Calc.consistency.detail(ctx);
  const consistencyRows: ConsistencyActionVM[] = consistencyRaw.rows
    .map((r) => {
      const pct = r.ratio !== null ? Math.round(r.ratio * 100) : null;
      return {
        actionId: r.actionId,
        name: r.name,
        kind: r.kind,
        pct,
        barWidth: clampBarWidth(pct),
        achieved: r.achieved,
        expected: r.expected,
        weight: r.weight,
      };
    })
    .sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));

  const consistency: ProgressConsistencyVM = {
    pct: consistencyRaw.pct,
    barWidth: clampBarWidth(consistencyRaw.pct),
    from: consistencyRaw.from,
    to: consistencyRaw.to,
    fromLabel: formatShortDate(consistencyRaw.from, locale),
    toLabel: formatShortDate(consistencyRaw.to, locale),
    rows: consistencyRows,
  };

  // 4. Three Separate Streaks + Longest Historical (§5.4 #2, §7.8)
  const activeActions = ctx.actions
    .filter((a) => a.deleted_at === null && !a.is_paused && !a.is_archived)
    .sort(
      (a, b) =>
        a.sort_order - b.sort_order ||
        a.created_at.localeCompare(b.created_at),
    );

  const dayItems: ProgressDayWeekStreakItemVM[] = [];
  const weekItems: ProgressDayWeekStreakItemVM[] = [];
  const cycleItems: ProgressCycleStreakItemVM[] = [];

  for (const action of activeActions) {
    const res = Calc.streak.habit(ctx, action);
    if (res.kind === 'days') {
      dayItems.push({
        actionId: action.id,
        name: action.name,
        current: res.current,
        longest: res.longest,
      });
    } else if (res.kind === 'weeks') {
      weekItems.push({
        actionId: action.id,
        name: action.name,
        current: res.current,
        longest: res.longest,
      });
    } else {
      cycleItems.push({
        actionId: action.id,
        name: action.name,
        pct: res.pct,
        achieved: res.achieved,
        elapsed: res.elapsed,
      });
    }
  }

  let dayCurrentBest = 0;
  let dayLongestBest = 0;
  for (const item of dayItems) {
    if (item.current > dayCurrentBest) dayCurrentBest = item.current;
    if (item.longest > dayLongestBest) dayLongestBest = item.longest;
  }

  let weekCurrentBest = 0;
  let weekLongestBest = 0;
  for (const item of weekItems) {
    if (item.current > weekCurrentBest) weekCurrentBest = item.current;
    if (item.longest > weekLongestBest) weekLongestBest = item.longest;
  }

  let cycleBestPct: number | null = null;
  for (const item of cycleItems) {
    if (item.pct === null) continue;
    cycleBestPct =
      cycleBestPct === null ? item.pct : Math.max(cycleBestPct, item.pct);
  }

  const streaks: ProgressStreaksVM = {
    days: {
      hasActions: dayItems.length > 0,
      currentBest: dayCurrentBest,
      longestBest: dayLongestBest,
      items: dayItems,
    },
    weeks: {
      hasActions: weekItems.length > 0,
      currentBest: weekCurrentBest,
      longestBest: weekLongestBest,
      items: weekItems,
    },
    cycles: {
      hasActions: cycleItems.length > 0,
      bestPct: cycleBestPct,
      items: cycleItems,
    },
    hasAny: dayItems.length > 0 || weekItems.length > 0 || cycleItems.length > 0,
  };

  // 5. Goal Progress Deltas Over Selected Range (§5.4 #6)
  const startCutoff = addDays(range.from, -1);
  const endCutoff = range.to < ctx.today ? range.to : ctx.today;
  const startCtx = buildContextAtDate(ctx, startCutoff);
  const endCtx = buildContextAtDate(ctx, endCutoff);

  const activeGoals: GoalRow[] = ctx.goals
    .filter((g) => g.deleted_at === null && g.status === 'active')
    .sort((a, b) => {
      if (a.is_favorite !== b.is_favorite) return a.is_favorite ? -1 : 1;
      return a.sort_order - b.sort_order;
    });

  const goals: ProgressGoalDeltaVM[] = activeGoals.map((goal) => {
    const startRatio = Calc.ratio.detail(startCtx, goal, startCutoff);
    const endRatio = Calc.ratio.detail(endCtx, goal, endCutoff);

    const startValue = r2(
      toUserUnits(
        startRatio.achieved,
        goal.measure_type,
        goal.unit_key,
        goal.unit,
      ),
    );
    const currentValue = r2(
      toUserUnits(
        endRatio.achieved,
        goal.measure_type,
        goal.unit_key,
        goal.unit,
      ),
    );
    const totalTarget = r2(
      toUserUnits(
        endRatio.total,
        goal.measure_type,
        goal.unit_key,
        goal.unit,
      ),
    );
    const deltaValue = r2(currentValue - startValue);
    const deltaPct =
      startRatio.pct !== null && endRatio.pct !== null
        ? endRatio.pct - startRatio.pct
        : null;

    const deltaPctSign: ProgressGoalDeltaVM['deltaPctSign'] =
      deltaPct === null
        ? null
        : deltaPct > 0
          ? 'pos'
          : deltaPct < 0
            ? 'neg'
            : 'zero';
    const deltaPctLabel =
      deltaPct === null
        ? null
        : deltaPct > 0
          ? `+${formatPercent(deltaPct)}`
          : deltaPct < 0
            ? `−${formatPercent(Math.abs(deltaPct))}`
            : formatPercent(0);

    const deltaValueSign: ProgressGoalDeltaVM['deltaValueSign'] =
      deltaValue > EPSILON ? 'pos' : deltaValue < -EPSILON ? 'neg' : 'zero';
    const deltaValueLabel =
      deltaValue > EPSILON
        ? `+${formatLatinNumber(deltaValue, 2)}`
        : deltaValue < -EPSILON
          ? `−${formatLatinNumber(Math.abs(deltaValue), 2)}`
          : formatLatinNumber(0, 0);

    return {
      goalId: goal.id,
      name: goal.name,
      unit: goal.unit,
      measureType: goal.measure_type,
      status: endRatio.status,
      startPct: startRatio.pct,
      currentPct: endRatio.pct,
      deltaPct,
      deltaPctSign,
      deltaPctLabel,
      startValue,
      currentValue,
      deltaValue,
      deltaValueSign,
      deltaValueLabel,
      totalTarget,
      currentBarWidth: clampBarWidth(endRatio.pct),
      isCompleted: endRatio.isCompleted,
    };
  });

  const heroWeekStart =
    range.effectiveKey === 'last_week' ? range.weekStarts[0]! : currentWs;
  const heroRawDays = weekDates(heroWeekStart).map((d) => ({
    date: d,
    weekdayIndex: dayOfWeek(d),
    earnedPoints: Calc.points.day(ctx, d, heroWeekStart),
    isToday: d === ctx.today,
    isFuture: d > ctx.today,
  }));
  const maxHeroDayPoints = heroRawDays.reduce(
    (max, item) => (item.earnedPoints > max ? item.earnedPoints : max),
    0,
  );
  const heroWeekDayBars: ProgressWeekDayBarVM[] = heroRawDays.map((item) => {
    const hasActivity = item.earnedPoints > EPSILON;
    const rawPct =
      hasActivity && maxHeroDayPoints > EPSILON
        ? Math.round((item.earnedPoints / maxHeroDayPoints) * 100)
        : 0;
    const barHeightPct = hasActivity
      ? Math.min(100, Math.max(8, rawPct))
      : 0;
    return {
      ...item,
      barHeightPct,
      hasActivity,
    };
  });

  const negativeStreaks: ProgressNegativeStreakItemVM[] = ctx.negativeHabits
    .filter((h) => h.deleted_at === null && h.status === 'active')
    .sort(
      (a, b) =>
        a.sort_order - b.sort_order ||
        a.created_at.localeCompare(b.created_at),
    )
    .map((habit) => {
      const cs = Calc.negatives.cleanStreak(ctx, habit);
      return {
        habitId: habit.id,
        name: habit.name,
        currentStreak: cs.streak,
        recordedDays: cs.recordedDays,
        totalDays: cs.totalDays,
      };
    });

  return {
    range,
    rangeStartLabel: formatShortDate(range.from, locale),
    rangeEndLabel: formatShortDate(range.to, locale),
    heroWeekStart,
    heroWeekDayBars,
    points,
    eightWeeks,
    consistency,
    streaks,
    negativeStreaks,
    goals,
  };
}

/* -------------------------------------------------------------------------- */
/*  Week Detail View Model (§5.4, §5.6, §7.6, §12.5)                          */
/* -------------------------------------------------------------------------- */

export interface WeekDetailActionVM {
  actionId: string;
  name: string;
  unit: string;
  measureType: MeasureType;
  loggedAmount: number;
  adjustedTarget: number;
  rawTarget: number;
  weight: number;
  earnedPoints: number;
  requiredPoints: number;
  completed: boolean;
  isAdjusted: boolean;
  goalId: string | null;
  goalName: string | null;
}

export interface WeekDetailNegativeVM {
  id: string;
  negativeId: string;
  habitName: string;
  logDate: ISODate;
  dateLabel: string;
  weightApplied: number;
  reason: NegativeReason | null;
  note: string | null;
}

export interface WeekDetailDayVM {
  date: ISODate;
  weekdayLabel: string;
  shortDateLabel: string;
  loggedActionsCount: number;
  totalDueCount: number;
  dayPoints: number;
  dayMarkKind: DayMarkRow['kind'] | null;
  dayMarkReason: DayMarkRow['reason'] | null;
  isRest: boolean;
  isJustified: boolean;
  isToday: boolean;
  isFuture: boolean;
}

export interface WeekDetailViewModel {
  weekStart: ISODate;
  weekEnd: ISODate;
  startLabel: string;
  endLabel: string;
  isClosed: boolean;
  isFrozen: boolean;
  score: WeekScoreResult;
  barWidth: number;
  prevWeekStart: ISODate;
  nextWeekStart: ISODate;
  canGoNext: boolean;
  actions: WeekDetailActionVM[];
  negativeOccurrences: WeekDetailNegativeVM[];
  days: WeekDetailDayVM[];
}

function buildWeekDetailActionRow(
  ctx: CalcContext,
  action: ActionRow,
  weekStart: ISODate,
  rawTargetCanon: number,
  adjTargetCanon: number,
  weight: number,
  requiredPointsSnap: number | null,
  goalById: ReadonlyMap<string, GoalRow>,
): WeekDetailActionVM {
  const rawQty = Calc.points.actionWeekAmount(ctx, action.id, weekStart);
  const loggedUser = toUserUnits(
    rawQty,
    action.measure_type,
    action.unit_key,
    action.unit,
  );
  const adjUser = toUserUnits(
    adjTargetCanon,
    action.measure_type,
    action.unit_key,
    action.unit,
  );
  const rawTargetUser = toUserUnits(
    rawTargetCanon,
    action.measure_type,
    action.unit_key,
    action.unit,
  );
  const earnedPoints = r2(loggedUser * weight);
  const requiredPoints =
    requiredPointsSnap !== null
      ? r2(requiredPointsSnap)
      : r2(adjUser * weight);
  const completed =
    adjTargetCanon > EPSILON
      ? rawQty >= adjTargetCanon - EPSILON
      : rawQty > EPSILON;
  const linkedGoal = action.goal_id ? (goalById.get(action.goal_id) ?? null) : null;

  return {
    actionId: action.id,
    name: action.name,
    unit: action.unit,
    measureType: action.measure_type,
    loggedAmount: r2(loggedUser),
    adjustedTarget: r2(adjUser),
    rawTarget: r2(rawTargetUser),
    weight,
    earnedPoints,
    requiredPoints,
    completed,
    isAdjusted: Math.abs(adjUser - rawTargetUser) > EPSILON,
    goalId: linkedGoal?.id ?? null,
    goalName: linkedGoal?.name ?? null,
  };
}

/**
 * Builds the pure view model for `/progress/week/[start]`.
 * Normalizes valid ISO dates to the user's `week_start`; returns `null` for invalid date params.
 */
export function buildWeekDetailViewModel(
  ctx: CalcContext,
  weekStartParam: string,
  locale: AppLocale,
): WeekDetailViewModel | null {
  if (!isIsoDate(weekStartParam)) return null;

  const ws = weekStartOf(weekStartParam, ctx.weekStart);
  const we = weekEndOf(ws);
  const closed = Calc.snap.closed(ws, ctx.today);
  const frozen = isWeekFrozen(ctx, ws);
  const score = Calc.points.score(ctx, ws);

  const goalById = new Map<string, GoalRow>();
  for (const g of ctx.goals) {
    if (g.deleted_at === null) goalById.set(g.id, g);
  }

  const actionById = new Map(ctx.actions.map((a) => [a.id, a]));
  const snapsForWeek = closed
    ? ctx.weekTargets.filter((wt) => wt.week_start === ws)
    : [];

  const actions: WeekDetailActionVM[] = [];

  if (closed && snapsForWeek.length > 0) {
    const orderedSnaps = [...snapsForWeek].sort((a, b) => {
      const aa = actionById.get(a.action_id);
      const ab = actionById.get(b.action_id);
      return (aa?.sort_order ?? 0) - (ab?.sort_order ?? 0);
    });
    for (const snap of orderedSnaps) {
      const action = actionById.get(snap.action_id);
      if (!action) continue;
      const weight =
        snap.weight_snapshot !== null
          ? snap.weight_snapshot
          : Calc.snap.weight(ctx, action.id, ws);
      actions.push(
        buildWeekDetailActionRow(
          ctx,
          action,
          ws,
          snap.original_target,
          snap.adjusted_target,
          weight,
          snap.required_points,
          goalById,
        ),
      );
    }
  } else {
    const eligible = ctx.actions
      .filter(
        (a) =>
          a.deleted_at === null &&
          !a.is_paused &&
          !a.is_archived &&
          a.starts_on <= we,
      )
      .sort(
        (a, b) =>
          a.sort_order - b.sort_order ||
          a.created_at.localeCompare(b.created_at),
      );
    for (const action of eligible) {
      const rawTargetCanon = Calc.snap.target(ctx, action.id, ws);
      const adjTargetCanon = Calc.expectedDays.adjustedTarget(ctx, action, ws);
      const rawQty = Calc.points.actionWeekAmount(ctx, action.id, ws);
      if (adjTargetCanon <= EPSILON && rawQty <= EPSILON) continue;
      const weight = Calc.snap.weight(ctx, action.id, ws);
      actions.push(
        buildWeekDetailActionRow(
          ctx,
          action,
          ws,
          rawTargetCanon,
          adjTargetCanon,
          weight,
          null,
          goalById,
        ),
      );
    }
  }

  const habitNameById = new Map<string, string>(
    ctx.negativeHabits.map((h) => [h.id, h.name]),
  );

  const negativeOccurrences: WeekDetailNegativeVM[] = ctx.negativeOccurrences
    .filter(
      (occ) =>
        occ.deleted_at === null &&
        occ.occurred &&
        occ.log_date >= ws &&
        occ.log_date <= we,
    )
    .sort((a, b) => a.log_date.localeCompare(b.log_date))
    .map((occ) => ({
      id: occ.id,
      negativeId: occ.negative_id,
      habitName: habitNameById.get(occ.negative_id) ?? occ.negative_id,
      logDate: occ.log_date,
      dateLabel: formatShortDate(occ.log_date, locale),
      weightApplied: occ.weight_applied,
      reason: occ.reason,
      note: occ.note,
    }));

  const dayActionPool =
    closed && snapsForWeek.length > 0
      ? snapsForWeek
          .map((snap) => actionById.get(snap.action_id))
          .filter((a): a is ActionRow => a !== undefined)
      : ctx.actions.filter(
          (a) => a.deleted_at === null && !a.is_paused && !a.is_archived,
        );

  const days: WeekDetailDayVM[] = weekDates(ws).map((d) => {
    const mark = Calc.expectedDays.dayMarkOf(ctx, d);
    const isRest = Calc.expectedDays.isRestDay(ctx, d);
    const isJustified = Calc.expectedDays.isJustifiedDay(ctx, d);
    let loggedActionsCount = 0;
    let totalDueCount = 0;
    for (const action of dayActionPool) {
      if (Calc.dayTotal(ctx.logs, action.id, d) > EPSILON) {
        loggedActionsCount += 1;
      }
      if (Calc.expectedDays.isDueOn(ctx, action, d)) {
        totalDueCount += 1;
      }
    }
    return {
      date: d,
      weekdayLabel: formatIsoWeekdayShort(d, locale),
      shortDateLabel: formatShortDate(d, locale),
      loggedActionsCount,
      totalDueCount,
      dayPoints: Calc.points.day(ctx, d, ws),
      dayMarkKind: mark?.kind ?? null,
      dayMarkReason: mark?.reason ?? null,
      isRest,
      isJustified,
      isToday: d === ctx.today,
      isFuture: d > ctx.today,
    };
  });

  return {
    weekStart: ws,
    weekEnd: we,
    startLabel: formatShortDate(ws, locale),
    endLabel: formatShortDate(we, locale),
    isClosed: closed,
    isFrozen: frozen,
    score,
    barWidth: clampBarWidth(score.pct),
    prevWeekStart: addDays(ws, -7),
    nextWeekStart: addDays(ws, 7),
    canGoNext: we < ctx.today,
    actions,
    negativeOccurrences,
    days,
  };
}

/* -------------------------------------------------------------------------- */
/*  Obstacles View Model (§5.4 #8, §8.4, ADR-07 #2)                           */
/* -------------------------------------------------------------------------- */

export type ObstaclesRangeKey =
  | 'last_4_weeks'
  | 'last_12_weeks'
  | 'current_period'
  | 'all_recorded';

export interface ResolvedObstaclesRange {
  rangeKey: ObstaclesRangeKey;
  effectiveKey: ObstaclesRangeKey;
  from: ISODate;
  to: ISODate;
  periodName: string | null;
  fellBackToFourWeeks: boolean;
}

export interface ObstacleRowVM {
  reason: DayMarkReason;
  days: number;
  sharePct: number;
  weeksAppeared: number;
  avgEveryWeeks: number | null;
  lastDate: ISODate | null;
  lastDateLabel: string | null;
  barPct: number;
}

export interface ObstaclesViewModel {
  rangeKey: ObstaclesRangeKey;
  effectiveKey: ObstaclesRangeKey;
  from: ISODate;
  to: ISODate;
  fromLabel: string;
  toLabel: string;
  periodName: string | null;
  fellBackToFourWeeks: boolean;
  totalWeeksInRange: number;
  totalJustifiedDays: number;
  rows: ObstacleRowVM[];
  topRecordedReasons: ObstacleRowVM[];
  noReasonRow: ObstacleRowVM;
}

function findEarliestRecordedDate(ctx: CalcContext): ISODate {
  let earliest: ISODate = ctx.today;
  const consider = (date: ISODate | null | undefined) => {
    if (!date || date > ctx.today) return;
    if (date < earliest) earliest = date;
  };

  for (const mark of ctx.dayMarks) {
    if (mark.deleted_at === null && mark.kind === 'justified') {
      consider(mark.day_date);
    }
  }
  for (const log of ctx.logs) {
    if (!log.voided && log.deleted_at === null) {
      consider(log.log_date);
    }
  }
  for (const action of ctx.actions) {
    if (action.deleted_at === null) {
      consider(action.starts_on);
    }
  }
  for (const period of ctx.periods) {
    if (period.deleted_at === null) {
      consider(period.starts_on);
    }
  }

  return earliest;
}

/**
 * Resolves an obstacles range key into concrete ISO dates ending at or before `ctx.today` (§8.4).
 * Falls back cleanly to `last_4_weeks` when `current_period` is selected with no active period covering today.
 */
export function resolveObstaclesRange(
  ctx: CalcContext,
  rangeKey: ObstaclesRangeKey,
): ResolvedObstaclesRange {
  const currentWs = weekStartOf(ctx.today, ctx.weekStart);
  const activePeriod = findActivePeriodForToday(ctx);

  if (rangeKey === 'last_12_weeks') {
    return {
      rangeKey,
      effectiveKey: 'last_12_weeks',
      from: addDays(currentWs, -11 * 7),
      to: ctx.today,
      periodName: activePeriod?.name ?? null,
      fellBackToFourWeeks: false,
    };
  }

  if (rangeKey === 'current_period') {
    if (activePeriod) {
      const upper =
        activePeriod.ends_on < ctx.today ? activePeriod.ends_on : ctx.today;
      return {
        rangeKey,
        effectiveKey: 'current_period',
        from: activePeriod.starts_on,
        to: upper >= activePeriod.starts_on ? upper : activePeriod.starts_on,
        periodName: activePeriod.name,
        fellBackToFourWeeks: false,
      };
    }

    return {
      rangeKey,
      effectiveKey: 'last_4_weeks',
      from: addDays(currentWs, -21),
      to: ctx.today,
      periodName: null,
      fellBackToFourWeeks: true,
    };
  }

  if (rangeKey === 'all_recorded') {
    return {
      rangeKey,
      effectiveKey: 'all_recorded',
      from: findEarliestRecordedDate(ctx),
      to: ctx.today,
      periodName: activePeriod?.name ?? null,
      fellBackToFourWeeks: false,
    };
  }

  return {
    rangeKey: 'last_4_weeks',
    effectiveKey: 'last_4_weeks',
    from: addDays(currentWs, -21),
    to: ctx.today,
    periodName: activePeriod?.name ?? null,
    fellBackToFourWeeks: false,
  };
}

/**
 * Builds the pure view model for `/progress/obstacles` and the collapsible Obstacles card (§5.4 #8, §8.4, ADR-07 #2).
 * Delegates strictly to `Calc.obstacles` and pre-computes integer `barPct` (0..100) so JSX performs zero math.
 */
export function buildObstaclesViewModel(
  ctx: CalcContext,
  rangeKey: ObstaclesRangeKey,
  locale: AppLocale,
): ObstaclesViewModel {
  const range = resolveObstaclesRange(ctx, rangeKey);
  const stats = Calc.obstacles(ctx, range.from, range.to);
  const maxDays = stats.rows.reduce(
    (max, r) => (r.days > max ? r.days : max),
    0,
  );

  const enrich = (row: (typeof stats.rows)[number]): ObstacleRowVM => ({
    reason: row.reason,
    days: row.days,
    sharePct: row.sharePct,
    weeksAppeared: row.weeksAppeared,
    avgEveryWeeks: row.avgEveryWeeks,
    lastDate: row.lastDate,
    lastDateLabel: row.lastDate ? formatShortDate(row.lastDate, locale) : null,
    barPct: maxDays > 0 ? Math.round((row.days / maxDays) * 100) : 0,
  });

  const rows = stats.rows.map(enrich);
  const topRecordedReasons = rows.filter((r) => r.days > 0).slice(0, 3);
  const noReasonRow =
    rows.find((r) => r.reason === 'none') ?? enrich(stats.noReasonRow);

  return {
    rangeKey: range.rangeKey,
    effectiveKey: range.effectiveKey,
    from: range.from,
    to: range.to,
    fromLabel: formatShortDate(range.from, locale),
    toLabel: formatShortDate(range.to, locale),
    periodName: range.periodName,
    fellBackToFourWeeks: range.fellBackToFourWeeks,
    totalWeeksInRange: stats.totalWeeksInRange,
    totalJustifiedDays: stats.totalJustifiedDays,
    rows,
    topRecordedReasons,
    noReasonRow,
  };
}
