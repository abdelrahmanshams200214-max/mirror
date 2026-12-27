-- ============================================================
-- Mirror (مرآة) — Migration 0001: Core Schema (23 Tables)
-- Binding refs: docs/decisions.md (ADR-04, ADR-05, ADR-12, ADR-15)
--               docs/spec-ar-v1.15.md (§3, §4, §11.2, §12.2)
-- Safe Additive & Idempotent.
-- Rollback Notes:
--   To roll back on a fresh non-production database only, drop tables in
--   reverse dependency order, then DROP SEQUENCE IF EXISTS public.global_sync_seq.
--   Never run destructive rollback on a live user database without verified backup.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Monotonic server-side sync cursor sequence (ADR-04)
CREATE SEQUENCE IF NOT EXISTS public.global_sync_seq AS BIGINT START WITH 1 INCREMENT BY 1;

-- ---------- 1. profiles ----------
CREATE TABLE IF NOT EXISTS public.profiles (
  id                uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  locale            text NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar', 'en')),
  timezone          text NOT NULL DEFAULT 'Africa/Cairo',
  week_start        smallint NOT NULL DEFAULT 6 CHECK (week_start BETWEEN 0 AND 6),
  rest_weekday      smallint CHECK (rest_weekday BETWEEN 0 AND 6),
  show_rate         boolean NOT NULL DEFAULT true,
  schema_version    integer NOT NULL DEFAULT 1,
  onboarded_at      timestamptz,
  last_export_at    timestamptz,
  export_reminder   boolean NOT NULL DEFAULT true,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq')
);
CREATE INDEX IF NOT EXISTS profiles_sync_seq_idx ON public.profiles (id, sync_seq);

-- ---------- 2. periods ----------
CREATE TABLE IF NOT EXISTS public.periods (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  name              text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  starts_on         date NOT NULL,
  ends_on           date NOT NULL,
  sort_order        integer NOT NULL DEFAULT 0,
  note              text CHECK (note IS NULL OR char_length(note) <= 120),
  main_goal_id      uuid,
  is_archived       boolean NOT NULL DEFAULT false,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq'),
  CONSTRAINT periods_dates_ordered CHECK (ends_on > starts_on)
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'periods_no_overlap'
  ) THEN
    ALTER TABLE public.periods
      ADD CONSTRAINT periods_no_overlap
      EXCLUDE USING gist (
        user_id WITH =,
        daterange(starts_on, ends_on, '[]') WITH &&
      ) WHERE (deleted_at IS NULL);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS periods_user_idx ON public.periods (user_id, starts_on) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS periods_user_sync_seq_idx ON public.periods (user_id, sync_seq);

-- ---------- 3. goals ----------
CREATE TABLE IF NOT EXISTS public.goals (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  period_id         uuid REFERENCES public.periods (id) ON DELETE RESTRICT,
  parent_goal_id    uuid REFERENCES public.goals (id) ON DELETE RESTRICT,
  name              text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  note              text CHECK (note IS NULL OR char_length(note) <= 500),
  measure_type      text NOT NULL CHECK (measure_type IN ('count', 'duration', 'stages')),
  unit              text NOT NULL CHECK (char_length(unit) BETWEEN 1 AND 24),
  total_target      numeric(14, 4) NOT NULL,
  deadline          date,
  status            text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'archived', 'abandoned')),
  paused_from       date,
  paused_until      date,
  deadline_shifted  boolean NOT NULL DEFAULT false,
  is_favorite       boolean NOT NULL DEFAULT false,
  unit_key          text,
  sort_order        integer NOT NULL DEFAULT 0,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq'),
  CONSTRAINT goals_total_positive CHECK (
    (measure_type = 'stages' AND total_target >= 0)
    OR (measure_type <> 'stages' AND total_target > 0)
  ),
  CONSTRAINT goals_not_own_parent CHECK (parent_goal_id IS DISTINCT FROM id),
  CONSTRAINT goals_pause_dates CHECK (
    (paused_from IS NULL AND paused_until IS NULL)
    OR (paused_from IS NOT NULL AND (paused_until IS NULL OR paused_until >= paused_from))
  )
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'periods_main_goal_fk'
  ) THEN
    ALTER TABLE public.periods
      ADD CONSTRAINT periods_main_goal_fk
      FOREIGN KEY (main_goal_id)
      REFERENCES public.goals (id)
      ON DELETE SET NULL
      DEFERRABLE INITIALLY DEFERRED;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS goals_user_status_idx ON public.goals (user_id, status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS goals_period_idx ON public.goals (period_id);
CREATE INDEX IF NOT EXISTS goals_parent_idx ON public.goals (parent_goal_id);
CREATE INDEX IF NOT EXISTS goals_user_sync_seq_idx ON public.goals (user_id, sync_seq);

-- ---------- 4. stage_items ----------
CREATE TABLE IF NOT EXISTS public.stage_items (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  goal_id           uuid NOT NULL REFERENCES public.goals (id) ON DELETE CASCADE,
  name              text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  position          integer NOT NULL DEFAULT 0,
  due_on            date,
  status            text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'done', 'cancelled')),
  completed_on      date,
  cancelled_on      date,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq'),
  CONSTRAINT stage_done_dated CHECK (status <> 'done' OR completed_on IS NOT NULL),
  CONSTRAINT stage_cancelled_dated CHECK (status <> 'cancelled' OR cancelled_on IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS stage_items_goal_idx ON public.stage_items (goal_id, position) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS stage_items_user_sync_seq_idx ON public.stage_items (user_id, sync_seq);

-- ---------- 5. actions ----------
CREATE TABLE IF NOT EXISTS public.actions (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  goal_id           uuid REFERENCES public.goals (id) ON DELETE RESTRICT,
  measure_type      text NOT NULL CHECK (measure_type IN ('count', 'duration', 'stages')),
  unit              text NOT NULL CHECK (char_length(unit) BETWEEN 1 AND 24),
  name              text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  recurrence        text NOT NULL DEFAULT 'daily' CHECK (recurrence IN ('daily', 'weekly_count', 'specific_days', 'interval_days')),
  days_of_week      smallint[],
  times_per_week    smallint,
  interval_days     smallint,
  interval_anchor   date,
  starts_on         date NOT NULL DEFAULT current_date,
  input_step        numeric(8, 4) NOT NULL DEFAULT 1 CHECK (input_step > 0),
  is_paused         boolean NOT NULL DEFAULT false,
  paused_until      date,
  sort_order        integer NOT NULL DEFAULT 0,
  unit_key          text,
  is_archived       boolean NOT NULL DEFAULT false,
  stalled_ack_on    date,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq'),
  CONSTRAINT actions_recurrence_fields CHECK (
    (recurrence = 'daily'
      AND days_of_week IS NULL AND times_per_week IS NULL
      AND interval_days IS NULL AND interval_anchor IS NULL)
    OR (recurrence = 'specific_days'
      AND days_of_week IS NOT NULL AND cardinality(days_of_week) BETWEEN 1 AND 7
      AND days_of_week <@ ARRAY[0, 1, 2, 3, 4, 5, 6]::smallint[]
      AND times_per_week IS NULL AND interval_days IS NULL AND interval_anchor IS NULL)
    OR (recurrence = 'weekly_count'
      AND times_per_week BETWEEN 1 AND 7
      AND days_of_week IS NULL AND interval_days IS NULL AND interval_anchor IS NULL)
    OR (recurrence = 'interval_days'
      AND interval_days BETWEEN 2 AND 365 AND interval_anchor IS NOT NULL
      AND days_of_week IS NULL AND times_per_week IS NULL)
  ),
  CONSTRAINT actions_paused_until CHECK (paused_until IS NULL OR is_paused)
);
CREATE INDEX IF NOT EXISTS actions_user_idx ON public.actions (user_id, sort_order) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS actions_goal_idx ON public.actions (goal_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS actions_user_sync_seq_idx ON public.actions (user_id, sync_seq);

-- ---------- 6. action_goal_links ----------
CREATE TABLE IF NOT EXISTS public.action_goal_links (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  action_id         uuid NOT NULL REFERENCES public.actions (id) ON DELETE CASCADE,
  goal_id           uuid NOT NULL REFERENCES public.goals (id) ON DELETE CASCADE,
  from_date         date NOT NULL,
  to_date           date,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq'),
  CONSTRAINT link_window_ordered CHECK (to_date IS NULL OR to_date >= from_date)
);
CREATE UNIQUE INDEX IF NOT EXISTS link_one_open_per_action ON public.action_goal_links (action_id) WHERE to_date IS NULL;
CREATE INDEX IF NOT EXISTS link_action_idx ON public.action_goal_links (action_id, from_date);
CREATE INDEX IF NOT EXISTS link_goal_idx ON public.action_goal_links (goal_id, from_date);
CREATE INDEX IF NOT EXISTS action_goal_links_user_sync_seq_idx ON public.action_goal_links (user_id, sync_seq);

-- ---------- 7. action_targets ----------
CREATE TABLE IF NOT EXISTS public.action_targets (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  action_id         uuid NOT NULL REFERENCES public.actions (id) ON DELETE CASCADE,
  effective_from    date NOT NULL,
  weekly_target     numeric(14, 4) NOT NULL CHECK (weekly_target > 0),
  points_weight     numeric(6, 2) NOT NULL DEFAULT 1 CHECK (points_weight BETWEEN 0 AND 100),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq'),
  UNIQUE (action_id, effective_from)
);
CREATE INDEX IF NOT EXISTS action_targets_action_idx ON public.action_targets (action_id, effective_from DESC);
CREATE INDEX IF NOT EXISTS action_targets_user_sync_seq_idx ON public.action_targets (user_id, sync_seq);

-- ---------- 8. logs (Append-only ledger) ----------
CREATE TABLE IF NOT EXISTS public.logs (
  id                  uuid PRIMARY KEY,
  user_id             uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  action_id           uuid NOT NULL REFERENCES public.actions (id) ON DELETE RESTRICT,
  stage_id            uuid REFERENCES public.stage_items (id) ON DELETE RESTRICT,
  log_date            date NOT NULL,
  logged_at           timestamptz NOT NULL,
  server_at           timestamptz NOT NULL DEFAULT now(),
  quantity            numeric(14, 4) NOT NULL CHECK (quantity >= 0),
  kind                text NOT NULL CHECK (kind IN ('entry', 'correction')),
  source              text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'timer', 'migrated')),
  scope               text CHECK (scope IN ('row', 'day')),
  supersedes          uuid[] NOT NULL DEFAULT '{}',
  voided              boolean NOT NULL DEFAULT false,
  voided_at           timestamptz,
  edited_at           timestamptz,
  seq                 bigint NOT NULL DEFAULT 0,
  note                text CHECK (note IS NULL OR char_length(note) <= 300),
  client_mutation_id  uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  deleted_at          timestamptz,
  server_updated_at   timestamptz NOT NULL DEFAULT now(),
  sync_seq            bigint NOT NULL DEFAULT nextval('public.global_sync_seq'),
  CONSTRAINT logs_scope_by_kind CHECK (
    (kind = 'correction' AND scope IS NOT NULL) OR (kind = 'entry' AND scope IS NULL)
  ),
  CONSTRAINT logs_stage_only_on_entry CHECK (stage_id IS NULL OR kind = 'entry'),
  CONSTRAINT logs_stage_quantity CHECK (stage_id IS NULL OR quantity = 1),
  CONSTRAINT logs_voided_dated CHECK (voided = false OR voided_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS logs_user_date_idx ON public.logs (user_id, log_date);
CREATE INDEX IF NOT EXISTS logs_action_date_idx ON public.logs (action_id, log_date);
CREATE UNIQUE INDEX IF NOT EXISTS logs_one_per_stage
  ON public.logs (stage_id)
  WHERE stage_id IS NOT NULL AND deleted_at IS NULL AND voided = false;
CREATE UNIQUE INDEX IF NOT EXISTS logs_user_mutation_uidx
  ON public.logs (user_id, client_mutation_id)
  WHERE client_mutation_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS logs_user_sync_seq_idx ON public.logs (user_id, sync_seq);

-- ---------- 9. week_targets ----------
CREATE TABLE IF NOT EXISTS public.week_targets (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  action_id         uuid NOT NULL REFERENCES public.actions (id) ON DELETE CASCADE,
  week_start        date NOT NULL,
  expected_days     smallint CHECK (expected_days BETWEEN 0 AND 7),
  available_days    smallint CHECK (available_days BETWEEN 0 AND 7),
  original_target   numeric(14, 4) NOT NULL,
  adjusted_target   numeric(14, 4) NOT NULL,
  weight_snapshot   numeric(6, 2),
  required_points   numeric(14, 4),
  snapshot_at       timestamptz,
  frozen_at         timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq'),
  UNIQUE (action_id, week_start),
  CONSTRAINT week_targets_days CHECK (
    available_days IS NULL OR expected_days IS NULL OR available_days <= expected_days
  )
);
CREATE INDEX IF NOT EXISTS week_targets_week_idx ON public.week_targets (user_id, week_start);
CREATE INDEX IF NOT EXISTS week_targets_user_sync_seq_idx ON public.week_targets (user_id, sync_seq);

-- ---------- 10. week_snapshots ----------
CREATE TABLE IF NOT EXISTS public.week_snapshots (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  week_start        date NOT NULL,
  snapshot_at       timestamptz,
  reason            text NOT NULL DEFAULT 'log' CHECK (reason IN ('log', 'close', 'test')),
  deduction         numeric(14, 2) NOT NULL DEFAULT 0 CHECK (deduction >= 0),
  negatives         jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq'),
  UNIQUE (user_id, week_start)
);
CREATE INDEX IF NOT EXISTS week_snapshots_user_sync_seq_idx ON public.week_snapshots (user_id, sync_seq);

-- ---------- 11. goal_week_snapshots ----------
CREATE TABLE IF NOT EXISTS public.goal_week_snapshots (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  goal_id           uuid NOT NULL REFERENCES public.goals (id) ON DELETE CASCADE,
  week_start        date NOT NULL,
  total_target      numeric(14, 4) NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq'),
  UNIQUE (goal_id, week_start)
);
CREATE INDEX IF NOT EXISTS goal_week_snapshots_user_sync_seq_idx ON public.goal_week_snapshots (user_id, sync_seq);

-- ---------- 12. goal_completions ----------
CREATE TABLE IF NOT EXISTS public.goal_completions (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  goal_id           uuid NOT NULL REFERENCES public.goals (id) ON DELETE CASCADE,
  reached_on        date NOT NULL,
  percentage        numeric(6, 2) NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq')
);
CREATE UNIQUE INDEX IF NOT EXISTS goal_completions_once
  ON public.goal_completions (goal_id, reached_on)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS goal_completions_user_sync_seq_idx ON public.goal_completions (user_id, sync_seq);

-- ---------- 13. day_marks ----------
CREATE TABLE IF NOT EXISTS public.day_marks (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  day_date          date NOT NULL,
  kind              text NOT NULL CHECK (kind IN ('rest', 'justified')),
  reason            text CHECK (reason IN ('travel', 'illness', 'busy', 'other', 'none')),
  note              text CHECK (note IS NULL OR char_length(note) <= 200),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq'),
  CONSTRAINT day_marks_kind_reason CHECK (
    (kind = 'rest' AND reason IS NULL)
    OR (kind = 'justified' AND reason IS NOT NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS day_marks_one_per_day
  ON public.day_marks (user_id, day_date)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS day_marks_user_sync_seq_idx ON public.day_marks (user_id, sync_seq);

-- ---------- 14. action_exceptions ----------
CREATE TABLE IF NOT EXISTS public.action_exceptions (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  action_id         uuid NOT NULL REFERENCES public.actions (id) ON DELETE CASCADE,
  from_date         date NOT NULL,
  to_date           date NOT NULL,
  reason            text NOT NULL CHECK (reason IN ('travel', 'illness', 'busy', 'other')),
  note              text CHECK (note IS NULL OR char_length(note) <= 200),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq'),
  CONSTRAINT exception_window_ordered CHECK (to_date >= from_date)
);
CREATE INDEX IF NOT EXISTS action_exceptions_idx ON public.action_exceptions (action_id, from_date);
CREATE INDEX IF NOT EXISTS action_exceptions_user_sync_seq_idx ON public.action_exceptions (user_id, sync_seq);

-- ---------- 15. goal_links ----------
CREATE TABLE IF NOT EXISTS public.goal_links (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  goal_id           uuid NOT NULL REFERENCES public.goals (id) ON DELETE CASCADE,
  label             text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 80),
  url               text NOT NULL CHECK (url ~* '^https?://'),
  position          integer NOT NULL DEFAULT 0,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq')
);
CREATE INDEX IF NOT EXISTS goal_links_goal_idx ON public.goal_links (goal_id, position);
CREATE INDEX IF NOT EXISTS goal_links_user_sync_seq_idx ON public.goal_links (user_id, sync_seq);

-- ---------- 16. negative_habits ----------
CREATE TABLE IF NOT EXISTS public.negative_habits (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  name              text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  weight            numeric(4, 2) NOT NULL DEFAULT 1 CHECK (weight BETWEEN 0.5 AND 10),
  status            text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  sort_order        integer NOT NULL DEFAULT 0,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq')
);
CREATE INDEX IF NOT EXISTS negative_habits_user_sync_seq_idx ON public.negative_habits (user_id, sync_seq);

-- ---------- 17. negative_occurrences ----------
CREATE TABLE IF NOT EXISTS public.negative_occurrences (
  id                uuid PRIMARY KEY,
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  negative_id       uuid NOT NULL REFERENCES public.negative_habits (id) ON DELETE RESTRICT,
  log_date          date NOT NULL,
  occurred          boolean NOT NULL,
  weight_applied    numeric(4, 2) NOT NULL CHECK (weight_applied BETWEEN 0.5 AND 10),
  reason            text CHECK (reason IN ('travel', 'busy', 'illness', 'fatigue', 'none', 'other')),
  note              text CHECK (note IS NULL OR char_length(note) <= 200),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq')
);
CREATE UNIQUE INDEX IF NOT EXISTS negative_occurrences_once
  ON public.negative_occurrences (negative_id, log_date)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS negative_occurrences_user_date ON public.negative_occurrences (user_id, log_date);
CREATE INDEX IF NOT EXISTS negative_occurrences_user_sync_seq_idx ON public.negative_occurrences (user_id, sync_seq);

-- ---------- 18. templates ----------
CREATE TABLE IF NOT EXISTS public.templates (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  name              text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  kind              text NOT NULL CHECK (kind IN ('goal', 'action')),
  payload           jsonb NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq')
);
CREATE INDEX IF NOT EXISTS templates_user_sync_seq_idx ON public.templates (user_id, sync_seq);

-- ---------- 19. timer_sessions ----------
CREATE TABLE IF NOT EXISTS public.timer_sessions (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  action_id         uuid NOT NULL REFERENCES public.actions (id) ON DELETE RESTRICT,
  started_at        timestamptz NOT NULL,
  ended_at          timestamptz,
  seconds           integer CHECK (seconds IS NULL OR seconds >= 0),
  log_date          date NOT NULL,
  status            text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'done', 'discarded')),
  log_id            uuid REFERENCES public.logs (id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq')
);
CREATE INDEX IF NOT EXISTS timer_sessions_running ON public.timer_sessions (user_id, status);
CREATE INDEX IF NOT EXISTS timer_sessions_user_sync_seq_idx ON public.timer_sessions (user_id, sync_seq);

-- ---------- 20. goal_changes ----------
CREATE TABLE IF NOT EXISTS public.goal_changes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  goal_id           uuid NOT NULL REFERENCES public.goals (id) ON DELETE CASCADE,
  field             text NOT NULL,
  old_value         text,
  new_value         text,
  changed_at        timestamptz NOT NULL DEFAULT now(),
  created_at        timestamptz NOT NULL DEFAULT now(),
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq')
);
CREATE INDEX IF NOT EXISTS goal_changes_goal_idx ON public.goal_changes (goal_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS goal_changes_user_sync_seq_idx ON public.goal_changes (user_id, sync_seq);

-- ---------- 21. action_adjustments ----------
CREATE TABLE IF NOT EXISTS public.action_adjustments (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  action_id         uuid NOT NULL REFERENCES public.actions (id) ON DELETE CASCADE,
  kind              text NOT NULL CHECK (kind IN ('target_down', 'pause', 'move', 'dismiss', 'manual')),
  old_value         jsonb,
  new_value         jsonb,
  source            text NOT NULL CHECK (source IN ('struggling_prompt', 'user')),
  created_at        timestamptz NOT NULL DEFAULT now(),
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq')
);
CREATE INDEX IF NOT EXISTS action_adjustments_user_sync_seq_idx ON public.action_adjustments (user_id, sync_seq);

-- ---------- 22. export_snapshots ----------
CREATE TABLE IF NOT EXISTS public.export_snapshots (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  schema_version    integer NOT NULL,
  record_counts     jsonb NOT NULL DEFAULT '{}'::jsonb,
  byte_size         integer,
  restore_tested_at timestamptz,
  restore_ok        boolean,
  note              text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq')
);
CREATE INDEX IF NOT EXISTS export_snapshots_user_sync_seq_idx ON public.export_snapshots (user_id, sync_seq);

-- ---------- 23. sync_conflicts ----------
CREATE TABLE IF NOT EXISTS public.sync_conflicts (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  table_name        text NOT NULL,
  row_id            uuid NOT NULL,
  device_id         text,
  resolution        text NOT NULL,
  payload           jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at        timestamptz NOT NULL DEFAULT now(),
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  sync_seq          bigint NOT NULL DEFAULT nextval('public.global_sync_seq')
);
CREATE INDEX IF NOT EXISTS sync_conflicts_user_idx ON public.sync_conflicts (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sync_conflicts_user_sync_seq_idx ON public.sync_conflicts (user_id, sync_seq);
