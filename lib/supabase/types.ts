export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type MeasureType = 'count' | 'duration' | 'stages';
export type GoalStatus = 'active' | 'paused' | 'archived' | 'abandoned';
export type StageStatus = 'active' | 'done' | 'cancelled';
export type RecurrenceType =
  | 'daily'
  | 'weekly_count'
  | 'specific_days'
  | 'interval_days';
export type LogKind = 'entry' | 'correction';
export type LogSource = 'manual' | 'timer' | 'migrated';
export type LogScope = 'row' | 'day';
export type DayMarkKind = 'rest' | 'justified';
export type DayMarkReason = 'travel' | 'illness' | 'busy' | 'other' | 'none';
export type ExceptionReason = 'travel' | 'illness' | 'busy' | 'other';
export type NegativeStatus = 'active' | 'archived';
export type NegativeReason =
  | 'travel'
  | 'busy'
  | 'illness'
  | 'fatigue'
  | 'none'
  | 'other';
export type TemplateKind = 'goal' | 'action';
export type TimerSessionStatus = 'running' | 'done' | 'discarded';
export type AdjustmentKind =
  | 'target_down'
  | 'pause'
  | 'move'
  | 'dismiss'
  | 'manual';
export type AdjustmentSource = 'struggling_prompt' | 'user';
export type WeekSnapshotReason = 'log' | 'close' | 'test';
export type AppLocaleCode = 'ar' | 'en';

export interface ProfileRow {
  id: string;
  locale: AppLocaleCode;
  timezone: string;
  week_start: number;
  rest_weekday: number | null;
  show_rate: boolean;
  schema_version: number;
  onboarded_at: string | null;
  last_export_at: string | null;
  export_reminder: boolean;
  created_at: string;
  updated_at: string;
  server_updated_at: string;
  sync_seq: number;
}

export interface PeriodRow {
  id: string;
  user_id: string;
  name: string;
  starts_on: string;
  ends_on: string;
  sort_order: number;
  note: string | null;
  main_goal_id: string | null;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  server_updated_at: string;
  sync_seq: number;
}

export interface GoalRow {
  id: string;
  user_id: string;
  period_id: string | null;
  parent_goal_id: string | null;
  name: string;
  note: string | null;
  measure_type: MeasureType;
  unit: string;
  total_target: number;
  deadline: string | null;
  status: GoalStatus;
  paused_from: string | null;
  paused_until: string | null;
  deadline_shifted: boolean;
  is_favorite: boolean;
  unit_key: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  server_updated_at: string;
  sync_seq: number;
}

export interface StageItemRow {
  id: string;
  user_id: string;
  goal_id: string;
  name: string;
  position: number;
  due_on: string | null;
  status: StageStatus;
  completed_on: string | null;
  cancelled_on: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  server_updated_at: string;
  sync_seq: number;
}

export interface ActionRow {
  id: string;
  user_id: string;
  goal_id: string | null;
  measure_type: MeasureType;
  unit: string;
  name: string;
  recurrence: RecurrenceType;
  days_of_week: number[] | null;
  times_per_week: number | null;
  interval_days: number | null;
  interval_anchor: string | null;
  starts_on: string;
  input_step: number;
  is_paused: boolean;
  paused_until: string | null;
  sort_order: number;
  unit_key: string | null;
  is_archived: boolean;
  stalled_ack_on: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  server_updated_at: string;
  sync_seq: number;
}

export interface ActionGoalLinkRow {
  id: string;
  user_id: string;
  action_id: string;
  goal_id: string;
  from_date: string;
  to_date: string | null;
  created_at: string;
  updated_at: string;
  server_updated_at: string;
  sync_seq: number;
}

export interface ActionTargetRow {
  id: string;
  user_id: string;
  action_id: string;
  effective_from: string;
  weekly_target: number;
  points_weight: number;
  created_at: string;
  updated_at: string;
  server_updated_at: string;
  sync_seq: number;
}

export interface LogRow {
  id: string;
  user_id: string;
  action_id: string;
  stage_id: string | null;
  log_date: string;
  logged_at: string;
  server_at: string;
  quantity: number;
  kind: LogKind;
  source: LogSource;
  scope: LogScope | null;
  supersedes: string[];
  voided: boolean;
  voided_at: string | null;
  edited_at: string | null;
  seq: number;
  note: string | null;
  client_mutation_id: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  server_updated_at: string;
  sync_seq: number;
}

export interface WeekTargetRow {
  id: string;
  user_id: string;
  action_id: string;
  week_start: string;
  expected_days: number | null;
  available_days: number | null;
  original_target: number;
  adjusted_target: number;
  weight_snapshot: number | null;
  required_points: number | null;
  snapshot_at: string | null;
  frozen_at: string | null;
  created_at: string;
  updated_at: string;
  server_updated_at: string;
  sync_seq: number;
}

export interface WeekSnapshotRow {
  id: string;
  user_id: string;
  week_start: string;
  snapshot_at: string | null;
  reason: WeekSnapshotReason;
  deduction: number;
  negatives: Json;
  created_at: string;
  updated_at: string;
  server_updated_at: string;
  sync_seq: number;
}

export interface GoalWeekSnapshotRow {
  id: string;
  user_id: string;
  goal_id: string;
  week_start: string;
  total_target: number;
  created_at: string;
  updated_at: string;
  server_updated_at: string;
  sync_seq: number;
}

export interface GoalCompletionRow {
  id: string;
  user_id: string;
  goal_id: string;
  reached_on: string;
  percentage: number;
  created_at: string;
  deleted_at: string | null;
  server_updated_at: string;
  sync_seq: number;
}

export interface DayMarkRow {
  id: string;
  user_id: string;
  day_date: string;
  kind: DayMarkKind;
  reason: DayMarkReason | null;
  note: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  server_updated_at: string;
  sync_seq: number;
}

export interface ActionExceptionRow {
  id: string;
  user_id: string;
  action_id: string;
  from_date: string;
  to_date: string;
  reason: ExceptionReason;
  note: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  server_updated_at: string;
  sync_seq: number;
}

export interface GoalLinkRow {
  id: string;
  user_id: string;
  goal_id: string;
  label: string;
  url: string;
  position: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  server_updated_at: string;
  sync_seq: number;
}

export interface NegativeHabitRow {
  id: string;
  user_id: string;
  name: string;
  weight: number;
  status: NegativeStatus;
  sort_order: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  server_updated_at: string;
  sync_seq: number;
}

export interface NegativeOccurrenceRow {
  id: string;
  user_id: string;
  negative_id: string;
  log_date: string;
  occurred: boolean;
  weight_applied: number;
  reason: NegativeReason | null;
  note: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  server_updated_at: string;
  sync_seq: number;
}

export interface TemplateRow {
  id: string;
  user_id: string;
  name: string;
  kind: TemplateKind;
  payload: Json;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  server_updated_at: string;
  sync_seq: number;
}

export interface TimerSessionRow {
  id: string;
  user_id: string;
  action_id: string;
  started_at: string;
  ended_at: string | null;
  seconds: number | null;
  log_date: string;
  status: TimerSessionStatus;
  log_id: string | null;
  created_at: string;
  updated_at: string;
  server_updated_at: string;
  sync_seq: number;
}

export interface GoalChangeRow {
  id: string;
  user_id: string;
  goal_id: string;
  field: string;
  old_value: string | null;
  new_value: string | null;
  changed_at: string;
  created_at: string;
  server_updated_at: string;
  sync_seq: number;
}

export interface ActionAdjustmentRow {
  id: string;
  user_id: string;
  action_id: string;
  kind: AdjustmentKind;
  old_value: Json | null;
  new_value: Json | null;
  source: AdjustmentSource;
  created_at: string;
  server_updated_at: string;
  sync_seq: number;
}

export interface ExportSnapshotRow {
  id: string;
  user_id: string;
  schema_version: number;
  record_counts: Json;
  byte_size: number | null;
  restore_tested_at: string | null;
  restore_ok: boolean | null;
  note: string | null;
  created_at: string;
  server_updated_at: string;
  sync_seq: number;
}

export interface SyncConflictRow {
  id: string;
  user_id: string;
  table_name: string;
  row_id: string;
  device_id: string | null;
  resolution: string;
  payload: Json;
  created_at: string;
  server_updated_at: string;
  sync_seq: number;
}

type TableSpec<Row, RequiredInsert extends keyof Row = never> = {
  Row: Row;
  Insert: Pick<Row, RequiredInsert> &
    Partial<Omit<Row, RequiredInsert | 'server_updated_at' | 'sync_seq'>>;
  Update: Partial<Omit<Row, 'id' | 'server_updated_at' | 'sync_seq'>>;
  Relationships: [];
};

export interface Database {
  public: {
    Tables: {
      profiles: TableSpec<ProfileRow, 'id'>;
      periods: TableSpec<PeriodRow, 'user_id' | 'name' | 'starts_on' | 'ends_on'>;
      goals: TableSpec<
        GoalRow,
        'user_id' | 'name' | 'measure_type' | 'unit' | 'total_target'
      >;
      stage_items: TableSpec<StageItemRow, 'user_id' | 'goal_id' | 'name'>;
      actions: TableSpec<
        ActionRow,
        'user_id' | 'measure_type' | 'unit' | 'name'
      >;
      action_goal_links: TableSpec<
        ActionGoalLinkRow,
        'user_id' | 'action_id' | 'goal_id' | 'from_date'
      >;
      action_targets: TableSpec<
        ActionTargetRow,
        'user_id' | 'action_id' | 'effective_from' | 'weekly_target'
      >;
      logs: TableSpec<
        LogRow,
        'id' | 'user_id' | 'action_id' | 'log_date' | 'logged_at' | 'quantity' | 'kind'
      >;
      week_targets: TableSpec<
        WeekTargetRow,
        'user_id' | 'action_id' | 'week_start' | 'original_target' | 'adjusted_target'
      >;
      week_snapshots: TableSpec<WeekSnapshotRow, 'user_id' | 'week_start'>;
      goal_week_snapshots: TableSpec<
        GoalWeekSnapshotRow,
        'user_id' | 'goal_id' | 'week_start' | 'total_target'
      >;
      goal_completions: TableSpec<
        GoalCompletionRow,
        'user_id' | 'goal_id' | 'reached_on' | 'percentage'
      >;
      day_marks: TableSpec<DayMarkRow, 'user_id' | 'day_date' | 'kind'>;
      action_exceptions: TableSpec<
        ActionExceptionRow,
        'user_id' | 'action_id' | 'from_date' | 'to_date' | 'reason'
      >;
      goal_links: TableSpec<GoalLinkRow, 'user_id' | 'goal_id' | 'label' | 'url'>;
      negative_habits: TableSpec<NegativeHabitRow, 'user_id' | 'name'>;
      negative_occurrences: TableSpec<
        NegativeOccurrenceRow,
        'id' | 'user_id' | 'negative_id' | 'log_date' | 'occurred' | 'weight_applied'
      >;
      templates: TableSpec<TemplateRow, 'user_id' | 'name' | 'kind' | 'payload'>;
      timer_sessions: TableSpec<
        TimerSessionRow,
        'user_id' | 'action_id' | 'started_at' | 'log_date'
      >;
      goal_changes: TableSpec<GoalChangeRow, 'user_id' | 'goal_id' | 'field'>;
      action_adjustments: TableSpec<
        ActionAdjustmentRow,
        'user_id' | 'action_id' | 'kind' | 'source'
      >;
      export_snapshots: TableSpec<ExportSnapshotRow, 'user_id' | 'schema_version'>;
      sync_conflicts: TableSpec<
        SyncConflictRow,
        'user_id' | 'table_name' | 'row_id' | 'resolution'
      >;
    };
    Views: Record<string, never>;
    Functions: {
      log_correction: {
        Args: {
          p_action_id: string;
          p_log_date: string;
          p_quantity: number;
          p_scope: LogScope;
          p_supersedes: string[];
          p_device_id: string;
          p_note?: string | null;
          p_id?: string | null;
          p_logged_at?: string | null;
          p_client_mutation_id?: string | null;
        };
        Returns: LogRow;
      };
      import_user_snapshot: {
        Args: {
          p_payload: Json;
          p_mode?: 'replace' | 'merge';
        };
        Returns: Json;
      };
      upload_local_snapshot: {
        Args: {
          p_payload: Json;
        };
        Returns: Json;
      };
      reset_user_data: {
        Args: {
          p_confirm: string;
          p_export_snapshot_id: string;
        };
        Returns: Json;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

export type PublicTableName = keyof Database['public']['Tables'];
