import {
  type CalcContext,
  type ISODate,
  localDateInTimezone,
} from '@/lib/calc/date';
import type {
  ActionExceptionRow,
  ActionGoalLinkRow,
  ActionRow,
  ActionTargetRow,
  DayMarkRow,
  GoalRow,
  GoalWeekSnapshotRow,
  LogRow,
  NegativeHabitRow,
  NegativeOccurrenceRow,
  PeriodRow,
  ProfileRow,
  StageItemRow,
  WeekSnapshotRow,
  WeekTargetRow,
} from '@/lib/supabase/types';
import { DEFAULT_TIMEZONE, DEFAULT_WEEK_START } from './constants';

export interface LocalDatabaseSnapshot {
  profile: ProfileRow | null;
  periods: readonly PeriodRow[];
  goals: readonly GoalRow[];
  stages: readonly StageItemRow[];
  actions: readonly ActionRow[];
  actionGoalLinks: readonly ActionGoalLinkRow[];
  actionTargets: readonly ActionTargetRow[];
  logs: readonly LogRow[];
  weekTargets: readonly WeekTargetRow[];
  weekSnapshots: readonly WeekSnapshotRow[];
  goalWeekSnapshots: readonly GoalWeekSnapshotRow[];
  dayMarks: readonly DayMarkRow[];
  actionExceptions: readonly ActionExceptionRow[];
  negativeHabits: readonly NegativeHabitRow[];
  negativeOccurrences: readonly NegativeOccurrenceRow[];
}

/**
 * Pure mapper assembling an immutable `CalcContext` from local Dexie rows.
 * Contains zero domain math — all calculations live in `lib/calc/`.
 */
export function buildCalcContextFromSnapshot(
  snapshot: LocalDatabaseSnapshot,
  options?: { now?: Date; todayOverride?: ISODate },
): CalcContext {
  const timezone = snapshot.profile?.timezone ?? DEFAULT_TIMEZONE;
  const weekStart = snapshot.profile?.week_start ?? DEFAULT_WEEK_START;
  const restWeekday = snapshot.profile?.rest_weekday ?? null;
  const showRate = snapshot.profile?.show_rate ?? true;
  const today =
    options?.todayOverride ??
    localDateInTimezone(options?.now ?? new Date(), timezone);

  return {
    today,
    timezone,
    weekStart,
    restWeekday,
    showRate,
    periods: snapshot.periods,
    goals: snapshot.goals,
    stages: snapshot.stages,
    actions: snapshot.actions,
    actionGoalLinks: snapshot.actionGoalLinks,
    actionTargets: snapshot.actionTargets,
    logs: snapshot.logs,
    weekTargets: snapshot.weekTargets,
    weekSnapshots: snapshot.weekSnapshots,
    goalWeekSnapshots: snapshot.goalWeekSnapshots,
    dayMarks: snapshot.dayMarks,
    actionExceptions: snapshot.actionExceptions,
    negativeHabits: snapshot.negativeHabits,
    negativeOccurrences: snapshot.negativeOccurrences,
  };
}

export interface GoalListItem {
  id: string;
  name: string;
  measureType: GoalRow['measure_type'];
  unit: string;
  unitKey: string | null;
  status: GoalRow['status'];
  periodId: string | null;
  parentGoalId: string | null;
  deadline: string | null;
  isFavorite: boolean;
}

export function toGoalListItem(row: GoalRow): GoalListItem {
  return {
    id: row.id,
    name: row.name,
    measureType: row.measure_type,
    unit: row.unit,
    unitKey: row.unit_key,
    status: row.status,
    periodId: row.period_id,
    parentGoalId: row.parent_goal_id,
    deadline: row.deadline,
    isFavorite: row.is_favorite,
  };
}

export interface ActionListItem {
  id: string;
  name: string;
  goalId: string | null;
  measureType: ActionRow['measure_type'];
  unit: string;
  unitKey: string | null;
  recurrence: ActionRow['recurrence'];
  isPaused: boolean;
  isArchived: boolean;
}

export function toActionListItem(row: ActionRow): ActionListItem {
  return {
    id: row.id,
    name: row.name,
    goalId: row.goal_id,
    measureType: row.measure_type,
    unit: row.unit,
    unitKey: row.unit_key,
    recurrence: row.recurrence,
    isPaused: row.is_paused,
    isArchived: row.is_archived,
  };
}
