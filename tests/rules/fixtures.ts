import type { CalcContext } from '@/lib/calc/date';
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
  StageItemRow,
  WeekSnapshotRow,
  WeekTargetRow,
} from '@/lib/supabase/types';

export const TEST_USER_ID = '00000000-0000-0000-0000-000000000000';
const BASE_TS = '2026-01-01T00:00:00.000Z';

export function makeCtx(overrides: Partial<CalcContext> = {}): CalcContext {
  return {
    today: '2026-03-15',
    timezone: 'Africa/Cairo',
    weekStart: 6,
    restWeekday: null,
    showRate: true,
    periods: [],
    goals: [],
    stages: [],
    actions: [],
    actionGoalLinks: [],
    actionTargets: [],
    logs: [],
    weekTargets: [],
    weekSnapshots: [],
    goalWeekSnapshots: [],
    dayMarks: [],
    actionExceptions: [],
    negativeHabits: [],
    negativeOccurrences: [],
    ...overrides,
  };
}

export function makePeriod(overrides: Partial<PeriodRow> = {}): PeriodRow {
  return {
    id: 'p-1',
    user_id: TEST_USER_ID,
    name: 'Q1 2026',
    starts_on: '2026-01-01',
    ends_on: '2026-03-31',
    sort_order: 0,
    note: null,
    main_goal_id: null,
    is_archived: false,
    created_at: BASE_TS,
    updated_at: BASE_TS,
    deleted_at: null,
    server_updated_at: BASE_TS,
    sync_seq: 1,
    ...overrides,
  };
}

export function makeGoal(overrides: Partial<GoalRow> = {}): GoalRow {
  return {
    id: 'g-1',
    user_id: TEST_USER_ID,
    period_id: null,
    parent_goal_id: null,
    name: 'Test Goal',
    note: null,
    measure_type: 'count',
    unit: 'صفحة',
    total_target: 100,
    deadline: '2026-06-30',
    status: 'active',
    paused_from: null,
    paused_until: null,
    deadline_shifted: false,
    is_favorite: false,
    unit_key: 'u_page',
    sort_order: 0,
    created_at: BASE_TS,
    updated_at: BASE_TS,
    deleted_at: null,
    server_updated_at: BASE_TS,
    sync_seq: 1,
    ...overrides,
  };
}

export function makeStage(overrides: Partial<StageItemRow> = {}): StageItemRow {
  return {
    id: 'st-1',
    user_id: TEST_USER_ID,
    goal_id: 'g-1',
    name: 'Stage 1',
    position: 0,
    due_on: null,
    status: 'active',
    completed_on: null,
    cancelled_on: null,
    created_at: BASE_TS,
    updated_at: BASE_TS,
    deleted_at: null,
    server_updated_at: BASE_TS,
    sync_seq: 1,
    ...overrides,
  };
}

export function makeAction(overrides: Partial<ActionRow> = {}): ActionRow {
  return {
    id: 'a-1',
    user_id: TEST_USER_ID,
    goal_id: null,
    measure_type: 'count',
    unit: 'صفحة',
    name: 'Test Action',
    recurrence: 'daily',
    days_of_week: null,
    times_per_week: null,
    interval_days: null,
    interval_anchor: null,
    starts_on: '2026-01-01',
    input_step: 1,
    is_paused: false,
    paused_until: null,
    sort_order: 0,
    unit_key: 'u_page',
    is_archived: false,
    stalled_ack_on: null,
    created_at: BASE_TS,
    updated_at: BASE_TS,
    deleted_at: null,
    server_updated_at: BASE_TS,
    sync_seq: 1,
    ...overrides,
  };
}

export function makeTarget(
  overrides: Partial<ActionTargetRow> = {},
): ActionTargetRow {
  return {
    id: 'at-1',
    user_id: TEST_USER_ID,
    action_id: 'a-1',
    effective_from: '2026-01-01',
    weekly_target: 7,
    points_weight: 1,
    created_at: BASE_TS,
    updated_at: BASE_TS,
    server_updated_at: BASE_TS,
    sync_seq: 1,
    ...overrides,
  };
}

export function makeLink(
  overrides: Partial<ActionGoalLinkRow> = {},
): ActionGoalLinkRow {
  return {
    id: 'lnk-1',
    user_id: TEST_USER_ID,
    action_id: 'a-1',
    goal_id: 'g-1',
    from_date: '2026-01-01',
    to_date: null,
    created_at: BASE_TS,
    updated_at: BASE_TS,
    server_updated_at: BASE_TS,
    sync_seq: 1,
    ...overrides,
  };
}

export function makeLog(overrides: Partial<LogRow> = {}): LogRow {
  return {
    id: 'log-1',
    user_id: TEST_USER_ID,
    action_id: 'a-1',
    stage_id: null,
    log_date: '2026-03-15',
    logged_at: '2026-03-15T09:00:00.000Z',
    server_at: '2026-03-15T09:00:00.000Z',
    quantity: 1,
    kind: 'entry',
    source: 'manual',
    scope: null,
    supersedes: [],
    voided: false,
    voided_at: null,
    edited_at: null,
    seq: 1,
    note: null,
    client_mutation_id: null,
    created_at: BASE_TS,
    updated_at: BASE_TS,
    deleted_at: null,
    server_updated_at: '2026-03-15T09:00:00.000Z',
    sync_seq: 1,
    ...overrides,
  };
}

export function makeMark(overrides: Partial<DayMarkRow> = {}): DayMarkRow {
  return {
    id: 'dm-1',
    user_id: TEST_USER_ID,
    day_date: '2026-03-15',
    kind: 'justified',
    reason: 'travel',
    note: null,
    created_at: BASE_TS,
    updated_at: BASE_TS,
    deleted_at: null,
    server_updated_at: BASE_TS,
    sync_seq: 1,
    ...overrides,
  };
}

export function makeException(
  overrides: Partial<ActionExceptionRow> = {},
): ActionExceptionRow {
  return {
    id: 'ex-1',
    user_id: TEST_USER_ID,
    action_id: 'a-1',
    from_date: '2026-03-15',
    to_date: '2026-03-15',
    reason: 'illness',
    note: null,
    created_at: BASE_TS,
    updated_at: BASE_TS,
    deleted_at: null,
    server_updated_at: BASE_TS,
    sync_seq: 1,
    ...overrides,
  };
}

export function makeNegHabit(
  overrides: Partial<NegativeHabitRow> = {},
): NegativeHabitRow {
  return {
    id: 'nh-1',
    user_id: TEST_USER_ID,
    name: 'Late sleep',
    weight: 2,
    status: 'active',
    sort_order: 0,
    created_at: '2026-03-02T08:00:00.000Z',
    updated_at: BASE_TS,
    deleted_at: null,
    server_updated_at: BASE_TS,
    sync_seq: 1,
    ...overrides,
  };
}

export function makeNegOcc(
  overrides: Partial<NegativeOccurrenceRow> = {},
): NegativeOccurrenceRow {
  return {
    id: 'no-1',
    user_id: TEST_USER_ID,
    negative_id: 'nh-1',
    log_date: '2026-03-15',
    occurred: true,
    weight_applied: 2,
    reason: 'fatigue',
    note: null,
    created_at: BASE_TS,
    updated_at: BASE_TS,
    deleted_at: null,
    server_updated_at: BASE_TS,
    sync_seq: 1,
    ...overrides,
  };
}

export function makeWeekTarget(
  overrides: Partial<WeekTargetRow> = {},
): WeekTargetRow {
  return {
    id: 'wt-1',
    user_id: TEST_USER_ID,
    action_id: 'a-1',
    week_start: '2026-03-07',
    expected_days: 7,
    available_days: 7,
    original_target: 7,
    adjusted_target: 7,
    weight_snapshot: 1,
    required_points: 7,
    snapshot_at: BASE_TS,
    frozen_at: BASE_TS,
    created_at: BASE_TS,
    updated_at: BASE_TS,
    server_updated_at: BASE_TS,
    sync_seq: 1,
    ...overrides,
  };
}

export function makeWeekSnap(
  overrides: Partial<WeekSnapshotRow> = {},
): WeekSnapshotRow {
  return {
    id: 'ws-1',
    user_id: TEST_USER_ID,
    week_start: '2026-03-07',
    snapshot_at: BASE_TS,
    reason: 'close',
    deduction: 0,
    negatives: {},
    created_at: BASE_TS,
    updated_at: BASE_TS,
    server_updated_at: BASE_TS,
    sync_seq: 1,
    ...overrides,
  };
}

export function makeGoalWeekSnap(
  overrides: Partial<GoalWeekSnapshotRow> = {},
): GoalWeekSnapshotRow {
  return {
    id: 'gws-1',
    user_id: TEST_USER_ID,
    goal_id: 'g-1',
    week_start: '2026-03-07',
    total_target: 100,
    created_at: BASE_TS,
    updated_at: BASE_TS,
    server_updated_at: BASE_TS,
    sync_seq: 1,
    ...overrides,
  };
}
