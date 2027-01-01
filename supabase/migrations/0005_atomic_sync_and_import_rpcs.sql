-- ============================================================
-- Mirror (مرآة) — Migration 0005: Atomic Snapshot Import, Upload & Reset RPCs
-- Binding refs: ADR-06, ADR-12, ADR-15
-- Safe Additive & Idempotent.
-- Rollback Notes:
--   DROP FUNCTION IF EXISTS public.upload_local_snapshot(jsonb);
--   DROP FUNCTION IF EXISTS public.import_user_snapshot(jsonb, text);
--   DROP FUNCTION IF EXISTS public.reset_user_data(text, uuid);
-- ============================================================

CREATE OR REPLACE FUNCTION public.reset_user_data(
  p_confirm            text,
  p_export_snapshot_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'unauthenticated' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_user::text, 0));

  IF p_confirm IS NULL OR p_confirm NOT IN ('RESET', 'إعادة تعيين') THEN
    RAISE EXCEPTION 'reset_confirmation_required';
  END IF;

  IF p_export_snapshot_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.export_snapshots es
     WHERE es.id = p_export_snapshot_id AND es.user_id = v_user
  ) THEN
    RAISE EXCEPTION 'export_snapshot_required';
  END IF;

  PERFORM set_config('app.allow_account_reset', 'on', true);

  -- Strict reverse-dependency deletion respecting ON DELETE RESTRICT
  DELETE FROM public.sync_conflicts       WHERE user_id = v_user;
  DELETE FROM public.action_adjustments   WHERE user_id = v_user;
  DELETE FROM public.goal_changes         WHERE user_id = v_user;
  DELETE FROM public.timer_sessions       WHERE user_id = v_user;
  DELETE FROM public.templates            WHERE user_id = v_user;
  DELETE FROM public.negative_occurrences WHERE user_id = v_user;
  DELETE FROM public.negative_habits      WHERE user_id = v_user;
  DELETE FROM public.goal_links           WHERE user_id = v_user;
  DELETE FROM public.action_exceptions    WHERE user_id = v_user;
  DELETE FROM public.day_marks            WHERE user_id = v_user;
  DELETE FROM public.goal_completions     WHERE user_id = v_user;
  DELETE FROM public.goal_week_snapshots  WHERE user_id = v_user;
  DELETE FROM public.week_snapshots       WHERE user_id = v_user;
  DELETE FROM public.week_targets         WHERE user_id = v_user;
  DELETE FROM public.logs                 WHERE user_id = v_user;
  DELETE FROM public.action_targets       WHERE user_id = v_user;
  DELETE FROM public.action_goal_links    WHERE user_id = v_user;
  DELETE FROM public.actions              WHERE user_id = v_user;
  DELETE FROM public.stage_items          WHERE user_id = v_user;
  UPDATE public.periods SET main_goal_id = NULL WHERE user_id = v_user;
  DELETE FROM public.goals                WHERE user_id = v_user AND parent_goal_id IS NOT NULL;
  DELETE FROM public.goals                WHERE user_id = v_user;
  DELETE FROM public.periods              WHERE user_id = v_user;
  DELETE FROM public.export_snapshots     WHERE user_id = v_user AND id <> p_export_snapshot_id;

  PERFORM set_config('app.allow_account_reset', 'off', true);

  RETURN jsonb_build_object(
    'ok', true,
    'preserved_export_snapshot_id', p_export_snapshot_id
  );
END $$;

REVOKE ALL ON FUNCTION public.reset_user_data(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reset_user_data(text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.import_user_snapshot(
  p_payload jsonb,
  p_mode    text DEFAULT 'replace'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user      uuid := auth.uid();
  v_row_count integer := 0;
  v_k         text;
  v_arr       jsonb;
  v_inserted  jsonb := '{}'::jsonb;
  v_n         integer;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'unauthenticated' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_user::text, 0));

  IF p_mode IS NULL OR p_mode NOT IN ('replace', 'merge') THEN
    RAISE EXCEPTION 'invalid_import_mode';
  END IF;

  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION 'invalid_payload';
  END IF;

  -- Server-side size limit: 10 MB (ADR-12)
  IF octet_length(p_payload::text) > 10485760 THEN
    RAISE EXCEPTION 'payload_too_large';
  END IF;

  -- Server-side total row cap: 50,000 rows (ADR-12)
  FOREACH v_k IN ARRAY ARRAY[
    'periods','goals','stage_items','actions','action_goal_links',
    'action_targets','logs','week_targets','week_snapshots',
    'goal_week_snapshots','goal_completions','day_marks',
    'action_exceptions','goal_links','negative_habits','negative_occurrences',
    'templates','timer_sessions','goal_changes','action_adjustments',
    'export_snapshots','sync_conflicts'
  ]
  LOOP
    v_arr := p_payload -> v_k;
    IF v_arr IS NOT NULL AND jsonb_typeof(v_arr) <> 'null' THEN
      IF jsonb_typeof(v_arr) <> 'array' THEN
        RAISE EXCEPTION 'invalid_payload_array_%', v_k;
      END IF;
      v_row_count := v_row_count + jsonb_array_length(v_arr);
    END IF;
  END LOOP;

  IF v_row_count > 50000 THEN
    RAISE EXCEPTION 'row_limit_exceeded';
  END IF;

  -- Ensure profile exists for v_user
  INSERT INTO public.profiles (id)
  VALUES (v_user)
  ON CONFLICT (id) DO NOTHING;

  -- Replace mode: strict reverse-dependency delete scoped exclusively to auth.uid()
  -- Note: export_snapshots is intentionally preserved per §8.1, §10.18, §11.5
  IF p_mode = 'replace' THEN
    PERFORM set_config('app.allow_account_reset', 'on', true);

    DELETE FROM public.sync_conflicts       WHERE user_id = v_user;
    DELETE FROM public.action_adjustments   WHERE user_id = v_user;
    DELETE FROM public.goal_changes         WHERE user_id = v_user;
    DELETE FROM public.timer_sessions       WHERE user_id = v_user;
    DELETE FROM public.templates            WHERE user_id = v_user;
    DELETE FROM public.negative_occurrences WHERE user_id = v_user;
    DELETE FROM public.negative_habits      WHERE user_id = v_user;
    DELETE FROM public.goal_links           WHERE user_id = v_user;
    DELETE FROM public.action_exceptions    WHERE user_id = v_user;
    DELETE FROM public.day_marks            WHERE user_id = v_user;
    DELETE FROM public.goal_completions     WHERE user_id = v_user;
    DELETE FROM public.goal_week_snapshots  WHERE user_id = v_user;
    DELETE FROM public.week_snapshots       WHERE user_id = v_user;
    DELETE FROM public.week_targets         WHERE user_id = v_user;
    DELETE FROM public.logs                 WHERE user_id = v_user;
    DELETE FROM public.action_targets       WHERE user_id = v_user;
    DELETE FROM public.action_goal_links    WHERE user_id = v_user;
    DELETE FROM public.actions              WHERE user_id = v_user;
    DELETE FROM public.stage_items          WHERE user_id = v_user;
    UPDATE public.periods SET main_goal_id = NULL WHERE user_id = v_user;
    DELETE FROM public.goals                WHERE user_id = v_user AND parent_goal_id IS NOT NULL;
    DELETE FROM public.goals                WHERE user_id = v_user;
    DELETE FROM public.periods              WHERE user_id = v_user;

    PERFORM set_config('app.allow_account_reset', 'off', true);
  END IF;

  -- 1. Optional profile settings (strictly scoped to v_user; ignore user_id/sync_seq/server_updated_at)
  IF p_payload ? 'profile' AND jsonb_typeof(p_payload -> 'profile') = 'object' THEN
    UPDATE public.profiles
       SET locale          = coalesce(p_payload -> 'profile' ->> 'locale', locale),
           timezone        = coalesce(p_payload -> 'profile' ->> 'timezone', timezone),
           week_start      = coalesce((p_payload -> 'profile' ->> 'week_start')::smallint, week_start),
           rest_weekday    = CASE
                               WHEN (p_payload -> 'profile') ? 'rest_weekday'
                               THEN (p_payload -> 'profile' ->> 'rest_weekday')::smallint
                               ELSE rest_weekday
                             END,
           show_rate       = coalesce((p_payload -> 'profile' ->> 'show_rate')::boolean, show_rate),
           schema_version  = coalesce((p_payload -> 'profile' ->> 'schema_version')::integer, schema_version),
           onboarded_at    = coalesce((p_payload -> 'profile' ->> 'onboarded_at')::timestamptz, onboarded_at),
           last_export_at  = coalesce((p_payload -> 'profile' ->> 'last_export_at')::timestamptz, last_export_at),
           export_reminder = coalesce((p_payload -> 'profile' ->> 'export_reminder')::boolean, export_reminder)
     WHERE id = v_user;
  END IF;

  -- 2. periods (pass 1: main_goal_id = NULL to break circular FK periods <-> goals)
  INSERT INTO public.periods (
    id, user_id, name, starts_on, ends_on, sort_order, note,
    main_goal_id, is_archived, created_at, updated_at, deleted_at
  )
  SELECT
    coalesce((r ->> 'id')::uuid, gen_random_uuid()),
    v_user,
    r ->> 'name',
    (r ->> 'starts_on')::date,
    (r ->> 'ends_on')::date,
    coalesce((r ->> 'sort_order')::integer, 0),
    r ->> 'note',
    NULL,
    coalesce((r ->> 'is_archived')::boolean, false),
    coalesce((r ->> 'created_at')::timestamptz, now()),
    coalesce((r ->> 'updated_at')::timestamptz, now()),
    (r ->> 'deleted_at')::timestamptz
  FROM jsonb_array_elements(coalesce(p_payload -> 'periods', '[]'::jsonb)) AS r
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    starts_on = EXCLUDED.starts_on,
    ends_on = EXCLUDED.ends_on,
    sort_order = EXCLUDED.sort_order,
    note = EXCLUDED.note,
    is_archived = EXCLUDED.is_archived,
    deleted_at = EXCLUDED.deleted_at
  WHERE public.periods.user_id = v_user;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_inserted := v_inserted || jsonb_build_object('periods', v_n);

  -- 3a. goals (parents first: parent_goal_id IS NULL)
  INSERT INTO public.goals (
    id, user_id, period_id, parent_goal_id, name, note, measure_type, unit,
    total_target, deadline, status, paused_from, paused_until, deadline_shifted,
    is_favorite, unit_key, sort_order, created_at, updated_at, deleted_at
  )
  SELECT
    coalesce((r ->> 'id')::uuid, gen_random_uuid()),
    v_user,
    (r ->> 'period_id')::uuid,
    NULL,
    r ->> 'name',
    r ->> 'note',
    r ->> 'measure_type',
    r ->> 'unit',
    (r ->> 'total_target')::numeric(14, 4),
    (r ->> 'deadline')::date,
    coalesce(r ->> 'status', 'active'),
    (r ->> 'paused_from')::date,
    (r ->> 'paused_until')::date,
    coalesce((r ->> 'deadline_shifted')::boolean, false),
    coalesce((r ->> 'is_favorite')::boolean, false),
    r ->> 'unit_key',
    coalesce((r ->> 'sort_order')::integer, 0),
    coalesce((r ->> 'created_at')::timestamptz, now()),
    coalesce((r ->> 'updated_at')::timestamptz, now()),
    (r ->> 'deleted_at')::timestamptz
  FROM jsonb_array_elements(coalesce(p_payload -> 'goals', '[]'::jsonb)) AS r
  WHERE (r ->> 'parent_goal_id') IS NULL
  ON CONFLICT (id) DO UPDATE SET
    period_id = EXCLUDED.period_id,
    name = EXCLUDED.name,
    note = EXCLUDED.note,
    total_target = EXCLUDED.total_target,
    deadline = EXCLUDED.deadline,
    status = EXCLUDED.status,
    paused_from = EXCLUDED.paused_from,
    paused_until = EXCLUDED.paused_until,
    deadline_shifted = EXCLUDED.deadline_shifted,
    is_favorite = EXCLUDED.is_favorite,
    unit_key = EXCLUDED.unit_key,
    sort_order = EXCLUDED.sort_order,
    deleted_at = EXCLUDED.deleted_at
  WHERE public.goals.user_id = v_user;
  GET DIAGNOSTICS v_n = ROW_COUNT;

  -- 3b. goals (children: parent_goal_id IS NOT NULL)
  INSERT INTO public.goals (
    id, user_id, period_id, parent_goal_id, name, note, measure_type, unit,
    total_target, deadline, status, paused_from, paused_until, deadline_shifted,
    is_favorite, unit_key, sort_order, created_at, updated_at, deleted_at
  )
  SELECT
    coalesce((r ->> 'id')::uuid, gen_random_uuid()),
    v_user,
    (r ->> 'period_id')::uuid,
    (r ->> 'parent_goal_id')::uuid,
    r ->> 'name',
    r ->> 'note',
    r ->> 'measure_type',
    r ->> 'unit',
    (r ->> 'total_target')::numeric(14, 4),
    (r ->> 'deadline')::date,
    coalesce(r ->> 'status', 'active'),
    (r ->> 'paused_from')::date,
    (r ->> 'paused_until')::date,
    coalesce((r ->> 'deadline_shifted')::boolean, false),
    coalesce((r ->> 'is_favorite')::boolean, false),
    r ->> 'unit_key',
    coalesce((r ->> 'sort_order')::integer, 0),
    coalesce((r ->> 'created_at')::timestamptz, now()),
    coalesce((r ->> 'updated_at')::timestamptz, now()),
    (r ->> 'deleted_at')::timestamptz
  FROM jsonb_array_elements(coalesce(p_payload -> 'goals', '[]'::jsonb)) AS r
  WHERE (r ->> 'parent_goal_id') IS NOT NULL
  ON CONFLICT (id) DO UPDATE SET
    period_id = EXCLUDED.period_id,
    parent_goal_id = EXCLUDED.parent_goal_id,
    name = EXCLUDED.name,
    note = EXCLUDED.note,
    total_target = EXCLUDED.total_target,
    deadline = EXCLUDED.deadline,
    status = EXCLUDED.status,
    paused_from = EXCLUDED.paused_from,
    paused_until = EXCLUDED.paused_until,
    deadline_shifted = EXCLUDED.deadline_shifted,
    is_favorite = EXCLUDED.is_favorite,
    unit_key = EXCLUDED.unit_key,
    sort_order = EXCLUDED.sort_order,
    deleted_at = EXCLUDED.deleted_at
  WHERE public.goals.user_id = v_user;
  v_inserted := v_inserted || jsonb_build_object('goals', v_n + (SELECT count(*) FROM jsonb_array_elements(coalesce(p_payload -> 'goals', '[]'::jsonb)) AS r WHERE (r ->> 'parent_goal_id') IS NOT NULL));

  -- 4. periods (pass 2: restore main_goal_id now that goals exist)
  UPDATE public.periods p
     SET main_goal_id = (r ->> 'main_goal_id')::uuid
    FROM jsonb_array_elements(coalesce(p_payload -> 'periods', '[]'::jsonb)) AS r
   WHERE p.id = (r ->> 'id')::uuid
     AND p.user_id = v_user
     AND (r ->> 'main_goal_id') IS NOT NULL;

  -- 5. stage_items
  INSERT INTO public.stage_items (
    id, user_id, goal_id, name, position, due_on, status,
    completed_on, cancelled_on, created_at, updated_at, deleted_at
  )
  SELECT
    coalesce((r ->> 'id')::uuid, gen_random_uuid()),
    v_user,
    (r ->> 'goal_id')::uuid,
    r ->> 'name',
    coalesce((r ->> 'position')::integer, 0),
    (r ->> 'due_on')::date,
    coalesce(r ->> 'status', 'active'),
    (r ->> 'completed_on')::date,
    (r ->> 'cancelled_on')::date,
    coalesce((r ->> 'created_at')::timestamptz, now()),
    coalesce((r ->> 'updated_at')::timestamptz, now()),
    (r ->> 'deleted_at')::timestamptz
  FROM jsonb_array_elements(coalesce(p_payload -> 'stage_items', '[]'::jsonb)) AS r
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    position = EXCLUDED.position,
    due_on = EXCLUDED.due_on,
    status = EXCLUDED.status,
    completed_on = EXCLUDED.completed_on,
    cancelled_on = EXCLUDED.cancelled_on,
    deleted_at = EXCLUDED.deleted_at
  WHERE public.stage_items.user_id = v_user;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_inserted := v_inserted || jsonb_build_object('stage_items', v_n);

  -- 6. actions
  INSERT INTO public.actions (
    id, user_id, goal_id, measure_type, unit, name, recurrence, days_of_week,
    times_per_week, interval_days, interval_anchor, starts_on, input_step,
    is_paused, paused_until, sort_order, unit_key, is_archived, stalled_ack_on,
    created_at, updated_at, deleted_at
  )
  SELECT
    coalesce((r ->> 'id')::uuid, gen_random_uuid()),
    v_user,
    (r ->> 'goal_id')::uuid,
    r ->> 'measure_type',
    r ->> 'unit',
    r ->> 'name',
    coalesce(r ->> 'recurrence', 'daily'),
    CASE
      WHEN r ? 'days_of_week' AND jsonb_typeof(r -> 'days_of_week') = 'array'
      THEN (SELECT array_agg(x::smallint) FROM jsonb_array_elements_text(r -> 'days_of_week') AS x)
      ELSE NULL
    END,
    (r ->> 'times_per_week')::smallint,
    (r ->> 'interval_days')::smallint,
    (r ->> 'interval_anchor')::date,
    coalesce((r ->> 'starts_on')::date, current_date),
    coalesce((r ->> 'input_step')::numeric(8, 4), 1),
    coalesce((r ->> 'is_paused')::boolean, false),
    (r ->> 'paused_until')::date,
    coalesce((r ->> 'sort_order')::integer, 0),
    r ->> 'unit_key',
    coalesce((r ->> 'is_archived')::boolean, false),
    (r ->> 'stalled_ack_on')::date,
    coalesce((r ->> 'created_at')::timestamptz, now()),
    coalesce((r ->> 'updated_at')::timestamptz, now()),
    (r ->> 'deleted_at')::timestamptz
  FROM jsonb_array_elements(coalesce(p_payload -> 'actions', '[]'::jsonb)) AS r
  ON CONFLICT (id) DO UPDATE SET
    goal_id = EXCLUDED.goal_id,
    name = EXCLUDED.name,
    recurrence = EXCLUDED.recurrence,
    days_of_week = EXCLUDED.days_of_week,
    times_per_week = EXCLUDED.times_per_week,
    interval_days = EXCLUDED.interval_days,
    interval_anchor = EXCLUDED.interval_anchor,
    starts_on = EXCLUDED.starts_on,
    input_step = EXCLUDED.input_step,
    is_paused = EXCLUDED.is_paused,
    paused_until = EXCLUDED.paused_until,
    sort_order = EXCLUDED.sort_order,
    unit_key = EXCLUDED.unit_key,
    is_archived = EXCLUDED.is_archived,
    stalled_ack_on = EXCLUDED.stalled_ack_on,
    deleted_at = EXCLUDED.deleted_at
  WHERE public.actions.user_id = v_user;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_inserted := v_inserted || jsonb_build_object('actions', v_n);

  -- 7. action_targets
  INSERT INTO public.action_targets (
    id, user_id, action_id, effective_from, weekly_target, points_weight,
    created_at, updated_at
  )
  SELECT
    coalesce((r ->> 'id')::uuid, gen_random_uuid()),
    v_user,
    (r ->> 'action_id')::uuid,
    (r ->> 'effective_from')::date,
    (r ->> 'weekly_target')::numeric(14, 4),
    coalesce((r ->> 'points_weight')::numeric(6, 2), 1),
    coalesce((r ->> 'created_at')::timestamptz, now()),
    coalesce((r ->> 'updated_at')::timestamptz, now())
  FROM jsonb_array_elements(coalesce(p_payload -> 'action_targets', '[]'::jsonb)) AS r
  ON CONFLICT (action_id, effective_from) DO UPDATE SET
    weekly_target = EXCLUDED.weekly_target,
    points_weight = EXCLUDED.points_weight
  WHERE public.action_targets.user_id = v_user;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_inserted := v_inserted || jsonb_build_object('action_targets', v_n);

  -- 8. action_goal_links (app.snapshot_restore scoped strictly to this insert per ADR-15 #5)
  PERFORM set_config('app.snapshot_restore', 'on', true);
  INSERT INTO public.action_goal_links (
    id, user_id, action_id, goal_id, from_date, to_date, created_at, updated_at
  )
  SELECT
    coalesce((r ->> 'id')::uuid, gen_random_uuid()),
    v_user,
    (r ->> 'action_id')::uuid,
    (r ->> 'goal_id')::uuid,
    (r ->> 'from_date')::date,
    (r ->> 'to_date')::date,
    coalesce((r ->> 'created_at')::timestamptz, now()),
    coalesce((r ->> 'updated_at')::timestamptz, now())
  FROM jsonb_array_elements(coalesce(p_payload -> 'action_goal_links', '[]'::jsonb)) AS r
  ON CONFLICT (id) DO UPDATE SET
    to_date = EXCLUDED.to_date
  WHERE public.action_goal_links.user_id = v_user;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  PERFORM set_config('app.snapshot_restore', 'off', true);
  v_inserted := v_inserted || jsonb_build_object('action_goal_links', v_n);

  -- 9. logs (sorted: entries before corrections, then seq & logged_at for supersedes FK)
  INSERT INTO public.logs (
    id, user_id, action_id, stage_id, log_date, logged_at, quantity,
    kind, source, scope, supersedes, voided, voided_at, edited_at,
    seq, note, client_mutation_id, created_at, updated_at, deleted_at
  )
  SELECT
    (r ->> 'id')::uuid,
    v_user,
    (r ->> 'action_id')::uuid,
    (r ->> 'stage_id')::uuid,
    (r ->> 'log_date')::date,
    coalesce((r ->> 'logged_at')::timestamptz, now()),
    (r ->> 'quantity')::numeric(14, 4),
    r ->> 'kind',
    coalesce(r ->> 'source', 'manual'),
    r ->> 'scope',
    CASE
      WHEN r ? 'supersedes' AND jsonb_typeof(r -> 'supersedes') = 'array'
      THEN coalesce((SELECT array_agg(x::uuid) FROM jsonb_array_elements_text(r -> 'supersedes') AS x), '{}'::uuid[])
      ELSE '{}'::uuid[]
    END,
    coalesce((r ->> 'voided')::boolean, false),
    (r ->> 'voided_at')::timestamptz,
    (r ->> 'edited_at')::timestamptz,
    coalesce((r ->> 'seq')::bigint, 0),
    r ->> 'note',
    (r ->> 'client_mutation_id')::uuid,
    coalesce((r ->> 'created_at')::timestamptz, now()),
    coalesce((r ->> 'updated_at')::timestamptz, now()),
    (r ->> 'deleted_at')::timestamptz
  FROM jsonb_array_elements(coalesce(p_payload -> 'logs', '[]'::jsonb)) AS r
  ORDER BY
    CASE WHEN (r ->> 'kind') = 'entry' THEN 0 ELSE 1 END,
    coalesce((r ->> 'seq')::bigint, 0) ASC,
    coalesce((r ->> 'logged_at')::timestamptz, now()) ASC
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_inserted := v_inserted || jsonb_build_object('logs', v_n);

  -- 10. week_targets
  INSERT INTO public.week_targets (
    id, user_id, action_id, week_start, expected_days, available_days,
    original_target, adjusted_target, weight_snapshot, required_points,
    snapshot_at, frozen_at, created_at, updated_at
  )
  SELECT
    coalesce((r ->> 'id')::uuid, gen_random_uuid()),
    v_user,
    (r ->> 'action_id')::uuid,
    (r ->> 'week_start')::date,
    (r ->> 'expected_days')::smallint,
    (r ->> 'available_days')::smallint,
    (r ->> 'original_target')::numeric(14, 4),
    (r ->> 'adjusted_target')::numeric(14, 4),
    (r ->> 'weight_snapshot')::numeric(6, 2),
    (r ->> 'required_points')::numeric(14, 4),
    (r ->> 'snapshot_at')::timestamptz,
    (r ->> 'frozen_at')::timestamptz,
    coalesce((r ->> 'created_at')::timestamptz, now()),
    coalesce((r ->> 'updated_at')::timestamptz, now())
  FROM jsonb_array_elements(coalesce(p_payload -> 'week_targets', '[]'::jsonb)) AS r
  ON CONFLICT (action_id, week_start) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_inserted := v_inserted || jsonb_build_object('week_targets', v_n);

  -- 11. week_snapshots
  INSERT INTO public.week_snapshots (
    id, user_id, week_start, snapshot_at, reason, deduction, negatives,
    created_at, updated_at
  )
  SELECT
    coalesce((r ->> 'id')::uuid, gen_random_uuid()),
    v_user,
    (r ->> 'week_start')::date,
    (r ->> 'snapshot_at')::timestamptz,
    coalesce(r ->> 'reason', 'log'),
    coalesce((r ->> 'deduction')::numeric(14, 2), 0),
    coalesce(r -> 'negatives', '{}'::jsonb),
    coalesce((r ->> 'created_at')::timestamptz, now()),
    coalesce((r ->> 'updated_at')::timestamptz, now())
  FROM jsonb_array_elements(coalesce(p_payload -> 'week_snapshots', '[]'::jsonb)) AS r
  ON CONFLICT (user_id, week_start) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_inserted := v_inserted || jsonb_build_object('week_snapshots', v_n);

  -- 12. goal_week_snapshots
  INSERT INTO public.goal_week_snapshots (
    id, user_id, goal_id, week_start, total_target, created_at, updated_at
  )
  SELECT
    coalesce((r ->> 'id')::uuid, gen_random_uuid()),
    v_user,
    (r ->> 'goal_id')::uuid,
    (r ->> 'week_start')::date,
    (r ->> 'total_target')::numeric(14, 4),
    coalesce((r ->> 'created_at')::timestamptz, now()),
    coalesce((r ->> 'updated_at')::timestamptz, now())
  FROM jsonb_array_elements(coalesce(p_payload -> 'goal_week_snapshots', '[]'::jsonb)) AS r
  ON CONFLICT (goal_id, week_start) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_inserted := v_inserted || jsonb_build_object('goal_week_snapshots', v_n);

  -- 13. goal_completions
  INSERT INTO public.goal_completions (
    id, user_id, goal_id, reached_on, percentage, created_at, deleted_at
  )
  SELECT
    coalesce((r ->> 'id')::uuid, gen_random_uuid()),
    v_user,
    (r ->> 'goal_id')::uuid,
    (r ->> 'reached_on')::date,
    (r ->> 'percentage')::numeric(6, 2),
    coalesce((r ->> 'created_at')::timestamptz, now()),
    (r ->> 'deleted_at')::timestamptz
  FROM jsonb_array_elements(coalesce(p_payload -> 'goal_completions', '[]'::jsonb)) AS r
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_inserted := v_inserted || jsonb_build_object('goal_completions', v_n);

  -- 14. day_marks
  INSERT INTO public.day_marks (
    id, user_id, day_date, kind, reason, note, created_at, updated_at, deleted_at
  )
  SELECT
    coalesce((r ->> 'id')::uuid, gen_random_uuid()),
    v_user,
    (r ->> 'day_date')::date,
    r ->> 'kind',
    r ->> 'reason',
    r ->> 'note',
    coalesce((r ->> 'created_at')::timestamptz, now()),
    coalesce((r ->> 'updated_at')::timestamptz, now()),
    (r ->> 'deleted_at')::timestamptz
  FROM jsonb_array_elements(coalesce(p_payload -> 'day_marks', '[]'::jsonb)) AS r
  ON CONFLICT (id) DO UPDATE SET
    kind = EXCLUDED.kind,
    reason = EXCLUDED.reason,
    note = EXCLUDED.note,
    deleted_at = EXCLUDED.deleted_at
  WHERE public.day_marks.user_id = v_user;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_inserted := v_inserted || jsonb_build_object('day_marks', v_n);

  -- 15. action_exceptions
  INSERT INTO public.action_exceptions (
    id, user_id, action_id, from_date, to_date, reason, note,
    created_at, updated_at, deleted_at
  )
  SELECT
    coalesce((r ->> 'id')::uuid, gen_random_uuid()),
    v_user,
    (r ->> 'action_id')::uuid,
    (r ->> 'from_date')::date,
    (r ->> 'to_date')::date,
    r ->> 'reason',
    r ->> 'note',
    coalesce((r ->> 'created_at')::timestamptz, now()),
    coalesce((r ->> 'updated_at')::timestamptz, now()),
    (r ->> 'deleted_at')::timestamptz
  FROM jsonb_array_elements(coalesce(p_payload -> 'action_exceptions', '[]'::jsonb)) AS r
  ON CONFLICT (id) DO UPDATE SET
    from_date = EXCLUDED.from_date,
    to_date = EXCLUDED.to_date,
    reason = EXCLUDED.reason,
    note = EXCLUDED.note,
    deleted_at = EXCLUDED.deleted_at
  WHERE public.action_exceptions.user_id = v_user;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_inserted := v_inserted || jsonb_build_object('action_exceptions', v_n);

  -- 16. goal_links
  INSERT INTO public.goal_links (
    id, user_id, goal_id, label, url, position, created_at, updated_at, deleted_at
  )
  SELECT
    coalesce((r ->> 'id')::uuid, gen_random_uuid()),
    v_user,
    (r ->> 'goal_id')::uuid,
    r ->> 'label',
    r ->> 'url',
    coalesce((r ->> 'position')::integer, 0),
    coalesce((r ->> 'created_at')::timestamptz, now()),
    coalesce((r ->> 'updated_at')::timestamptz, now()),
    (r ->> 'deleted_at')::timestamptz
  FROM jsonb_array_elements(coalesce(p_payload -> 'goal_links', '[]'::jsonb)) AS r
  ON CONFLICT (id) DO UPDATE SET
    label = EXCLUDED.label,
    url = EXCLUDED.url,
    position = EXCLUDED.position,
    deleted_at = EXCLUDED.deleted_at
  WHERE public.goal_links.user_id = v_user;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_inserted := v_inserted || jsonb_build_object('goal_links', v_n);

  -- 17. negative_habits
  INSERT INTO public.negative_habits (
    id, user_id, name, weight, status, sort_order, created_at, updated_at, deleted_at
  )
  SELECT
    coalesce((r ->> 'id')::uuid, gen_random_uuid()),
    v_user,
    r ->> 'name',
    coalesce((r ->> 'weight')::numeric(4, 2), 1),
    coalesce(r ->> 'status', 'active'),
    coalesce((r ->> 'sort_order')::integer, 0),
    coalesce((r ->> 'created_at')::timestamptz, now()),
    coalesce((r ->> 'updated_at')::timestamptz, now()),
    (r ->> 'deleted_at')::timestamptz
  FROM jsonb_array_elements(coalesce(p_payload -> 'negative_habits', '[]'::jsonb)) AS r
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    weight = EXCLUDED.weight,
    status = EXCLUDED.status,
    sort_order = EXCLUDED.sort_order,
    deleted_at = EXCLUDED.deleted_at
  WHERE public.negative_habits.user_id = v_user;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_inserted := v_inserted || jsonb_build_object('negative_habits', v_n);

  -- 18. negative_occurrences
  INSERT INTO public.negative_occurrences (
    id, user_id, negative_id, log_date, occurred, weight_applied, reason, note,
    created_at, updated_at, deleted_at
  )
  SELECT
    (r ->> 'id')::uuid,
    v_user,
    (r ->> 'negative_id')::uuid,
    (r ->> 'log_date')::date,
    (r ->> 'occurred')::boolean,
    (r ->> 'weight_applied')::numeric(4, 2),
    r ->> 'reason',
    r ->> 'note',
    coalesce((r ->> 'created_at')::timestamptz, now()),
    coalesce((r ->> 'updated_at')::timestamptz, now()),
    (r ->> 'deleted_at')::timestamptz
  FROM jsonb_array_elements(coalesce(p_payload -> 'negative_occurrences', '[]'::jsonb)) AS r
  ON CONFLICT (id) DO UPDATE SET
    occurred = EXCLUDED.occurred,
    weight_applied = EXCLUDED.weight_applied,
    reason = EXCLUDED.reason,
    note = EXCLUDED.note,
    deleted_at = EXCLUDED.deleted_at
  WHERE public.negative_occurrences.user_id = v_user;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_inserted := v_inserted || jsonb_build_object('negative_occurrences', v_n);

  -- 19. templates
  INSERT INTO public.templates (
    id, user_id, name, kind, payload, created_at, updated_at, deleted_at
  )
  SELECT
    coalesce((r ->> 'id')::uuid, gen_random_uuid()),
    v_user,
    r ->> 'name',
    r ->> 'kind',
    r -> 'payload',
    coalesce((r ->> 'created_at')::timestamptz, now()),
    coalesce((r ->> 'updated_at')::timestamptz, now()),
    (r ->> 'deleted_at')::timestamptz
  FROM jsonb_array_elements(coalesce(p_payload -> 'templates', '[]'::jsonb)) AS r
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    payload = EXCLUDED.payload,
    deleted_at = EXCLUDED.deleted_at
  WHERE public.templates.user_id = v_user;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_inserted := v_inserted || jsonb_build_object('templates', v_n);

  -- 20. timer_sessions
  INSERT INTO public.timer_sessions (
    id, user_id, action_id, started_at, ended_at, seconds, log_date, status, log_id,
    created_at, updated_at
  )
  SELECT
    coalesce((r ->> 'id')::uuid, gen_random_uuid()),
    v_user,
    (r ->> 'action_id')::uuid,
    (r ->> 'started_at')::timestamptz,
    (r ->> 'ended_at')::timestamptz,
    (r ->> 'seconds')::integer,
    (r ->> 'log_date')::date,
    coalesce(r ->> 'status', 'done'),
    (r ->> 'log_id')::uuid,
    coalesce((r ->> 'created_at')::timestamptz, now()),
    coalesce((r ->> 'updated_at')::timestamptz, now())
  FROM jsonb_array_elements(coalesce(p_payload -> 'timer_sessions', '[]'::jsonb)) AS r
  ON CONFLICT (id) DO UPDATE SET
    ended_at = EXCLUDED.ended_at,
    seconds = EXCLUDED.seconds,
    status = EXCLUDED.status,
    log_id = EXCLUDED.log_id
  WHERE public.timer_sessions.user_id = v_user;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_inserted := v_inserted || jsonb_build_object('timer_sessions', v_n);

  -- 21. goal_changes
  INSERT INTO public.goal_changes (
    id, user_id, goal_id, field, old_value, new_value, changed_at, created_at
  )
  SELECT
    coalesce((r ->> 'id')::uuid, gen_random_uuid()),
    v_user,
    (r ->> 'goal_id')::uuid,
    r ->> 'field',
    r ->> 'old_value',
    r ->> 'new_value',
    coalesce((r ->> 'changed_at')::timestamptz, now()),
    coalesce((r ->> 'created_at')::timestamptz, now())
  FROM jsonb_array_elements(coalesce(p_payload -> 'goal_changes', '[]'::jsonb)) AS r
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_inserted := v_inserted || jsonb_build_object('goal_changes', v_n);

  -- 22. action_adjustments
  INSERT INTO public.action_adjustments (
    id, user_id, action_id, kind, old_value, new_value, source, created_at
  )
  SELECT
    coalesce((r ->> 'id')::uuid, gen_random_uuid()),
    v_user,
    (r ->> 'action_id')::uuid,
    r ->> 'kind',
    r -> 'old_value',
    r -> 'new_value',
    coalesce(r ->> 'source', 'user'),
    coalesce((r ->> 'created_at')::timestamptz, now())
  FROM jsonb_array_elements(coalesce(p_payload -> 'action_adjustments', '[]'::jsonb)) AS r
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_inserted := v_inserted || jsonb_build_object('action_adjustments', v_n);

  -- 23. export_snapshots
  INSERT INTO public.export_snapshots (
    id, user_id, schema_version, record_counts, byte_size,
    restore_tested_at, restore_ok, note, created_at
  )
  SELECT
    coalesce((r ->> 'id')::uuid, gen_random_uuid()),
    v_user,
    coalesce((r ->> 'schema_version')::integer, 1),
    coalesce(r -> 'record_counts', '{}'::jsonb),
    (r ->> 'byte_size')::integer,
    (r ->> 'restore_tested_at')::timestamptz,
    (r ->> 'restore_ok')::boolean,
    r ->> 'note',
    coalesce((r ->> 'created_at')::timestamptz, now())
  FROM jsonb_array_elements(coalesce(p_payload -> 'export_snapshots', '[]'::jsonb)) AS r
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_inserted := v_inserted || jsonb_build_object('export_snapshots', v_n);

  RETURN jsonb_build_object(
    'ok', true,
    'mode', p_mode,
    'counts', v_inserted
  );
END $$;

REVOKE ALL ON FUNCTION public.import_user_snapshot(jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_user_snapshot(jsonb, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.upload_local_snapshot(
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'unauthenticated' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_user::text, 0));

  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION 'invalid_payload';
  END IF;

  IF octet_length(p_payload::text) > 10485760 THEN
    RAISE EXCEPTION 'payload_too_large';
  END IF;

  RETURN public.import_user_snapshot(p_payload, 'merge');
END $$;

REVOKE ALL ON FUNCTION public.upload_local_snapshot(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upload_local_snapshot(jsonb) TO authenticated;
