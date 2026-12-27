import type { CalcContext, ISODate } from '@/lib/calc/date';
import { LOCAL_USER_ID } from '@/lib/data/constants';
import { buildCalcContextFromSnapshot } from '@/lib/data/mappers';
import type { MirrorDatabase } from '@/lib/db/schema';

export * from './base';
export * from './periods';
export * from './goals';
export * from './stage-items';
export * from './actions';
export * from './action-goal-links';
export * from './logs';
export * from './day-marks';
export * from './negatives';
export * from './snapshots';
export * from './timer-sessions';
export * from './templates';

/** Loads all user rows from Dexie and projects an immutable `CalcContext`. */
export async function loadCalcContext(
  db: MirrorDatabase,
  options?: { userId?: string; now?: Date; todayOverride?: ISODate },
): Promise<CalcContext> {
  const userId = options?.userId ?? LOCAL_USER_ID;

  const [
    profile,
    periods,
    goals,
    stages,
    actions,
    actionGoalLinks,
    actionTargets,
    logs,
    weekTargets,
    weekSnapshots,
    goalWeekSnapshots,
    dayMarks,
    actionExceptions,
    negativeHabits,
    negativeOccurrences,
  ] = await Promise.all([
    db.profiles.get(userId),
    db.periods.where('user_id').equals(userId).toArray(),
    db.goals.where('user_id').equals(userId).toArray(),
    db.stage_items.where('user_id').equals(userId).toArray(),
    db.actions.where('user_id').equals(userId).toArray(),
    db.action_goal_links.where('user_id').equals(userId).toArray(),
    db.action_targets.where('user_id').equals(userId).toArray(),
    db.logs.where('user_id').equals(userId).toArray(),
    db.week_targets.where('user_id').equals(userId).toArray(),
    db.week_snapshots.where('user_id').equals(userId).toArray(),
    db.goal_week_snapshots.where('user_id').equals(userId).toArray(),
    db.day_marks.where('user_id').equals(userId).toArray(),
    db.action_exceptions.where('user_id').equals(userId).toArray(),
    db.negative_habits.where('user_id').equals(userId).toArray(),
    db.negative_occurrences.where('user_id').equals(userId).toArray(),
  ]);

  return buildCalcContextFromSnapshot(
    {
      profile: profile ?? null,
      periods,
      goals,
      stages,
      actions,
      actionGoalLinks,
      actionTargets,
      logs,
      weekTargets,
      weekSnapshots,
      goalWeekSnapshots,
      dayMarks,
      actionExceptions,
      negativeHabits,
      negativeOccurrences,
    },
    { now: options?.now, todayOverride: options?.todayOverride },
  );
}
