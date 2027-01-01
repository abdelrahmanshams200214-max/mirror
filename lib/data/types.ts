import type { ISODate } from '@/lib/calc/date';
import type {
  AppLocaleCode,
  DayMarkKind,
  DayMarkReason,
  ExceptionReason,
  GoalStatus,
  Json,
  LogScope,
  LogSource,
  MeasureType,
  NegativeReason,
  NegativeStatus,
  RecurrenceType,
  StageStatus,
  TemplateKind,
} from '@/lib/supabase/types';

export interface RepoWriteOptions {
  userId?: string;
  now?: Date;
  timezone?: string;
  skipOutbox?: boolean;
  clientMutationId?: string;
}

export interface CreatePeriodInput {
  id?: string;
  name: string;
  starts_on: ISODate;
  ends_on: ISODate;
  sort_order?: number;
  note?: string | null;
  main_goal_id?: string | null;
  is_archived?: boolean;
}

export interface CreateGoalInput {
  id?: string;
  period_id?: string | null;
  parent_goal_id?: string | null;
  name: string;
  note?: string | null;
  measure_type: MeasureType;
  unit?: string;
  total_target: number | string;
  deadline?: ISODate | null;
  status?: GoalStatus;
  is_favorite?: boolean;
  unit_key?: string | null;
  sort_order?: number;
}

export interface CreateStageItemInput {
  id?: string;
  goal_id: string;
  name: string;
  position?: number;
  due_on?: ISODate | null;
  status?: StageStatus;
  completed_on?: ISODate | null;
  cancelled_on?: ISODate | null;
}

export interface CreateActionInput {
  id?: string;
  goal_id?: string | null;
  measure_type: MeasureType;
  unit?: string;
  name: string;
  recurrence?: RecurrenceType;
  days_of_week?: number[] | null;
  times_per_week?: number | null;
  interval_days?: number | null;
  interval_anchor?: ISODate | null;
  starts_on?: ISODate;
  input_step?: number | string;
  is_paused?: boolean;
  paused_until?: ISODate | null;
  sort_order?: number;
  unit_key?: string | null;
  is_archived?: boolean;
  /** Required initial weekly target written atomically to `action_targets` (ADR-16 #2). */
  weekly_target: number | string;
  points_weight?: number | string;
  target_id?: string;
  link_id?: string;
}

export interface UpsertActionTargetInput {
  id?: string;
  action_id: string;
  effective_from: ISODate;
  weekly_target: number | string;
  points_weight?: number | string;
}

export interface OpenActionGoalLinkInput {
  id?: string;
  action_id: string;
  goal_id: string;
  from_date: ISODate;
}

export interface CreateLogEntryInput {
  id?: string;
  action_id: string;
  stage_id?: string | null;
  log_date: ISODate;
  quantity: number | string;
  source?: LogSource;
  note?: string | null;
  seq?: number;
  /** Optional linked goal creation date (local ISO) to enforce §10.12 on manual logs. */
  goalCreatedLocalDate?: ISODate | null;
}

export interface CreateLogCorrectionInput {
  id?: string;
  action_id: string;
  log_date: ISODate;
  quantity: number | string;
  scope: LogScope;
  supersedes: string[];
  note?: string | null;
  seq?: number;
}

export interface UpsertDayMarkInput {
  id?: string;
  day_date: ISODate;
  kind: DayMarkKind;
  reason?: DayMarkReason | null;
  note?: string | null;
}

export interface CreateActionExceptionInput {
  id?: string;
  action_id: string;
  from_date: ISODate;
  to_date: ISODate;
  reason: ExceptionReason;
  note?: string | null;
}

export interface CreateGoalLinkInput {
  id?: string;
  goal_id: string;
  label: string;
  url: string;
  position?: number;
}

export interface CreateNegativeHabitInput {
  id?: string;
  name: string;
  weight?: number | string;
  status?: NegativeStatus;
  sort_order?: number;
}

export interface UpdateNegativeHabitInput {
  name?: string;
  weight?: number | string;
  status?: NegativeStatus;
  sort_order?: number;
}

export interface UpsertNegativeOccurrenceInput {
  id?: string;
  negative_id: string;
  log_date: ISODate;
  occurred: boolean;
  weight_applied: number | string;
  reason?: NegativeReason | null;
  note?: string | null;
}

export interface StartTimerSessionInput {
  id?: string;
  action_id: string;
  log_date: ISODate;
  started_at?: string;
}

export interface CreateTemplateInput {
  id?: string;
  name: string;
  kind: TemplateKind;
  payload: Json;
}

export interface ProfileSettingsInput {
  locale?: AppLocaleCode;
  timezone?: string;
  week_start?: number;
  rest_weekday?: number | null;
  show_rate?: boolean;
  export_reminder?: boolean;
  onboarded_at?: string | null;
  last_export_at?: string | null;
}

export interface UpdatePeriodInput {
  name?: string;
  starts_on?: ISODate;
  ends_on?: ISODate;
  sort_order?: number;
  note?: string | null;
  main_goal_id?: string | null;
  is_archived?: boolean;
}

export type PeriodDeleteStrategy =
  | { kind: 'move'; targetPeriodId: string }
  | { kind: 'detach' }
  | { kind: 'archive' };

export interface UpdateGoalInput {
  period_id?: string | null;
  parent_goal_id?: string | null;
  name?: string;
  note?: string | null;
  measure_type?: MeasureType;
  unit?: string;
  unit_key?: string | null;
  total_target?: number | string;
  deadline?: ISODate | null;
  is_favorite?: boolean;
  sort_order?: number;
}

export interface PauseGoalInput {
  paused_from: ISODate;
  paused_until?: ISODate | null;
  shift_deadline?: boolean;
}

export interface UpdateActionDetailsInput {
  name?: string;
  measure_type?: MeasureType;
  unit?: string;
  unit_key?: string | null;
  recurrence?: RecurrenceType;
  days_of_week?: number[] | null;
  times_per_week?: number | null;
  interval_days?: number | null;
  interval_anchor?: ISODate | null;
  input_step?: number | string;
  weekly_target?: number | string;
  points_weight?: number | string;
  is_paused?: boolean;
  paused_until?: ISODate | null;
  is_archived?: boolean;
  sort_order?: number;
}

export interface LinkActionToGoalInput {
  actionId: string;
  goalId: string;
  fromDate: ISODate;
}

export interface UnlinkActionFromGoalInput {
  actionId: string;
  toDate: ISODate;
}

export interface UpdateStageItemInput {
  name?: string;
  due_on?: ISODate | null;
}

export interface RecordExportSnapshotInput {
  id?: string;
  schema_version?: number;
  record_counts: Record<string, number>;
  byte_size: number;
  note?: string | null;
  restore_tested_at?: string | null;
  restore_ok?: boolean | null;
}
