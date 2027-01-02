import {
  Calc,
  EPSILON,
  addDays,
  dayOfWeek,
  diffDays,
  localDateInTimezone,
  r2,
  r4,
  toCanonicalUnits,
  toUserUnits,
  unitsMatch,
  weekDates,
  weekEndOf,
  weekStartOf,
  type CalcContext,
  type GoalRatioResult,
  type ISODate,
  type StageStats,
  type StalledEvaluation,
} from '@/lib/calc';
import { parseLocalizedNumber } from '@/lib/data/validators';
import {
  clampBarWidth,
  formatFullDateWithWeekday,
  formatLocalTime,
  formatShortDate,
  splitDaysToWeeks,
} from '@/lib/i18n/format';
import type { AppLocale } from '@/lib/i18n/routing';
import type {
  ActionExceptionRow,
  ActionRow,
  DayMarkRow,
  ExceptionReason,
  GoalChangeRow,
  GoalCompletionRow,
  GoalLinkRow,
  GoalRow,
  LogRow,
  MeasureType,
  PeriodRow,
  ProfileRow,
  StageItemRow,
} from '@/lib/supabase/types';

/* -------------------------------------------------------------------------- */
/*  Shared Pure Conversion & Form Helpers (Zero Arithmetic in UI Components)  */
/* -------------------------------------------------------------------------- */

export function parseUserQuantityToCanonical(
  rawInput: string | number,
  measureType: MeasureType,
  unitKey: string | null,
  unit: string,
): number | null {
  const parsed = parseLocalizedNumber(rawInput);
  if (Number.isNaN(parsed) || !Number.isFinite(parsed) || parsed < 0) {
    return null;
  }
  return r4(toCanonicalUnits(parsed, measureType, unitKey, unit));
}

export function parseLocalizedInteger(rawInput: string | number): number | null {
  const parsed = parseLocalizedNumber(rawInput);
  if (Number.isNaN(parsed) || !Number.isFinite(parsed)) return null;
  return Math.round(parsed);
}

export function convertCanonicalToUserDisplay(
  canonicalValue: number,
  measureType: MeasureType,
  unitKey: string | null,
  unit: string,
): number {
  return r4(toUserUnits(canonicalValue, measureType, unitKey, unit));
}

export function computeSteppedUserValue(
  currentUserValue: number,
  stepUserValue: number,
  direction: 'inc' | 'dec',
): number {
  const delta = direction === 'inc' ? stepUserValue : -stepUserValue;
  return Math.max(0, r4(currentUserValue + delta));
}

/**
 * Pure weekly points preview (`weeklyTarget * pointsWeight`) without any cap (`ADR-22`).
 * Used by inline habit quick-edit panels so UI components perform zero arithmetic.
 */
export function computeWeeklyPointsPreview(
  weeklyTarget: number,
  pointsWeight: number,
): number {
  if (
    !Number.isFinite(weeklyTarget) ||
    !Number.isFinite(pointsWeight) ||
    weeklyTarget < 0 ||
    pointsWeight < 0
  ) {
    return 0;
  }
  return r2(weeklyTarget * pointsWeight);
}

/** Shifts a list index by -1 (up) or +1 (down) cleanly outside UI components. */
export function reorderIdList(
  ids: readonly string[],
  index: number,
  direction: 'up' | 'down',
): string[] {
  const target = direction === 'up' ? index - 1 : index + 1;
  if (target < 0 || target >= ids.length) return [...ids];
  const next = [...ids];
  const item = next[index];
  const swap = next[target];
  if (item === undefined || swap === undefined) return next;
  next[index] = swap;
  next[target] = item;
  return next;
}

/** Moves `dragId` to the position of `overId` cleanly for drag-and-drop reordering. */
export function moveIdInList(
  ids: readonly string[],
  dragId: string,
  overId: string,
): string[] {
  if (dragId === overId) return [...ids];
  const from = ids.indexOf(dragId);
  const to = ids.indexOf(overId);
  if (from === -1 || to === -1) return [...ids];
  const next = [...ids];
  const [moved] = next.splice(from, 1);
  if (moved !== undefined) {
    next.splice(to, 0, moved);
  }
  return next;
}

/* -------------------------------------------------------------------------- */
/*  Today Screen View Model (§5.1, ADR-07, ADR-08)                            */
/* -------------------------------------------------------------------------- */

export interface TodayLogRowVM {
  id: string;
  quantityUser: number;
  quantityCanonical: number;
  kind: LogRow['kind'];
  scope: LogRow['scope'];
  source: LogRow['source'];
  formattedTime: string;
  note: string | null;
}

export type TodayUnavailableReason =
  | 'paused'
  | 'excluded'
  | 'week_exempt'
  | 'not_due_day'
  | 'rest_day'
  | 'justified_day';

export interface TodayActionVM {
  action: ActionRow;
  linkedGoal: { id: string; name: string } | null;
  goalCreatedLocalDate: ISODate | null;
  dailyQuotaUser: number;
  dayTotalUser: number;
  originalWeeklyUser: number;
  adjustedWeeklyUser: number;
  thisWeekAmountUser: number;
  isQuotaAdjusted: boolean;
  availableDays: number;
  expectedDays: number;
  weight: number;
  inputStepUser: number;
  inputStepCanonical: number;
  status: 'done' | 'partial' | 'not_started';
  pct: number;
  barWidth: number;
  liveLogs: TodayLogRowVM[];
  liveLogIds: string[];
  activeExceptions: ActionExceptionRow[];
  stalled: StalledEvaluation;
  suggestedHalfTargetUser: number;
}

export interface TodayUnavailableActionVM extends TodayActionVM {
  unavailableReason: TodayUnavailableReason;
  exclusionReason: ExceptionReason | null;
}

export interface TodayWeekStripDayVM {
  date: ISODate;
  weekdayIndex: number;
  dayNumber: number;
  isSelected: boolean;
  isToday: boolean;
  isFuture: boolean;
  hasLogs: boolean;
  isMarked: boolean;
}

export interface TodayViewModel {
  selectedDate: ISODate;
  today: ISODate;
  isToday: boolean;
  canGoNext: boolean;
  prevDate: ISODate;
  nextDate: ISODate;
  formattedDate: string;
  weekRangeStartLabel: string;
  weekRangeEndLabel: string;
  weekRangeLabel: string;
  weekEndsOnDate: ISODate;
  weekEndsOnLabel: string;
  weekStripDays: TodayWeekStripDayVM[];
  dayMark: DayMarkRow | null;
  isWeeklyRestDay: boolean;
  isRest: boolean;
  isJustified: boolean;
  streaks: {
    days: number | null;
    weeks: number | null;
    cycles: number | null;
    hasAny: boolean;
  };
  weekScore: {
    earned: number;
    deduction: number;
    net: number;
    target: number;
    pct: number;
    barWidth: number;
  };
  overallConsistencyPct: number | null;
  todayLoggedCount: number;
  todayDueCount: number;
  doneCount: number;
  availableCount: number;
  hasAnyActions: boolean;
  dueActions: TodayActionVM[];
  unavailableActions: TodayUnavailableActionVM[];
}

function buildTodayActionItem(
  ctx: CalcContext,
  action: ActionRow,
  selectedDate: ISODate,
  weekStart: ISODate,
  locale: AppLocale,
  goalById: ReadonlyMap<string, GoalRow>,
): TodayActionVM {
  const linkedGoalRow = action.goal_id ? (goalById.get(action.goal_id) ?? null) : null;
  const linkedGoal = linkedGoalRow
    ? { id: linkedGoalRow.id, name: linkedGoalRow.name }
    : null;
  const goalCreatedLocalDate = linkedGoalRow
    ? localDateInTimezone(new Date(linkedGoalRow.created_at), ctx.timezone)
    : null;

  const expectedDays = Calc.expectedDays.expectedDaysInWeek(action, weekStart);
  const availableDays = Calc.expectedDays.availableDaysInWeek(
    ctx,
    action,
    weekStart,
  );
  const origCanon = Calc.snap.target(ctx, action.id, weekStart);
  const adjCanon = Calc.expectedDays.adjustedTarget(ctx, action, weekStart);
  const dailyQuotaCanon = Calc.expectedDays.dailyQuota(ctx, action, weekStart);
  const dayTotalCanon = Calc.dayTotal(ctx.logs, action.id, selectedDate);
  const thisWeekCanon = Calc.points.actionWeekAmount(ctx, action.id, weekStart);
  const weight = Calc.snap.weight(ctx, action.id, weekStart);

  const originalWeeklyUser = r2(
    toUserUnits(origCanon, action.measure_type, action.unit_key, action.unit),
  );
  const adjustedWeeklyUser = r2(
    toUserUnits(adjCanon, action.measure_type, action.unit_key, action.unit),
  );
  const thisWeekAmountUser = r2(
    toUserUnits(
      thisWeekCanon,
      action.measure_type,
      action.unit_key,
      action.unit,
    ),
  );
  const dailyQuotaUser = r2(
    toUserUnits(
      dailyQuotaCanon,
      action.measure_type,
      action.unit_key,
      action.unit,
    ),
  );
  const dayTotalUser = r4(
    toUserUnits(
      dayTotalCanon,
      action.measure_type,
      action.unit_key,
      action.unit,
    ),
  );
  const inputStepUser = r4(
    toUserUnits(
      action.input_step,
      action.measure_type,
      action.unit_key,
      action.unit,
    ),
  );

  const isQuotaAdjusted =
    expectedDays > 0 &&
    availableDays < expectedDays &&
    Math.abs(adjustedWeeklyUser - originalWeeklyUser) > EPSILON;

  let status: TodayActionVM['status'] = 'not_started';
  let pct = 0;
  if (dailyQuotaCanon > EPSILON) {
    pct = Math.max(0, Math.round((dayTotalCanon / dailyQuotaCanon) * 100));
    if (dayTotalCanon >= dailyQuotaCanon - EPSILON) {
      status = 'done';
    } else if (dayTotalCanon > EPSILON) {
      status = 'partial';
    }
  } else if (dayTotalCanon > EPSILON) {
    status = 'done';
    pct = 100;
  }

  const rawLiveLogs = ctx.logs
    .filter(
      (l) =>
        l.action_id === action.id &&
        l.log_date === selectedDate &&
        !l.voided &&
        l.deleted_at === null,
    )
    .sort((a, b) => a.logged_at.localeCompare(b.logged_at));

  const liveLogs: TodayLogRowVM[] = rawLiveLogs.map((l) => ({
    id: l.id,
    quantityUser: r4(
      toUserUnits(l.quantity, action.measure_type, action.unit_key, action.unit),
    ),
    quantityCanonical: l.quantity,
    kind: l.kind,
    scope: l.scope,
    source: l.source,
    formattedTime: formatLocalTime(l.logged_at, locale, ctx.timezone),
    note: l.note,
  }));

  const activeExceptions = ctx.actionExceptions.filter(
    (ex) =>
      ex.action_id === action.id &&
      ex.deleted_at === null &&
      selectedDate >= ex.from_date &&
      selectedDate <= ex.to_date,
  );

  const stalled: StalledEvaluation =
    selectedDate === ctx.today
      ? Calc.stalled.evaluateStalled(ctx, action)
      : { isStalled: false, weeksChecked: [], latestTarget: 0 };
  const rawHalfTargetUser = stalled.isStalled
    ? r2(
        toUserUnits(
          stalled.latestTarget,
          action.measure_type,
          action.unit_key,
          action.unit,
        ) / 2,
      )
    : 0;
  const suggestedHalfTargetUser = stalled.isStalled
    ? rawHalfTargetUser > 0
      ? rawHalfTargetUser
      : 0.01
    : 0;

  return {
    action,
    linkedGoal,
    goalCreatedLocalDate,
    dailyQuotaUser,
    dayTotalUser,
    originalWeeklyUser,
    adjustedWeeklyUser,
    thisWeekAmountUser,
    isQuotaAdjusted,
    availableDays,
    expectedDays,
    weight,
    inputStepUser,
    inputStepCanonical: action.input_step,
    status,
    pct,
    barWidth: clampBarWidth(pct),
    liveLogs,
    liveLogIds: rawLiveLogs.map((l) => l.id),
    activeExceptions,
    stalled,
    suggestedHalfTargetUser,
  };
}

export function buildTodayViewModel(
  ctx: CalcContext,
  selectedDate: ISODate,
  locale: AppLocale,
): TodayViewModel {
  const safeDate = selectedDate > ctx.today ? ctx.today : selectedDate;
  const weekStart = weekStartOf(safeDate, ctx.weekStart);
  const currentWeekStart = weekStartOf(ctx.today, ctx.weekStart);

  const dayMark = Calc.expectedDays.dayMarkOf(ctx, safeDate);
  const isWeeklyRestDay =
    dayMark === null &&
    ctx.restWeekday !== null &&
    dayOfWeek(safeDate) === ctx.restWeekday;
  const isRest = Calc.expectedDays.isRestDay(ctx, safeDate);
  const isJustified = Calc.expectedDays.isJustifiedDay(ctx, safeDate);

  const bestStreaks = Calc.streak.bestByKind(ctx);
  const score = Calc.points.score(ctx, currentWeekStart);

  const goalById = new Map<string, GoalRow>();
  for (const g of ctx.goals) {
    if (g.deleted_at === null) goalById.set(g.id, g);
  }

  const nonArchivedActions = ctx.actions
    .filter((a) => a.deleted_at === null && !a.is_archived)
    .sort(
      (a, b) =>
        a.sort_order - b.sort_order ||
        a.created_at.localeCompare(b.created_at),
    );

  const dueActions: TodayActionVM[] = [];
  const unavailableActions: TodayUnavailableActionVM[] = [];

  for (const action of nonArchivedActions) {
    const item = buildTodayActionItem(
      ctx,
      action,
      safeDate,
      weekStart,
      locale,
      goalById,
    );

    if (Calc.expectedDays.isDueOn(ctx, action, safeDate)) {
      dueActions.push(item);
      continue;
    }

    // §5.1 #6: Hide actions completed today from the collapsed unavailable section
    if (
      item.dailyQuotaUser > EPSILON &&
      item.dayTotalUser >= item.dailyQuotaUser - EPSILON
    ) {
      continue;
    }

    let unavailableReason: TodayUnavailableReason;
    let exclusionReason: ExceptionReason | null = null;

    if (action.is_paused) {
      unavailableReason = 'paused';
    } else if (Calc.expectedDays.isActionExcluded(ctx, action, safeDate)) {
      unavailableReason = 'excluded';
      exclusionReason = item.activeExceptions[0]?.reason ?? null;
    } else if (
      Calc.expectedDays.expectedDaysInWeek(action, weekStart) > 0 &&
      Calc.expectedDays.availableDaysInWeek(ctx, action, weekStart) === 0
    ) {
      unavailableReason = 'week_exempt';
    } else if (!Calc.expectedDays.isDueRaw(action, safeDate)) {
      unavailableReason = 'not_due_day';
    } else if (isRest) {
      unavailableReason = 'rest_day';
    } else {
      unavailableReason = 'justified_day';
    }

    unavailableActions.push({
      ...item,
      unavailableReason,
      exclusionReason,
    });
  }

  const doneCount = dueActions.filter((a) => a.status === 'done').length;
  const todayLoggedCount = dueActions.filter(
    (a) => a.dayTotalUser > EPSILON,
  ).length;
  const overallConsistencyPct = Calc.consistency.detail(ctx).pct;

  const currentWeekEnd = weekEndOf(currentWeekStart);
  const stripWeekEnd = weekEndOf(weekStart);
  const weekRangeStartLabel = formatShortDate(weekStart, locale);
  const weekRangeEndLabel = formatShortDate(stripWeekEnd, locale);
  const weekRangeLabel = `${weekRangeStartLabel} – ${weekRangeEndLabel}`;
  const weekEndsOnLabel = formatShortDate(currentWeekEnd, locale);

  const nonDeletedActionsByDate = new Map<ISODate, Set<string>>();
  for (const log of ctx.logs) {
    if (log.voided || log.deleted_at !== null) continue;
    let actionIds = nonDeletedActionsByDate.get(log.log_date);
    if (!actionIds) {
      actionIds = new Set<string>();
      nonDeletedActionsByDate.set(log.log_date, actionIds);
    }
    actionIds.add(log.action_id);
  }

  const weekStripDays: TodayWeekStripDayVM[] = weekDates(weekStart).map(
    (date) => {
      const candidateActionIds = nonDeletedActionsByDate.get(date);
      let hasLogs = false;
      if (candidateActionIds) {
        for (const actionId of candidateActionIds) {
          if (Calc.dayTotal(ctx.logs, actionId, date) > EPSILON) {
            hasLogs = true;
            break;
          }
        }
      }
      return {
        date,
        weekdayIndex: dayOfWeek(date),
        dayNumber: Number(date.slice(8, 10)),
        isSelected: date === safeDate,
        isToday: date === ctx.today,
        isFuture: date > ctx.today,
        hasLogs,
        isMarked: Calc.expectedDays.dayMarkOf(ctx, date) !== null,
      };
    },
  );

  return {
    selectedDate: safeDate,
    today: ctx.today,
    isToday: safeDate === ctx.today,
    canGoNext: safeDate < ctx.today,
    prevDate: addDays(safeDate, -1),
    nextDate: safeDate < ctx.today ? addDays(safeDate, 1) : ctx.today,
    formattedDate: formatFullDateWithWeekday(safeDate, locale),
    weekRangeStartLabel,
    weekRangeEndLabel,
    weekRangeLabel,
    weekEndsOnDate: currentWeekEnd,
    weekEndsOnLabel,
    weekStripDays,
    dayMark,
    isWeeklyRestDay,
    isRest,
    isJustified,
    streaks: {
      days: bestStreaks.days,
      weeks: bestStreaks.weeks,
      cycles: bestStreaks.cycles,
      hasAny:
        bestStreaks.days !== null ||
        bestStreaks.weeks !== null ||
        bestStreaks.cycles !== null,
    },
    weekScore: {
      earned: score.earned,
      deduction: score.deduction,
      net: score.net,
      target: score.target,
      pct: score.pct,
      barWidth: clampBarWidth(score.pct),
    },
    overallConsistencyPct,
    todayLoggedCount,
    todayDueCount: dueActions.length,
    doneCount,
    availableCount: dueActions.length,
    hasAnyActions: nonArchivedActions.length > 0,
    dueActions,
    unavailableActions,
  };
}

/* -------------------------------------------------------------------------- */
/*  Goals List & Detail View Models (§5.2, §5.3, §7.1–7.9, §10.22)            */
/* -------------------------------------------------------------------------- */

export interface TimeRemainingVM {
  hasDeadline: boolean;
  isPast: boolean;
  signedDays: number | null;
  absDays: number;
  weeks: number;
  days: number;
}

export interface GoalPaceSummaryVM {
  state: ReturnType<typeof Calc.rate.of>['state'];
  hiddenBySetting: boolean;
  shouldDisplay: boolean;
  rateUserUnitsPerDay: number | null;
  elapsedDays: number;
  daysNeeded: number | null;
  durationParts: { totalDays: number; weeks: number; days: number };
  etaDate: ISODate | null;
  deadlineDate: ISODate | null;
}

export interface GoalCardLinkedActionVM {
  id: string;
  name: string;
  totalAmount: number;
  unit: string;
  measureType: MeasureType;
  unlinkPreview: UnlinkImpactPreview;
}

export interface GoalCardVM {
  goal: GoalRow;
  periodName: string | null;
  ratioStatus: GoalRatioResult['status'];
  achievedUser: number;
  totalUser: number;
  remainingUser: number;
  exceededByUser: number;
  pct: number | null;
  barWidth: number;
  isEmptyProgress: boolean;
  isCompleted: boolean;
  excludedChildrenCount: number;
  timeRemaining: TimeRemainingVM;
  paceSummary: GoalPaceSummaryVM;
  linkedActions: GoalCardLinkedActionVM[];
  childrenCards: GoalCardVM[];
}

export interface PausedGoalCardVM extends GoalCardVM {
  pausedFrom: ISODate;
  pausedUntil: ISODate | null;
  pausedDays: number;
}

export interface PeriodBarVM {
  showUnifiedBar: boolean;
  mixedUnits: boolean;
  isEmptyProgress: boolean;
  unit: string | null;
  achievedUser: number;
  totalUser: number;
  pct: number | null;
  barWidth: number;
  goalsCount: number;
  countedGoals: number;
}

export interface PeriodGoalsGroupVM {
  period: PeriodRow;
  isEnded: boolean;
  mainGoalName: string | null;
  progress: PeriodBarVM;
  goals: GoalCardVM[];
}

export interface StandaloneActionVM {
  action: ActionRow;
  weeklyTargetUser: number;
  weight: number;
  firstLogDate: ISODate | null;
  eligibleGoals: GoalRow[];
}

export type GoalsSortBy = 'manual' | 'deadline' | 'pct' | 'updated';
export type GoalsViewMode = 'by_period' | 'all';

export interface GoalsListFilters {
  search: string;
  statusFilter: 'all' | 'active' | 'paused' | 'archived' | 'abandoned';
  periodFilter: 'all' | 'none' | string;
  unitFilter: 'all' | string;
  sortBy: GoalsSortBy;
  favoritesOnly: boolean;
  viewMode: GoalsViewMode;
}

export interface GoalsListViewModel {
  periodGroups: PeriodGoalsGroupVM[];
  unassignedGoals: GoalCardVM[];
  allFilteredActiveGoals: GoalCardVM[];
  standaloneActions: StandaloneActionVM[];
  pausedGoals: PausedGoalCardVM[];
  archivedGoals: GoalCardVM[];
  abandonedGoals: GoalCardVM[];
  availableUnits: string[];
  availablePeriods: PeriodRow[];
  totalActiveGoalsCount: number;
}

export function buildTimeRemainingVM(
  deadline: ISODate | null,
  today: ISODate,
): TimeRemainingVM {
  const signed = Calc.ratio.timeRemainingDays(deadline, today);
  if (signed === null) {
    return {
      hasDeadline: false,
      isPast: false,
      signedDays: null,
      absDays: 0,
      weeks: 0,
      days: 0,
    };
  }
  const absDays = Math.abs(signed);
  const parts = splitDaysToWeeks(absDays);
  return {
    hasDeadline: true,
    isPast: signed < 0,
    signedDays: signed,
    absDays,
    weeks: parts.weeks,
    days: parts.days,
  };
}

function buildPeriodBarVM(ctx: CalcContext, period: PeriodRow): PeriodBarVM {
  const raw = Calc.ratio.period(ctx, period);
  // Determine common measure_type/unit_key from first counted active goal if unified
  const periodGoals = ctx.goals.filter(
    (g) =>
      g.period_id === period.id && g.deleted_at === null && g.status === 'active',
  );
  const sample = periodGoals[0] ?? null;

  const achievedUser =
    !raw.mixedUnits && sample
      ? r2(
          toUserUnits(
            raw.achieved,
            sample.measure_type,
            sample.unit_key,
            sample.unit,
          ),
        )
      : raw.achieved;
  const totalUser =
    !raw.mixedUnits && sample
      ? r2(
          toUserUnits(
            raw.total,
            sample.measure_type,
            sample.unit_key,
            sample.unit,
          ),
        )
      : raw.total;

  return {
    showUnifiedBar: !raw.mixedUnits && raw.countedGoals > 0,
    mixedUnits: raw.mixedUnits,
    isEmptyProgress: raw.achieved <= EPSILON,
    unit: raw.unit,
    achievedUser,
    totalUser,
    pct: raw.pct,
    barWidth: clampBarWidth(raw.pct),
    goalsCount: raw.goalsCount,
    countedGoals: raw.countedGoals,
  };
}

function buildGoalPaceSummaryVM(
  ctx: CalcContext,
  goal: GoalRow,
): GoalPaceSummaryVM {
  const rateRaw = Calc.rate.of(ctx, goal);
  const rateDurationParts = splitDaysToWeeks(rateRaw.daysNeeded ?? 0);
  const shouldDisplay =
    !rateRaw.hiddenBySetting &&
    goal.status === 'active' &&
    rateRaw.state !== 'no_deadline' &&
    rateRaw.state !== 'no_actions' &&
    rateRaw.state !== 'done';

  return {
    state: rateRaw.state,
    hiddenBySetting: rateRaw.hiddenBySetting,
    shouldDisplay,
    rateUserUnitsPerDay: rateRaw.rateUserUnitsPerDay,
    elapsedDays: rateRaw.elapsedDays,
    daysNeeded: rateRaw.daysNeeded,
    durationParts: rateDurationParts,
    etaDate: rateRaw.etaDate,
    deadlineDate: goal.deadline,
  };
}

function computeActionTotalForGoalUser(
  ctx: CalcContext,
  goal: GoalRow,
  action: ActionRow,
): number {
  const links = ctx.actionGoalLinks.filter(
    (l) => l.goal_id === goal.id && l.action_id === action.id,
  );
  if (links.length === 0) return 0;

  const seenDates = new Set<ISODate>();
  let totalCanon = 0;

  for (const log of ctx.logs) {
    if (
      log.action_id !== action.id ||
      log.voided ||
      log.deleted_at !== null ||
      log.log_date > ctx.today
    ) {
      continue;
    }
    const inWindow = links.some((l) => {
      const to = l.to_date ?? ctx.today;
      return log.log_date >= l.from_date && log.log_date <= to;
    });
    if (!inWindow || seenDates.has(log.log_date)) continue;
    seenDates.add(log.log_date);

    const dayQty = Calc.dayTotal(ctx.logs, action.id, log.log_date);
    if (dayQty > EPSILON) {
      totalCanon = r4(totalCanon + dayQty);
    }
  }

  return r2(
    toUserUnits(
      totalCanon,
      action.measure_type,
      action.unit_key,
      action.unit,
    ),
  );
}

export function buildGoalCardVM(
  ctx: CalcContext,
  goal: GoalRow,
  periodNameById: ReadonlyMap<string, string>,
  childrenCards: GoalCardVM[] = [],
): GoalCardVM {
  const ratio = Calc.ratio.detail(ctx, goal);
  const achievedUser = r2(
    toUserUnits(ratio.achieved, goal.measure_type, goal.unit_key, goal.unit),
  );
  const totalUser = r2(
    toUserUnits(ratio.total, goal.measure_type, goal.unit_key, goal.unit),
  );
  const remainingUser = r2(
    toUserUnits(ratio.remaining, goal.measure_type, goal.unit_key, goal.unit),
  );
  const exceededByUser = r2(
    toUserUnits(ratio.exceededBy, goal.measure_type, goal.unit_key, goal.unit),
  );

  const linkedActions: GoalCardLinkedActionVM[] = ctx.actions
    .filter((a) => a.goal_id === goal.id && a.deleted_at === null)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((action) => ({
      id: action.id,
      name: action.name,
      totalAmount: computeActionTotalForGoalUser(ctx, goal, action),
      unit: action.unit,
      measureType: action.measure_type,
      unlinkPreview: computeUnlinkImpactPreview(ctx, goal, action.id),
    }));

  return {
    goal,
    periodName: goal.period_id ? (periodNameById.get(goal.period_id) ?? null) : null,
    ratioStatus: ratio.status,
    achievedUser,
    totalUser,
    remainingUser,
    exceededByUser,
    pct: ratio.pct,
    barWidth: clampBarWidth(ratio.pct),
    isEmptyProgress: ratio.achieved <= EPSILON,
    isCompleted: ratio.isCompleted,
    excludedChildrenCount: ratio.excludedChildrenCount,
    timeRemaining: buildTimeRemainingVM(goal.deadline, ctx.today),
    paceSummary: buildGoalPaceSummaryVM(ctx, goal),
    linkedActions,
    childrenCards,
  };
}

function getActionFirstLogDate(
  ctx: CalcContext,
  actionId: string,
): ISODate | null {
  let first: ISODate | null = null;
  for (const log of ctx.logs) {
    if (log.action_id !== actionId || log.voided || log.deleted_at !== null) {
      continue;
    }
    if (first === null || log.log_date < first) {
      first = log.log_date;
    }
  }
  return first;
}

function sortGoalCards(cards: GoalCardVM[], sortBy: GoalsSortBy): GoalCardVM[] {
  return [...cards].sort((a, b) => {
    // Favorites always appear first (§5.2 #9)
    if (a.goal.is_favorite !== b.goal.is_favorite) {
      return a.goal.is_favorite ? -1 : 1;
    }
    if (sortBy === 'deadline') {
      const da = a.goal.deadline ?? '9999-12-31';
      const db = b.goal.deadline ?? '9999-12-31';
      if (da !== db) return da.localeCompare(db);
    } else if (sortBy === 'pct') {
      const pa = a.pct ?? -1;
      const pb = b.pct ?? -1;
      if (pa !== pb) return pb - pa;
    } else if (sortBy === 'updated') {
      if (a.goal.updated_at !== b.goal.updated_at) {
        return b.goal.updated_at.localeCompare(a.goal.updated_at);
      }
    }
    return a.goal.sort_order - b.goal.sort_order;
  });
}

export function buildGoalsListViewModel(
  ctx: CalcContext,
  filters: GoalsListFilters,
): GoalsListViewModel {
  const periods = ctx.periods
    .filter((p) => p.deleted_at === null)
    .sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const periodNameById = new Map<string, string>(
    periods.map((p) => [p.id, p.name]),
  );

  const nonDeletedGoals = ctx.goals.filter((g) => g.deleted_at === null);
  const availableUnits = Array.from(
    new Set(nonDeletedGoals.map((g) => g.unit.trim()).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b));

  const query = filters.search.trim().toLowerCase();
  const matchesFilter = (g: GoalRow): boolean => {
    if (query && !g.name.toLowerCase().includes(query)) return false;
    if (filters.favoritesOnly && !g.is_favorite) return false;
    if (filters.unitFilter !== 'all' && g.unit.trim() !== filters.unitFilter) {
      return false;
    }
    if (filters.periodFilter === 'none' && g.period_id !== null) return false;
    if (
      filters.periodFilter !== 'all' &&
      filters.periodFilter !== 'none' &&
      g.period_id !== filters.periodFilter
    ) {
      return false;
    }
    return true;
  };

  // Active goals grouped with children nested under their active parent
  const activeGoalsAll = nonDeletedGoals.filter((g) => g.status === 'active');
  const activeChildrenByParent = new Map<string, GoalCardVM[]>();
  for (const g of activeGoalsAll) {
    if (g.parent_goal_id) {
      const list = activeChildrenByParent.get(g.parent_goal_id) ?? [];
      list.push(buildGoalCardVM(ctx, g, periodNameById));
      activeChildrenByParent.set(g.parent_goal_id, list);
    }
  }

  const topLevelActiveCards: GoalCardVM[] = [];
  const activeIdSet = new Set(activeGoalsAll.map((g) => g.id));
  for (const g of activeGoalsAll) {
    // Only render child as nested under its active parent; if parent is non-active, show child at top level
    if (g.parent_goal_id && activeIdSet.has(g.parent_goal_id)) {
      continue;
    }
    const rawChildren = activeChildrenByParent.get(g.id) ?? [];
    const childMatches = rawChildren.filter((c) => matchesFilter(c.goal));
    if (!matchesFilter(g) && childMatches.length === 0) continue;
    topLevelActiveCards.push(
      buildGoalCardVM(
        ctx,
        g,
        periodNameById,
        sortGoalCards(rawChildren, filters.sortBy),
      ),
    );
  }

  const sortedActive = sortGoalCards(topLevelActiveCards, filters.sortBy);

  const periodGroups: PeriodGoalsGroupVM[] = [];
  const goalById = new Map(nonDeletedGoals.map((g) => [g.id, g]));
  for (const period of periods) {
    if (period.is_archived) continue;
    if (
      filters.periodFilter !== 'all' &&
      filters.periodFilter !== period.id
    ) {
      continue;
    }
    const goalsInPeriod = sortedActive.filter(
      (c) => c.goal.period_id === period.id,
    );
    const hasUnfilteredPeriodGoals = activeGoalsAll.some(
      (g) => g.period_id === period.id,
    );
    if (goalsInPeriod.length === 0 && (query || filters.favoritesOnly || filters.unitFilter !== 'all')) {
      continue;
    }
    if (goalsInPeriod.length === 0 && !hasUnfilteredPeriodGoals) {
      continue;
    }
    periodGroups.push({
      period,
      isEnded: period.ends_on < ctx.today,
      mainGoalName: period.main_goal_id
        ? (goalById.get(period.main_goal_id)?.name ?? null)
        : null,
      progress: buildPeriodBarVM(ctx, period),
      goals: goalsInPeriod,
    });
  }

  const activePeriodIds = new Set(
    periods.filter((p) => !p.is_archived).map((p) => p.id),
  );
  const unassignedGoals = sortedActive.filter(
    (c) => c.goal.period_id === null || !activePeriodIds.has(c.goal.period_id),
  );

  // Collapsed status sections (§5.2 #8)
  const pausedGoals: PausedGoalCardVM[] = nonDeletedGoals
    .filter((g) => g.status === 'paused' && matchesFilter(g))
    .sort((a, b) =>
      (a.paused_from ?? a.updated_at).localeCompare(
        b.paused_from ?? b.updated_at,
      ),
    )
    .map((g) => {
      const card = buildGoalCardVM(ctx, g, periodNameById);
      const from = g.paused_from ?? ctx.today;
      const pausedDays = Math.max(1, diffDays(from, ctx.today) + 1);
      return {
        ...card,
        pausedFrom: from,
        pausedUntil: g.paused_until,
        pausedDays,
      };
    });

  const archivedGoals = sortGoalCards(
    nonDeletedGoals
      .filter((g) => g.status === 'archived' && matchesFilter(g))
      .map((g) => buildGoalCardVM(ctx, g, periodNameById)),
    filters.sortBy,
  );

  const abandonedGoals = sortGoalCards(
    nonDeletedGoals
      .filter((g) => g.status === 'abandoned' && matchesFilter(g))
      .map((g) => buildGoalCardVM(ctx, g, periodNameById)),
    filters.sortBy,
  );

  // Always-visible "Actions without a goal" section (§5.2 #7)
  const currentWs = weekStartOf(ctx.today, ctx.weekStart);
  const standaloneActions: StandaloneActionVM[] = ctx.actions
    .filter(
      (a) => a.deleted_at === null && !a.is_archived && a.goal_id === null,
    )
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((action) => {
      const weeklyCanon = Calc.snap.target(ctx, action.id, currentWs);
      const weight = Calc.snap.weight(ctx, action.id, currentWs);
      return {
        action,
        weeklyTargetUser: r2(
          toUserUnits(
            weeklyCanon,
            action.measure_type,
            action.unit_key,
            action.unit,
          ),
        ),
        weight,
        firstLogDate: getActionFirstLogDate(ctx, action.id),
        eligibleGoals: activeGoalsAll.filter((g) => unitsMatch(action, g)),
      };
    });

  return {
    periodGroups,
    unassignedGoals,
    allFilteredActiveGoals: sortedActive,
    standaloneActions,
    pausedGoals,
    archivedGoals,
    abandonedGoals,
    availableUnits,
    availablePeriods: periods,
    totalActiveGoalsCount: activeGoalsAll.length,
  };
}

/* -------------------------------------------------------------------------- */
/*  Unlink Impact Preview (§10.22) & Goal Detail View Model (§5.3)            */
/* -------------------------------------------------------------------------- */

export interface UnlinkImpactPreview {
  currentPct: number;
  afterUnlinkPct: number;
  willDrop: boolean;
}

/**
 * Pure unlink impact preview using `Calc.ratio.goal` (§10.22):
 * Computes the goal's current percentage vs its percentage without this action's active open link.
 */
export function computeUnlinkImpactPreview(
  ctx: CalcContext,
  goal: GoalRow,
  actionId: string,
): UnlinkImpactPreview {
  const currentPct = Calc.ratio.goal(ctx, goal);
  const simulatedCtx: CalcContext = {
    ...ctx,
    actionGoalLinks: ctx.actionGoalLinks.filter(
      (l) =>
        !(l.action_id === actionId && l.goal_id === goal.id && l.to_date === null),
    ),
  };
  const afterUnlinkPct = Calc.ratio.goal(simulatedCtx, goal);
  return {
    currentPct,
    afterUnlinkPct,
    willDrop: afterUnlinkPct < currentPct,
  };
}

export interface GoalLinkedActionVM {
  action: ActionRow;
  weeklyTargetUser: number;
  weight: number;
  thisWeekAmountUser: number;
  openLinkFromDate: ISODate | null;
  unlinkPreview: UnlinkImpactPreview;
}

export interface EligibleActionToLinkVM {
  action: ActionRow;
  weeklyTargetUser: number;
  weight: number;
  firstLogDate: ISODate | null;
}

export interface GoalRecentDayVM {
  date: ISODate;
  quantityUser: number;
}

export interface GoalDetailViewModel {
  goal: GoalRow;
  period: PeriodRow | null;
  parentGoal: GoalRow | null;
  ratio: {
    status: GoalRatioResult['status'];
    achievedUser: number;
    totalUser: number;
    remainingUser: number;
    exceededByUser: number;
    pct: number | null;
    barWidth: number;
    isEmptyProgress: boolean;
    isCompleted: boolean;
    excludedChildrenCount: number;
  };
  timeRemaining: TimeRemainingVM;
  periodDeadlineNote: {
    show: boolean;
    daysAfterPeriodEnd: number;
    weeksAfterPeriodEnd: number;
    remDaysAfterPeriodEnd: number;
  };
  rate: {
    state: ReturnType<typeof Calc.rate.of>['state'];
    hiddenBySetting: boolean;
    shouldDisplay: boolean;
    rateUserUnitsPerDay: number | null;
    elapsedDays: number;
    daysNeeded: number | null;
    durationParts: { totalDays: number; weeks: number; days: number };
    etaDate: ISODate | null;
    deadlineDate: ISODate | null;
  };
  childrenSummary: {
    show: boolean;
    unitedCount: number;
    excludedCount: number;
    childrenTargetSumUser: number;
    parentTargetUser: number;
  };
  childrenCards: GoalCardVM[];
  stages: {
    items: StageItemRow[];
    stats: StageStats;
  };
  linkedActions: GoalLinkedActionVM[];
  eligibleActionsToLink: EligibleActionToLinkVM[];
  recentDays: GoalRecentDayVM[];
  totalLoggedUser: number;
  changes: readonly GoalChangeRow[];
  links: readonly GoalLinkRow[];
  completions: readonly GoalCompletionRow[];
  isMeasureLocked: boolean;
  hasProtectedHistory: boolean;
}

function buildGoalRecentDays(
  ctx: CalcContext,
  goal: GoalRow,
): { recentDays: GoalRecentDayVM[]; totalLoggedUser: number } {
  if (goal.measure_type === 'stages') {
    const completedStages = ctx.stages.filter(
      (s) =>
        s.goal_id === goal.id &&
        s.deleted_at === null &&
        s.status === 'done' &&
        s.completed_on !== null,
    );
    const byDate = new Map<ISODate, number>();
    for (const s of completedStages) {
      if (!s.completed_on) continue;
      byDate.set(s.completed_on, (byDate.get(s.completed_on) ?? 0) + 1);
    }
    const sorted = Array.from(byDate.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 10)
      .map(([date, quantityUser]) => ({ date, quantityUser }));
    return { recentDays: sorted, totalLoggedUser: completedStages.length };
  }

  const links = ctx.actionGoalLinks.filter((l) => l.goal_id === goal.id);
  const byDateCanonical = new Map<ISODate, number>();
  const seenActionDates = new Set<string>();

  for (const log of ctx.logs) {
    if (log.voided || log.deleted_at !== null || log.log_date > ctx.today) {
      continue;
    }
    const inWindow = links.some((l) => {
      if (l.action_id !== log.action_id) return false;
      const to = l.to_date ?? ctx.today;
      return log.log_date >= l.from_date && log.log_date <= to;
    });
    if (!inWindow) continue;
    const key = `${log.action_id}|${log.log_date}`;
    if (seenActionDates.has(key)) continue;
    seenActionDates.add(key);

    const qty = Calc.dayTotal(ctx.logs, log.action_id, log.log_date);
    if (qty <= EPSILON) continue;
    byDateCanonical.set(
      log.log_date,
      r4((byDateCanonical.get(log.log_date) ?? 0) + qty),
    );
  }

  let totalCanonical = 0;
  for (const val of byDateCanonical.values()) {
    totalCanonical += val;
  }

  const recentDays = Array.from(byDateCanonical.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 10)
    .map(([date, qtyCanon]) => ({
      date,
      quantityUser: r2(
        toUserUnits(qtyCanon, goal.measure_type, goal.unit_key, goal.unit),
      ),
    }));

  return {
    recentDays,
    totalLoggedUser: r2(
      toUserUnits(totalCanonical, goal.measure_type, goal.unit_key, goal.unit),
    ),
  };
}

export function buildGoalDetailViewModel(
  ctx: CalcContext,
  goalId: string,
  extras: {
    goalChanges: readonly GoalChangeRow[];
    goalLinks: readonly GoalLinkRow[];
    goalCompletions: readonly GoalCompletionRow[];
  },
): GoalDetailViewModel | null {
  const goal = ctx.goals.find(
    (g) => g.id === goalId && g.deleted_at === null,
  );
  if (!goal) return null;

  const period = goal.period_id
    ? (ctx.periods.find(
        (p) => p.id === goal.period_id && p.deleted_at === null,
      ) ?? null)
    : null;
  const parentGoal = goal.parent_goal_id
    ? (ctx.goals.find(
        (g) => g.id === goal.parent_goal_id && g.deleted_at === null,
      ) ?? null)
    : null;

  const periodNameById = new Map<string, string>(
    ctx.periods.filter((p) => p.deleted_at === null).map((p) => [p.id, p.name]),
  );

  const ratioRaw = Calc.ratio.detail(ctx, goal);
  const achievedUser = r2(
    toUserUnits(ratioRaw.achieved, goal.measure_type, goal.unit_key, goal.unit),
  );
  const totalUser = r2(
    toUserUnits(ratioRaw.total, goal.measure_type, goal.unit_key, goal.unit),
  );
  const remainingUser = r2(
    toUserUnits(ratioRaw.remaining, goal.measure_type, goal.unit_key, goal.unit),
  );
  const exceededByUser = r2(
    toUserUnits(
      ratioRaw.exceededBy,
      goal.measure_type,
      goal.unit_key,
      goal.unit,
    ),
  );

  const timeRemaining = buildTimeRemainingVM(goal.deadline, ctx.today);

  // §10.1: Informational note when goal deadline extends past period end
  const daysAfterPeriodEnd =
    period && goal.deadline && goal.deadline > period.ends_on
      ? diffDays(period.ends_on, goal.deadline)
      : 0;
  const afterPeriodParts = splitDaysToWeeks(daysAfterPeriodEnd);

  const paceSummary = buildGoalPaceSummaryVM(ctx, goal);

  // Children summary (§7.9)
  const rawChildren = ctx.goals
    .filter((g) => g.parent_goal_id === goal.id && g.deleted_at === null)
    .sort((a, b) => a.sort_order - b.sort_order);
  const childrenCards = rawChildren.map((c) =>
    buildGoalCardVM(ctx, c, periodNameById),
  );
  const childSum = Calc.ratio.childrenSummary(ctx, goal);

  // Stages (§4.3, ADR-01)
  const stageItems = ctx.stages
    .filter((s) => s.goal_id === goal.id && s.deleted_at === null)
    .sort((a, b) => a.position - b.position);
  const stageStatsResult = Calc.stages(ctx.stages, goal.id);

  // Linked actions (§5.3 #4)
  const currentWs = weekStartOf(ctx.today, ctx.weekStart);
  const linkedActions: GoalLinkedActionVM[] = ctx.actions
    .filter((a) => a.goal_id === goal.id && a.deleted_at === null)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((action) => {
      const weeklyCanon = Calc.snap.target(ctx, action.id, currentWs);
      const weight = Calc.snap.weight(ctx, action.id, currentWs);
      const thisWeekCanon = Calc.points.actionWeekAmount(
        ctx,
        action.id,
        currentWs,
      );
      const openLink = ctx.actionGoalLinks.find(
        (l) =>
          l.action_id === action.id &&
          l.goal_id === goal.id &&
          l.to_date === null,
      );
      return {
        action,
        weeklyTargetUser: r2(
          toUserUnits(
            weeklyCanon,
            action.measure_type,
            action.unit_key,
            action.unit,
          ),
        ),
        weight,
        thisWeekAmountUser: r2(
          toUserUnits(
            thisWeekCanon,
            action.measure_type,
            action.unit_key,
            action.unit,
          ),
        ),
        openLinkFromDate: openLink?.from_date ?? null,
        unlinkPreview: computeUnlinkImpactPreview(ctx, goal, action.id),
      };
    });

  const eligibleActionsToLink: EligibleActionToLinkVM[] =
    goal.status === 'active'
      ? ctx.actions
          .filter(
            (a) =>
              a.deleted_at === null &&
              !a.is_archived &&
              a.goal_id === null &&
              unitsMatch(a, goal),
          )
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((action) => ({
            action,
            weeklyTargetUser: r2(
              toUserUnits(
                Calc.snap.target(ctx, action.id, currentWs),
                action.measure_type,
                action.unit_key,
                action.unit,
              ),
            ),
            weight: Calc.snap.weight(ctx, action.id, currentWs),
            firstLogDate: getActionFirstLogDate(ctx, action.id),
          }))
      : [];

  const { recentDays, totalLoggedUser } = buildGoalRecentDays(ctx, goal);

  const hasLinks = ctx.actionGoalLinks.some((l) => l.goal_id === goal.id);
  const hasDoneStage = stageItems.some((s) => s.completed_on !== null);
  const isMeasureLocked =
    linkedActions.length > 0 ||
    hasLinks ||
    rawChildren.length > 0 ||
    hasDoneStage;
  const hasProtectedHistory = isMeasureLocked || stageItems.length > 0;

  return {
    goal,
    period,
    parentGoal,
    ratio: {
      status: ratioRaw.status,
      achievedUser,
      totalUser,
      remainingUser,
      exceededByUser,
      pct: ratioRaw.pct,
      barWidth: clampBarWidth(ratioRaw.pct),
      isEmptyProgress: ratioRaw.achieved <= EPSILON,
      isCompleted: ratioRaw.isCompleted,
      excludedChildrenCount: ratioRaw.excludedChildrenCount,
    },
    timeRemaining,
    periodDeadlineNote: {
      show: daysAfterPeriodEnd > 0,
      daysAfterPeriodEnd,
      weeksAfterPeriodEnd: afterPeriodParts.weeks,
      remDaysAfterPeriodEnd: afterPeriodParts.days,
    },
    rate: paceSummary,
    childrenSummary: {
      show:
        rawChildren.length > 0 &&
        linkedActions.length === 0 &&
        !hasLinks &&
        goal.measure_type !== 'stages',
      unitedCount: childSum.unitedCount,
      excludedCount: childSum.excludedCount,
      childrenTargetSumUser: r2(
        toUserUnits(
          childSum.childrenTargetSum,
          goal.measure_type,
          goal.unit_key,
          goal.unit,
        ),
      ),
      parentTargetUser: r2(
        toUserUnits(
          childSum.parentTarget,
          goal.measure_type,
          goal.unit_key,
          goal.unit,
        ),
      ),
    },
    childrenCards,
    stages: {
      items: stageItems,
      stats: stageStatsResult,
    },
    linkedActions,
    eligibleActionsToLink,
    recentDays,
    totalLoggedUser,
    changes: extras.goalChanges.filter((c) => c.goal_id === goal.id),
    links: extras.goalLinks.filter((l) => l.goal_id === goal.id),
    completions: extras.goalCompletions.filter((c) => c.goal_id === goal.id),
    isMeasureLocked,
    hasProtectedHistory,
  };
}

/* -------------------------------------------------------------------------- */
/*  Periods Screen View Model (§5.8)                                          */
/* -------------------------------------------------------------------------- */

export interface PeriodServingActionVM {
  id: string;
  name: string;
  goalId: string;
  goalName: string;
  unit: string;
  weeklyTargetUser: number;
  thisWeekAmountUser: number;
}

export interface PeriodDetailVM {
  period: PeriodRow;
  isEnded: boolean;
  isCurrent: boolean;
  mainGoal: GoalRow | null;
  mainGoalCard: GoalCardVM | null;
  subGoals: GoalCardVM[];
  servingActions: PeriodServingActionVM[];
  progress: PeriodBarVM;
  goals: GoalCardVM[];
  allGoalsCount: number;
  otherPeriodsForMove: PeriodRow[];
}

export interface PeriodsViewModel {
  activePeriods: PeriodDetailVM[];
  archivedPeriods: PeriodDetailVM[];
  selectedPeriod: PeriodDetailVM | null;
  currentYear: number;
}

export function buildPeriodsViewModel(
  ctx: CalcContext,
  selectedPeriodId: string | null,
): PeriodsViewModel {
  const currentWs = weekStartOf(ctx.today, ctx.weekStart);
  const nonDeleted = ctx.periods
    .filter((p) => p.deleted_at === null)
    .sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const periodNameById = new Map<string, string>(
    nonDeleted.map((p) => [p.id, p.name]),
  );

  const details: PeriodDetailVM[] = nonDeleted.map((period) => {
    const periodGoals = ctx.goals
      .filter((g) => g.period_id === period.id && g.deleted_at === null)
      .sort((a, b) => a.sort_order - b.sort_order);
    const goalById = new Map<string, GoalRow>(periodGoals.map((g) => [g.id, g]));
    const activeGoalCards = periodGoals
      .filter((g) => g.status === 'active')
      .map((g) => buildGoalCardVM(ctx, g, periodNameById));
    const mainGoal = period.main_goal_id
      ? (periodGoals.find((g) => g.id === period.main_goal_id) ?? null)
      : null;
    const mainGoalCard = mainGoal
      ? (activeGoalCards.find((c) => c.goal.id === mainGoal.id) ??
        buildGoalCardVM(ctx, mainGoal, periodNameById))
      : null;
    const subGoals = mainGoal
      ? activeGoalCards.filter((c) => c.goal.id !== mainGoal.id)
      : activeGoalCards;

    const servingActions: PeriodServingActionVM[] = ctx.actions
      .filter(
        (a) =>
          a.deleted_at === null &&
          !a.is_archived &&
          a.goal_id !== null &&
          goalById.has(a.goal_id),
      )
      .sort(
        (a, b) =>
          a.sort_order - b.sort_order ||
          a.created_at.localeCompare(b.created_at),
      )
      .map((action) => {
        const linkedGoal = goalById.get(action.goal_id!)!;
        const weeklyCanon = Calc.snap.target(ctx, action.id, currentWs);
        const thisWeekCanon = Calc.points.actionWeekAmount(
          ctx,
          action.id,
          currentWs,
        );
        return {
          id: action.id,
          name: action.name,
          goalId: linkedGoal.id,
          goalName: linkedGoal.name,
          unit: action.unit,
          weeklyTargetUser: r2(
            toUserUnits(
              weeklyCanon,
              action.measure_type,
              action.unit_key,
              action.unit,
            ),
          ),
          thisWeekAmountUser: r2(
            toUserUnits(
              thisWeekCanon,
              action.measure_type,
              action.unit_key,
              action.unit,
            ),
          ),
        };
      });

    return {
      period,
      isEnded: period.ends_on < ctx.today,
      isCurrent:
        ctx.today >= period.starts_on && ctx.today <= period.ends_on,
      mainGoal,
      mainGoalCard,
      subGoals,
      servingActions,
      progress: buildPeriodBarVM(ctx, period),
      goals: activeGoalCards,
      allGoalsCount: periodGoals.length,
      otherPeriodsForMove: nonDeleted.filter(
        (p) => p.id !== period.id && !p.is_archived,
      ),
    };
  });

  const activePeriods = details.filter((d) => !d.period.is_archived);
  const archivedPeriods = details.filter((d) => d.period.is_archived);

  let selectedPeriod: PeriodDetailVM | null = null;
  if (selectedPeriodId) {
    selectedPeriod =
      details.find((d) => d.period.id === selectedPeriodId) ?? null;
  }
  if (!selectedPeriod) {
    selectedPeriod =
      activePeriods.find((d) => d.isCurrent) ??
      activePeriods[0] ??
      archivedPeriods[0] ??
      null;
  }

  const currentYear = Number(ctx.today.slice(0, 4)) || 2027;

  return {
    activePeriods,
    archivedPeriods,
    selectedPeriod,
    currentYear,
  };
}

/* -------------------------------------------------------------------------- */
/*  Habits Screen View Model (§5.9)                                           */
/* -------------------------------------------------------------------------- */

export type HabitsFilterMode =
  | 'all'
  | 'linked'
  | 'standalone'
  | 'paused'
  | 'archived';

export interface HabitListItemVM {
  action: ActionRow;
  goalName: string | null;
  goalId: string | null;
  weeklyTargetUser: number;
  weight: number;
  weeklyPointsPreview: number;
  inputStepUser: number;
  thisWeekAmountUser: number;
  exceptions: ActionExceptionRow[];
  isMeasureLocked: boolean;
  hasLogs: boolean;
  firstLogDate: ISODate | null;
  eligibleGoals: GoalRow[];
  unlinkPreview: UnlinkImpactPreview | null;
  canMoveUp: boolean;
  canMoveDown: boolean;
}

export interface HabitGoalGroupVM {
  goalId: string;
  goalName: string;
  goalPct: number | null;
  items: HabitListItemVM[];
}

export interface HabitsGroupedVM {
  linkedGroups: HabitGoalGroupVM[];
  standaloneItems: HabitListItemVM[];
}

export interface HabitsListViewModel {
  items: HabitListItemVM[];
  groupedHabits: HabitsGroupedVM;
  totalCount: number;
  countsByFilter: Record<HabitsFilterMode, number>;
}

export function buildHabitsListViewModel(
  ctx: CalcContext,
  options: { search: string; filter: HabitsFilterMode },
): HabitsListViewModel {
  const currentWs = weekStartOf(ctx.today, ctx.weekStart);
  const allNonDeleted = ctx.actions
    .filter((a) => a.deleted_at === null)
    .sort(
      (a, b) =>
        a.sort_order - b.sort_order ||
        a.created_at.localeCompare(b.created_at),
    );

  const activeGoals = ctx.goals.filter(
    (g) => g.deleted_at === null && g.status === 'active',
  );
  const goalById = new Map<string, GoalRow>(
    ctx.goals.filter((g) => g.deleted_at === null).map((g) => [g.id, g]),
  );

  const countsByFilter: Record<HabitsFilterMode, number> = {
    all: allNonDeleted.filter((a) => !a.is_archived).length,
    linked: allNonDeleted.filter((a) => !a.is_archived && a.goal_id !== null)
      .length,
    standalone: allNonDeleted.filter(
      (a) => !a.is_archived && a.goal_id === null,
    ).length,
    paused: allNonDeleted.filter((a) => !a.is_archived && a.is_paused).length,
    archived: allNonDeleted.filter((a) => a.is_archived).length,
  };

  const query = options.search.trim().toLowerCase();
  const filtered = allNonDeleted.filter((a) => {
    if (query && !a.name.toLowerCase().includes(query)) return false;
    switch (options.filter) {
      case 'all':
        return !a.is_archived;
      case 'linked':
        return !a.is_archived && a.goal_id !== null;
      case 'standalone':
        return !a.is_archived && a.goal_id === null;
      case 'paused':
        return !a.is_archived && a.is_paused;
      case 'archived':
        return a.is_archived;
    }
  });

  const items: HabitListItemVM[] = filtered.map((action, idx) => {
    const goal = action.goal_id ? (goalById.get(action.goal_id) ?? null) : null;
    const weeklyCanon = Calc.snap.target(ctx, action.id, currentWs);
    const weight = Calc.snap.weight(ctx, action.id, currentWs);
    const thisWeekCanon = Calc.points.actionWeekAmount(
      ctx,
      action.id,
      currentWs,
    );
    const exceptions = ctx.actionExceptions
      .filter((ex) => ex.action_id === action.id && ex.deleted_at === null)
      .sort((a, b) => b.from_date.localeCompare(a.from_date));
    const hasLogs = ctx.logs.some(
      (l) => l.action_id === action.id && l.deleted_at === null,
    );
    const hasLinks = ctx.actionGoalLinks.some((l) => l.action_id === action.id);
    const isMeasureLocked =
      action.goal_id !== null ||
      hasLinks ||
      ctx.logs.some(
        (l) =>
          l.action_id === action.id && !l.voided && l.deleted_at === null,
      );

    const weeklyTargetUser = r2(
      toUserUnits(
        weeklyCanon,
        action.measure_type,
        action.unit_key,
        action.unit,
      ),
    );
    return {
      action,
      goalName: goal?.name ?? null,
      goalId: goal?.id ?? null,
      weeklyTargetUser,
      weight,
      weeklyPointsPreview: computeWeeklyPointsPreview(weeklyTargetUser, weight),
      inputStepUser: r4(
        toUserUnits(
          action.input_step,
          action.measure_type,
          action.unit_key,
          action.unit,
        ),
      ),
      thisWeekAmountUser: r2(
        toUserUnits(
          thisWeekCanon,
          action.measure_type,
          action.unit_key,
          action.unit,
        ),
      ),
      exceptions,
      isMeasureLocked,
      hasLogs,
      firstLogDate: getActionFirstLogDate(ctx, action.id),
      eligibleGoals: activeGoals.filter((g) => unitsMatch(action, g)),
      unlinkPreview: goal
        ? computeUnlinkImpactPreview(ctx, goal, action.id)
        : null,
      canMoveUp: idx > 0,
      canMoveDown: idx < filtered.length - 1,
    };
  });

  const groupMap = new Map<string, HabitGoalGroupVM>();
  const standaloneItems: HabitListItemVM[] = [];

  for (const item of items) {
    if (item.goalId && item.goalName) {
      let group = groupMap.get(item.goalId);
      if (!group) {
        const goalRow = goalById.get(item.goalId) ?? null;
        const goalPct = goalRow ? Calc.ratio.detail(ctx, goalRow).pct : null;
        group = {
          goalId: item.goalId,
          goalName: item.goalName,
          goalPct,
          items: [],
        };
        groupMap.set(item.goalId, group);
      }
      group.items.push(item);
    } else {
      standaloneItems.push(item);
    }
  }

  return {
    items,
    groupedHabits: {
      linkedGroups: Array.from(groupMap.values()),
      standaloneItems,
    },
    totalCount: allNonDeleted.length,
    countsByFilter,
  };
}

/* -------------------------------------------------------------------------- */
/*  In-App Calm Reminders (Zero External Notifications — §9)                  */
/* -------------------------------------------------------------------------- */

export function shouldShowWeeklyExportReminder(
  profile: ProfileRow | null,
  ctx: CalcContext,
): boolean {
  if (!profile || !profile.export_reminder) return false;
  const hasAnyLiveLog = ctx.logs.some((l) => !l.voided && l.deleted_at === null);
  if (!hasAnyLiveLog) return false;
  if (!profile.last_export_at) {
    // Wait until at least 7 days after onboarding so new users aren't nagged on day 1
    if (!profile.onboarded_at) return false;
    const onboardedDate = localDateInTimezone(
      new Date(profile.onboarded_at),
      ctx.timezone,
    );
    return diffDays(onboardedDate, ctx.today) >= 7;
  }
  const lastExportDate = localDateInTimezone(
    new Date(profile.last_export_at),
    ctx.timezone,
  );
  return diffDays(lastExportDate, ctx.today) >= 7;
}
