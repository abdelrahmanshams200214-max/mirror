import type { CalcContext, ISODate } from '@/lib/calc/date';
import { buildCalcContextFromSnapshot } from '@/lib/data/mappers';
import type { MirrorDatabase } from '@/lib/db/schema';
import type {
  ActionAdjustmentRow,
  ExportSnapshotRow,
  GoalChangeRow,
  GoalCompletionRow,
  GoalLinkRow,
  ProfileRow,
  SyncConflictRow,
  TemplateRow,
  TimerSessionRow,
} from '@/lib/supabase/types';
import { getActiveUserId } from './base';

export * from './base';
export * from './periods';
export * from './goals';
export * from './stage-items';
export * from './actions';
export * from './action-adjustments';
export * from './action-goal-links';
export * from './logs';
export * from './day-marks';
export * from './negatives';
export * from './snapshots';
export * from './timer-sessions';
export * from './templates';

export interface AppLocalState {
  activeUserId: string;
  profile: ProfileRow | null;
  ctx: CalcContext;
  goalChanges: readonly GoalChangeRow[];
  actionAdjustments: readonly ActionAdjustmentRow[];
  goalLinks: readonly GoalLinkRow[];
  goalCompletions: readonly GoalCompletionRow[];
  templates: readonly TemplateRow[];
  timerSessions: readonly TimerSessionRow[];
  exportSnapshots: readonly ExportSnapshotRow[];
  syncConflicts: readonly SyncConflictRow[];
  pendingOutboxCount: number;
  meta: Readonly<Record<string, string>>;
}

/** Loads all user rows from Dexie and projects an immutable `CalcContext` plus UI metadata in one batch. */
export async function loadAppState(
  db: MirrorDatabase,
  options?: { userId?: string; now?: Date; todayOverride?: ISODate },
): Promise<AppLocalState> {
  const userId = options?.userId ?? (await getActiveUserId(db));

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
    goalChanges,
    actionAdjustments,
    goalLinks,
    goalCompletions,
    templates,
    timerSessions,
    exportSnapshots,
    syncConflicts,
    pendingOutboxCount,
    metaEntries,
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
    db.goal_changes.where('user_id').equals(userId).toArray(),
    db.action_adjustments.where('user_id').equals(userId).toArray(),
    db.goal_links.where('user_id').equals(userId).toArray(),
    db.goal_completions.where('user_id').equals(userId).toArray(),
    db.templates.where('user_id').equals(userId).toArray(),
    db.timer_sessions.where('user_id').equals(userId).toArray(),
    db.export_snapshots.where('user_id').equals(userId).toArray(),
    db.sync_conflicts.where('user_id').equals(userId).toArray(),
    db.outbox.count(),
    db.meta.toArray(),
  ]);

  const ctx = buildCalcContextFromSnapshot(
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

  const meta: Record<string, string> = {};
  for (const entry of metaEntries) {
    meta[entry.key] = entry.value;
  }

  return {
    activeUserId: userId,
    profile: profile ?? null,
    ctx,
    goalChanges: goalChanges.sort((a, b) =>
      b.changed_at.localeCompare(a.changed_at),
    ),
    actionAdjustments: actionAdjustments.sort((a, b) =>
      b.created_at !== a.created_at
        ? b.created_at.localeCompare(a.created_at)
        : b.id.localeCompare(a.id),
    ),
    goalLinks: goalLinks
      .filter((l) => l.deleted_at === null)
      .sort((a, b) => a.position - b.position),
    goalCompletions: goalCompletions.filter((c) => c.deleted_at === null),
    templates: templates
      .filter((t) => t.deleted_at === null)
      .sort((a, b) =>
        b.created_at !== a.created_at
          ? b.created_at.localeCompare(a.created_at)
          : b.id.localeCompare(a.id),
      ),
    timerSessions: timerSessions.sort((a, b) =>
      a.started_at !== b.started_at
        ? a.started_at.localeCompare(b.started_at)
        : a.id.localeCompare(b.id),
    ),
    exportSnapshots: exportSnapshots.sort((a, b) =>
      b.created_at.localeCompare(a.created_at),
    ),
    syncConflicts: syncConflicts.sort((a, b) =>
      b.created_at.localeCompare(a.created_at),
    ),
    pendingOutboxCount,
    meta,
  };
}

/** Loads all user rows from Dexie and projects an immutable `CalcContext`. */
export async function loadCalcContext(
  db: MirrorDatabase,
  options?: { userId?: string; now?: Date; todayOverride?: ISODate },
): Promise<CalcContext> {
  const state = await loadAppState(db, options);
  return state.ctx;
}
