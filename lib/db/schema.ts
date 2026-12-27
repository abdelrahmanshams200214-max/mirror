import Dexie, { type Table } from 'dexie';
import type {
  OutboxOperation,
  OutboxStatus,
} from '@/lib/data/constants';
import type {
  ActionAdjustmentRow,
  ActionExceptionRow,
  ActionGoalLinkRow,
  ActionRow,
  ActionTargetRow,
  Database,
  DayMarkRow,
  ExportSnapshotRow,
  GoalChangeRow,
  GoalCompletionRow,
  GoalLinkRow,
  GoalRow,
  GoalWeekSnapshotRow,
  LogRow,
  NegativeHabitRow,
  NegativeOccurrenceRow,
  PeriodRow,
  ProfileRow,
  PublicTableName,
  StageItemRow,
  SyncConflictRow,
  TemplateRow,
  TimerSessionRow,
  WeekSnapshotRow,
  WeekTargetRow,
} from '@/lib/supabase/types';

export interface OutboxEntry {
  /** Auto-incrementing monotonic local sequence preserving causal FK order (ADR-16 #1). */
  seq?: number;
  client_mutation_id: string;
  table: PublicTableName;
  row_id: string;
  op: OutboxOperation;
  payload: Record<string, unknown>;
  status: OutboxStatus;
  attempts: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface MetaEntry {
  key: string;
  value: string;
  updated_at: string;
}

export type TableRowOf<T extends PublicTableName> =
  Database['public']['Tables'][T]['Row'];

/**
 * Dexie v1 local-first database mirroring all 23 Supabase tables
 * plus causal `outbox` (`++seq`, `&client_mutation_id`) and `meta` cursor store (ADR-16).
 */
export class MirrorDatabase extends Dexie {
  profiles!: Table<ProfileRow, string>;
  periods!: Table<PeriodRow, string>;
  goals!: Table<GoalRow, string>;
  stage_items!: Table<StageItemRow, string>;
  actions!: Table<ActionRow, string>;
  action_goal_links!: Table<ActionGoalLinkRow, string>;
  action_targets!: Table<ActionTargetRow, string>;
  logs!: Table<LogRow, string>;
  week_targets!: Table<WeekTargetRow, string>;
  week_snapshots!: Table<WeekSnapshotRow, string>;
  goal_week_snapshots!: Table<GoalWeekSnapshotRow, string>;
  goal_completions!: Table<GoalCompletionRow, string>;
  day_marks!: Table<DayMarkRow, string>;
  action_exceptions!: Table<ActionExceptionRow, string>;
  goal_links!: Table<GoalLinkRow, string>;
  negative_habits!: Table<NegativeHabitRow, string>;
  negative_occurrences!: Table<NegativeOccurrenceRow, string>;
  templates!: Table<TemplateRow, string>;
  timer_sessions!: Table<TimerSessionRow, string>;
  goal_changes!: Table<GoalChangeRow, string>;
  action_adjustments!: Table<ActionAdjustmentRow, string>;
  export_snapshots!: Table<ExportSnapshotRow, string>;
  sync_conflicts!: Table<SyncConflictRow, string>;
  outbox!: Table<OutboxEntry, number>;
  meta!: Table<MetaEntry, string>;

  constructor(name = 'mirror_db') {
    super(name);

    this.version(1).stores({
      profiles: 'id, updated_at, [id+sync_seq]',
      periods:
        'id, user_id, [user_id+starts_on], [user_id+sync_seq], updated_at, deleted_at',
      goals:
        'id, user_id, period_id, parent_goal_id, [user_id+status], [user_id+sync_seq], updated_at, deleted_at',
      stage_items:
        'id, user_id, goal_id, [goal_id+position], [user_id+sync_seq], updated_at, deleted_at',
      actions:
        'id, user_id, goal_id, [user_id+sort_order], [user_id+sync_seq], updated_at, deleted_at',
      action_goal_links:
        'id, user_id, action_id, goal_id, [action_id+from_date], [goal_id+from_date], [user_id+sync_seq], updated_at',
      action_targets:
        'id, user_id, action_id, [action_id+effective_from], [user_id+sync_seq], updated_at',
      logs: 'id, user_id, action_id, stage_id, log_date, [action_id+log_date], [user_id+log_date], [user_id+sync_seq], client_mutation_id, updated_at, deleted_at',
      week_targets:
        'id, user_id, action_id, week_start, [action_id+week_start], [user_id+week_start], [user_id+sync_seq], updated_at',
      week_snapshots:
        'id, user_id, week_start, [user_id+week_start], [user_id+sync_seq], updated_at',
      goal_week_snapshots:
        'id, user_id, goal_id, week_start, [goal_id+week_start], [user_id+sync_seq], updated_at',
      goal_completions:
        'id, user_id, goal_id, [goal_id+reached_on], [user_id+sync_seq], deleted_at',
      day_marks:
        'id, user_id, day_date, [user_id+day_date], [user_id+sync_seq], updated_at, deleted_at',
      action_exceptions:
        'id, user_id, action_id, [action_id+from_date], [user_id+sync_seq], updated_at, deleted_at',
      goal_links:
        'id, user_id, goal_id, [goal_id+position], [user_id+sync_seq], updated_at, deleted_at',
      negative_habits:
        'id, user_id, status, [user_id+sort_order], [user_id+sync_seq], updated_at, deleted_at',
      negative_occurrences:
        'id, user_id, negative_id, log_date, [negative_id+log_date], [user_id+log_date], [user_id+sync_seq], updated_at, deleted_at',
      templates:
        'id, user_id, kind, [user_id+sync_seq], updated_at, deleted_at',
      timer_sessions:
        'id, user_id, action_id, [user_id+status], [user_id+sync_seq], updated_at',
      goal_changes:
        'id, user_id, goal_id, [goal_id+changed_at], [user_id+sync_seq]',
      action_adjustments:
        'id, user_id, action_id, [user_id+sync_seq]',
      export_snapshots: 'id, user_id, [user_id+sync_seq]',
      sync_conflicts:
        'id, user_id, [user_id+created_at], [user_id+sync_seq]',
      outbox: '++seq, &client_mutation_id, status, [table+row_id], created_at',
      meta: 'key',
    });
  }
}

let singletonDb: MirrorDatabase | null = null;

/** Returns the default browser singleton MirrorDatabase instance. */
export function getMirrorDb(): MirrorDatabase {
  if (!singletonDb) {
    singletonDb = new MirrorDatabase('mirror_db');
  }
  return singletonDb;
}

/** Creates an isolated MirrorDatabase instance (recommended for tests). */
export function createMirrorDatabase(name: string): MirrorDatabase {
  return new MirrorDatabase(name);
}

/** Typed table accessor for dynamic repository operations. */
export function getEntityTable<T extends PublicTableName>(
  db: MirrorDatabase,
  tableName: T,
): Table<TableRowOf<T>, string> {
  return db[tableName] as unknown as Table<TableRowOf<T>, string>;
}
