export * from './date';
export * from './units';
export * from './day-total';
export * from './expected-days';
export * from './snap';
export * from './stages';
export * from './negatives';
export * from './ratio';
export * from './points';
export * from './streak';
export * from './consistency';
export * from './rate';
export * from './stalled';
export * from './obstacles';

import * as consistencyMod from './consistency';
import * as dateMod from './date';
import * as dayTotalMod from './day-total';
import * as expectedDaysMod from './expected-days';
import * as negativesMod from './negatives';
import * as obstaclesMod from './obstacles';
import * as pointsMod from './points';
import * as rateMod from './rate';
import * as ratioMod from './ratio';
import * as snapMod from './snap';
import * as stagesMod from './stages';
import * as stalledMod from './stalled';
import * as streakMod from './streak';
import * as unitsMod from './units';

/**
 * Unified pure calculation facade preserving the 6 core groups from §2.2
 * (`points`, `ratio`, `streak`, `consistency`, `rate`, `snap`) alongside
 * ledger, recurrence, stages, negatives, stalled, obstacles, date, and units helpers.
 */
export const Calc = {
  points: {
    week: pointsMod.weekPoints,
    target: pointsMod.weekTargetPoints,
    pct: pointsMod.weekPct,
    score: pointsMod.weekScore,
    day: pointsMod.dayPoints,
    deduction: negativesMod.weekDeduction,
    actionWeekAmount: pointsMod.actionWeekAmount,
    actionWeekPoints: pointsMod.actionWeekPoints,
  },
  ratio: {
    goal: ratioMod.goalPct,
    detail: ratioMod.goalRatio,
    sum: ratioMod.goalSum,
    ownSum: ratioMod.ownGoalSum,
    remaining: ratioMod.goalRemaining,
    total: ratioMod.goalTotal,
    period: ratioMod.periodProgress,
    childrenSummary: ratioMod.childrenTargetSummary,
    timeRemainingDays: ratioMod.timeRemainingDays,
  },
  streak: {
    action: streakMod.dayStreak,
    longestDay: streakMod.longestDayStreak,
    week: streakMod.weekStreak,
    longestWeek: streakMod.longestWeekStreak,
    cycle: streakMod.cycleRegularity,
    habit: streakMod.habitStreak,
    bestByKind: streakMod.bestStreaksByKind,
  },
  consistency: {
    value: consistencyMod.consistencyValue,
    detail: consistencyMod.consistencyDetail,
    action: consistencyMod.actionConsistency,
    dayStatus: consistencyMod.dayStatus,
  },
  rate: {
    of: rateMod.goalRate,
    firstLogDate: rateMod.goalFirstLogDate,
  },
  snap: {
    closed: snapMod.isWeekClosed,
    weekTarget: snapMod.getWeekTargetSnap,
    week: snapMod.getWeekSnap,
    goalWeek: snapMod.getGoalWeekSnap,
    targetLive: snapMod.resolveActionTargetLive,
    target: snapMod.resolveActionTarget,
    weight: snapMod.resolveWeekWeight,
    goalTotal: snapMod.resolveWeekGoalTotal,
  },
  dayTotal: dayTotalMod.dayTotal,
  expectedDays: expectedDaysMod,
  stages: stagesMod.stageStats,
  negatives: negativesMod,
  stalled: stalledMod,
  obstacles: obstaclesMod.obstacleStats,
  date: dateMod,
  units: unitsMod,
} as const;
