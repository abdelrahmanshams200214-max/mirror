-- ============================================================
-- Mirror (مرآة) — Migration 0002: Triggers, Guards & log_correction RPC
-- Binding refs: ADR-01, ADR-04, ADR-05, ADR-12, ADR-15
-- Safe Additive & Idempotent.
-- Rollback Notes:
--   Drop triggers created here and drop functions if rolling back before deploy.
-- ============================================================

-- ---------- 1. updated_at (18 updatable tables) & server_stamp (all 23 tables) ----------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.set_server_stamp()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.server_updated_at := now();
  NEW.sync_seq := nextval('public.global_sync_seq');
  RETURN NEW;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles','periods','goals','stage_items','actions',
    'action_goal_links','action_targets','logs','week_targets',
    'week_snapshots','goal_week_snapshots','day_marks',
    'action_exceptions','goal_links','negative_habits',
    'negative_occurrences','templates','timer_sessions'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_updated_at ON public.%I', t, t);
    EXECUTE format(
      'CREATE TRIGGER %I_updated_at BEFORE UPDATE ON public.%I
       FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',
      t, t
    );
  END LOOP;

  FOREACH t IN ARRAY ARRAY[
    'profiles','periods','goals','stage_items','actions',
    'action_goal_links','action_targets','logs','week_targets',
    'week_snapshots','goal_week_snapshots','goal_completions','day_marks',
    'action_exceptions','goal_links','negative_habits','negative_occurrences',
    'templates','timer_sessions','goal_changes','action_adjustments',
    'export_snapshots','sync_conflicts'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_server_stamp ON public.%I', t, t);
    EXECUTE format(
      'CREATE TRIGGER %I_server_stamp BEFORE INSERT OR UPDATE ON public.%I
       FOR EACH ROW EXECUTE FUNCTION public.set_server_stamp()',
      t, t
    );
  END LOOP;
END $$;

-- ---------- 2. Validate IANA timezone on profiles (ADR-15 #5) ----------
CREATE OR REPLACE FUNCTION public.validate_profile_timezone()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.timezone IS NULL OR NOT EXISTS (
    SELECT 1 FROM pg_timezone_names WHERE name = NEW.timezone
  ) THEN
    RAISE EXCEPTION 'invalid_timezone' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS profiles_validate_timezone ON public.profiles;
CREATE TRIGGER profiles_validate_timezone
  BEFORE INSERT OR UPDATE OF timezone ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.validate_profile_timezone();

-- ---------- 3. Relational ownership guard (ADR-05 #4, ADR-15) ----------
CREATE OR REPLACE FUNCTION public.assert_same_owner()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE ok boolean := true;
BEGIN
  IF TG_TABLE_NAME = 'periods' THEN
    IF NEW.main_goal_id IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM public.goals g
         WHERE g.id = NEW.main_goal_id AND g.user_id = NEW.user_id
      ) INTO ok;
    END IF;

  ELSIF TG_TABLE_NAME = 'goals' THEN
    SELECT (NEW.period_id IS NULL OR EXISTS (
              SELECT 1 FROM public.periods p
               WHERE p.id = NEW.period_id AND p.user_id = NEW.user_id
           ))
       AND (NEW.parent_goal_id IS NULL OR EXISTS (
              SELECT 1 FROM public.goals pg
               WHERE pg.id = NEW.parent_goal_id AND pg.user_id = NEW.user_id
           ))
      INTO ok;

  ELSIF TG_TABLE_NAME = 'stage_items' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.goals g
       WHERE g.id = NEW.goal_id AND g.user_id = NEW.user_id
    ) INTO ok;

  ELSIF TG_TABLE_NAME = 'actions' THEN
    IF NEW.goal_id IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM public.goals g
         WHERE g.id = NEW.goal_id AND g.user_id = NEW.user_id
      ) INTO ok;
    END IF;

  ELSIF TG_TABLE_NAME = 'action_goal_links' THEN
    SELECT EXISTS (
             SELECT 1 FROM public.actions a
              WHERE a.id = NEW.action_id AND a.user_id = NEW.user_id
           )
       AND EXISTS (
             SELECT 1 FROM public.goals g
              WHERE g.id = NEW.goal_id AND g.user_id = NEW.user_id
           )
      INTO ok;

  ELSIF TG_TABLE_NAME = 'action_targets' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.actions a
       WHERE a.id = NEW.action_id AND a.user_id = NEW.user_id
    ) INTO ok;

  ELSIF TG_TABLE_NAME = 'logs' THEN
    SELECT EXISTS (
             SELECT 1 FROM public.actions a
              WHERE a.id = NEW.action_id AND a.user_id = NEW.user_id
           )
       AND (NEW.stage_id IS NULL OR EXISTS (
              SELECT 1
                FROM public.stage_items s
                JOIN public.actions a ON a.id = NEW.action_id
               WHERE s.id = NEW.stage_id
                 AND s.user_id = NEW.user_id
                 AND s.goal_id = coalesce(
                       a.goal_id,
                       (SELECT l.goal_id
                          FROM public.action_goal_links l
                         WHERE l.action_id = a.id AND l.to_date IS NULL
                         LIMIT 1)
                     )
           ))
       AND NOT EXISTS (
             SELECT 1 FROM unnest(NEW.supersedes) AS sid (id)
              WHERE NOT EXISTS (
                SELECT 1 FROM public.logs l
                 WHERE l.id = sid.id AND l.user_id = NEW.user_id
              )
           )
      INTO ok;

  ELSIF TG_TABLE_NAME = 'week_targets' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.actions a
       WHERE a.id = NEW.action_id AND a.user_id = NEW.user_id
    ) INTO ok;

  ELSIF TG_TABLE_NAME = 'goal_week_snapshots' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.goals g
       WHERE g.id = NEW.goal_id AND g.user_id = NEW.user_id
    ) INTO ok;

  ELSIF TG_TABLE_NAME = 'goal_completions' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.goals g
       WHERE g.id = NEW.goal_id AND g.user_id = NEW.user_id
    ) INTO ok;

  ELSIF TG_TABLE_NAME = 'action_exceptions' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.actions a
       WHERE a.id = NEW.action_id AND a.user_id = NEW.user_id
    ) INTO ok;

  ELSIF TG_TABLE_NAME = 'goal_links' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.goals g
       WHERE g.id = NEW.goal_id AND g.user_id = NEW.user_id
    ) INTO ok;

  ELSIF TG_TABLE_NAME = 'negative_occurrences' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.negative_habits n
       WHERE n.id = NEW.negative_id AND n.user_id = NEW.user_id
    ) INTO ok;

  ELSIF TG_TABLE_NAME = 'timer_sessions' THEN
    SELECT EXISTS (
             SELECT 1 FROM public.actions a
              WHERE a.id = NEW.action_id AND a.user_id = NEW.user_id
           )
       AND (NEW.log_id IS NULL OR EXISTS (
              SELECT 1 FROM public.logs l
               WHERE l.id = NEW.log_id
                 AND l.user_id = NEW.user_id
                 AND l.action_id = NEW.action_id
           ))
      INTO ok;

  ELSIF TG_TABLE_NAME = 'goal_changes' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.goals g
       WHERE g.id = NEW.goal_id AND g.user_id = NEW.user_id
    ) INTO ok;

  ELSIF TG_TABLE_NAME = 'action_adjustments' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.actions a
       WHERE a.id = NEW.action_id AND a.user_id = NEW.user_id
    ) INTO ok;
  END IF;

  IF NOT ok THEN
    RAISE EXCEPTION 'cross_user_reference' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'periods','goals','stage_items','actions','action_goal_links','action_targets',
    'logs','week_targets','goal_week_snapshots','goal_completions','action_exceptions',
    'goal_links','negative_occurrences','timer_sessions','goal_changes','action_adjustments'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_owner ON public.%I', t, t);
    EXECUTE format(
      'CREATE TRIGGER %I_owner BEFORE INSERT OR UPDATE ON public.%I
       FOR EACH ROW EXECUTE FUNCTION public.assert_same_owner()',
      t, t
    );
  END LOOP;
END $$;

-- ---------- 4. Goal hierarchy: bidirectional max 2 levels, no cycles (ADR-15 #3) ----------
CREATE OR REPLACE FUNCTION public.check_goal_hierarchy()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE par public.goals%ROWTYPE;
BEGIN
  IF NEW.parent_goal_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.parent_goal_id = NEW.id THEN
    RAISE EXCEPTION 'goal_is_own_parent';
  END IF;
  SELECT * INTO par FROM public.goals WHERE id = NEW.parent_goal_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'goal_parent_missing';
  END IF;
  IF par.user_id <> NEW.user_id THEN
    RAISE EXCEPTION 'cross_user_reference' USING ERRCODE = '42501';
  END IF;
  IF par.parent_goal_id IS NOT NULL THEN
    RAISE EXCEPTION 'goal_depth_exceeded';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.goals c
     WHERE c.parent_goal_id = NEW.id AND c.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'goal_depth_exceeded';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS goals_hierarchy ON public.goals;
CREATE TRIGGER goals_hierarchy
  BEFORE INSERT OR UPDATE OF parent_goal_id ON public.goals
  FOR EACH ROW EXECUTE FUNCTION public.check_goal_hierarchy();

-- ---------- 5. Lock measure_type and unit after first log, link, or active children (ADR-15 #4) ----------
CREATE OR REPLACE FUNCTION public.lock_measure_type()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_TABLE_NAME = 'goals' THEN
    IF NEW.measure_type <> OLD.measure_type OR NEW.unit <> OLD.unit THEN
      IF EXISTS (
        SELECT 1 FROM public.logs l
         JOIN public.actions a ON a.id = l.action_id
        WHERE a.goal_id = NEW.id
      ) OR EXISTS (
        SELECT 1 FROM public.logs l
         JOIN public.action_goal_links agl ON agl.action_id = l.action_id
        WHERE agl.goal_id = NEW.id
      ) THEN
        RAISE EXCEPTION 'measure_locked_after_log';
      END IF;
      IF EXISTS (
        SELECT 1 FROM public.actions a
        WHERE a.goal_id = NEW.id AND a.deleted_at IS NULL
      ) OR EXISTS (
        SELECT 1 FROM public.action_goal_links agl
        WHERE agl.goal_id = NEW.id
      ) THEN
        RAISE EXCEPTION 'measure_locked_after_link';
      END IF;
      IF EXISTS (
        SELECT 1 FROM public.goals c
         WHERE c.parent_goal_id = NEW.id AND c.deleted_at IS NULL
      ) THEN
        RAISE EXCEPTION 'measure_locked_by_children';
      END IF;
    END IF;
  ELSIF TG_TABLE_NAME = 'actions' THEN
    IF NEW.measure_type <> OLD.measure_type OR NEW.unit <> OLD.unit THEN
      IF EXISTS (
        SELECT 1 FROM public.logs l WHERE l.action_id = NEW.id
      ) THEN
        RAISE EXCEPTION 'measure_locked_after_log';
      END IF;
      IF OLD.goal_id IS NOT NULL OR EXISTS (
        SELECT 1 FROM public.action_goal_links agl WHERE agl.action_id = NEW.id
      ) THEN
        RAISE EXCEPTION 'measure_locked_after_link';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS goals_measure_lock ON public.goals;
CREATE TRIGGER goals_measure_lock
  BEFORE UPDATE ON public.goals
  FOR EACH ROW EXECUTE FUNCTION public.lock_measure_type();

DROP TRIGGER IF EXISTS actions_measure_lock ON public.actions;
CREATE TRIGGER actions_measure_lock
  BEFORE UPDATE ON public.actions
  FOR EACH ROW EXECUTE FUNCTION public.lock_measure_type();

-- ---------- 6. Action-Goal link validation (ADR-05 #1, ADR-15 #5) ----------
CREATE OR REPLACE FUNCTION public.check_link()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  a public.actions%ROWTYPE;
  g public.goals%ROWTYPE;
  first_log date;
  is_restore boolean := coalesce(current_setting('app.snapshot_restore', true), '') = 'on';
BEGIN
  SELECT * INTO a FROM public.actions WHERE id = NEW.action_id;
  SELECT * INTO g FROM public.goals WHERE id = NEW.goal_id;

  IF TG_OP = 'UPDATE'
     AND NEW.user_id = OLD.user_id
     AND NEW.action_id = OLD.action_id
     AND NEW.goal_id = OLD.goal_id
     AND NEW.from_date = OLD.from_date THEN
    IF NEW.to_date IS NOT NULL AND NEW.to_date < NEW.from_date THEN
      RAISE EXCEPTION 'link_window_invalid';
    END IF;
    -- Re-opening a closed link still forbids archived/abandoned goals
    IF OLD.to_date IS NOT NULL AND NEW.to_date IS NULL
       AND g.status IN ('archived', 'abandoned') THEN
      RAISE EXCEPTION 'link_goal_not_linkable';
    END IF;
    RETURN NEW;
  END IF;

  IF a.measure_type <> g.measure_type OR a.unit <> g.unit THEN
    RAISE EXCEPTION 'link_measure_mismatch';
  END IF;

  IF NOT is_restore THEN
    IF g.status IN ('archived', 'abandoned') THEN
      RAISE EXCEPTION 'link_goal_not_linkable';
    END IF;
    SELECT min(log_date) INTO first_log
      FROM public.logs
     WHERE action_id = NEW.action_id AND NOT voided;
    IF first_log IS NOT NULL AND NEW.from_date < first_log THEN
      RAISE EXCEPTION 'link_before_first_log';
    END IF;
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS action_goal_links_check ON public.action_goal_links;
CREATE TRIGGER action_goal_links_check
  BEFORE INSERT OR UPDATE ON public.action_goal_links
  FOR EACH ROW EXECUTE FUNCTION public.check_link();

-- ---------- 7. Reject future logs in user local timezone (§3.4, §10.12) ----------
CREATE OR REPLACE FUNCTION public.reject_future_log()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  tz text;
  d date;
BEGIN
  SELECT timezone INTO tz FROM public.profiles WHERE id = NEW.user_id;
  d := (now() AT TIME ZONE coalesce(tz, 'UTC'))::date;
  IF NEW.log_date > d THEN
    RAISE EXCEPTION 'future_log_not_allowed';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS logs_not_future ON public.logs;
CREATE TRIGGER logs_not_future
  BEFORE INSERT OR UPDATE OF log_date ON public.logs
  FOR EACH ROW EXECUTE FUNCTION public.reject_future_log();

DROP TRIGGER IF EXISTS negative_occurrences_not_future ON public.negative_occurrences;
CREATE TRIGGER negative_occurrences_not_future
  BEFORE INSERT OR UPDATE OF log_date ON public.negative_occurrences
  FOR EACH ROW EXECUTE FUNCTION public.reject_future_log();

-- ---------- 8. Stages denominator sync (ADR-01, §10.9) ----------
CREATE OR REPLACE FUNCTION public.sync_stage_total()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE gid uuid;
BEGIN
  gid := coalesce(NEW.goal_id, OLD.goal_id);
  UPDATE public.goals g
     SET total_target = (
       SELECT count(*)
         FROM public.stage_items s
        WHERE s.goal_id = gid
          AND s.deleted_at IS NULL
          AND (
            s.status IN ('active', 'done')
            OR (s.status = 'cancelled' AND s.completed_on IS NOT NULL)
          )
     )
   WHERE g.id = gid AND g.measure_type = 'stages';
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS stage_items_total ON public.stage_items;
CREATE TRIGGER stage_items_total
  AFTER INSERT OR UPDATE OR DELETE ON public.stage_items
  FOR EACH ROW EXECUTE FUNCTION public.sync_stage_total();

-- ---------- 9. Freeze closed weeks on UPDATE OR DELETE across all 3 snapshot tables (ADR-05 #2, ADR-15 #1) ----------
CREATE OR REPLACE FUNCTION public.freeze_week()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  tz text;
  d date;
  allow_reset boolean := coalesce(current_setting('app.allow_account_reset', true), '') = 'on';
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF allow_reset THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'week_already_frozen';
  END IF;

  SELECT timezone INTO tz FROM public.profiles WHERE id = OLD.user_id;
  d := (now() AT TIME ZONE coalesce(tz, 'UTC'))::date;

  IF OLD.week_start + 6 < d THEN
    IF TG_TABLE_NAME = 'week_targets' THEN
      IF NEW.user_id IS NOT DISTINCT FROM OLD.user_id
         AND NEW.action_id IS NOT DISTINCT FROM OLD.action_id
         AND NEW.week_start IS NOT DISTINCT FROM OLD.week_start
         AND NEW.expected_days IS NOT DISTINCT FROM OLD.expected_days
         AND NEW.available_days IS NOT DISTINCT FROM OLD.available_days
         AND NEW.original_target IS NOT DISTINCT FROM OLD.original_target
         AND NEW.adjusted_target IS NOT DISTINCT FROM OLD.adjusted_target
         AND NEW.weight_snapshot IS NOT DISTINCT FROM OLD.weight_snapshot
         AND NEW.required_points IS NOT DISTINCT FROM OLD.required_points
         AND NEW.snapshot_at IS NOT DISTINCT FROM OLD.snapshot_at
         AND NEW.frozen_at IS NOT DISTINCT FROM OLD.frozen_at THEN
        RETURN OLD;
      END IF;
    ELSIF TG_TABLE_NAME = 'week_snapshots' THEN
      IF NEW.user_id IS NOT DISTINCT FROM OLD.user_id
         AND NEW.week_start IS NOT DISTINCT FROM OLD.week_start
         AND NEW.snapshot_at IS NOT DISTINCT FROM OLD.snapshot_at
         AND NEW.reason IS NOT DISTINCT FROM OLD.reason
         AND NEW.deduction IS NOT DISTINCT FROM OLD.deduction
         AND NEW.negatives IS NOT DISTINCT FROM OLD.negatives THEN
        RETURN OLD;
      END IF;
    ELSIF TG_TABLE_NAME = 'goal_week_snapshots' THEN
      IF NEW.user_id IS NOT DISTINCT FROM OLD.user_id
         AND NEW.goal_id IS NOT DISTINCT FROM OLD.goal_id
         AND NEW.week_start IS NOT DISTINCT FROM OLD.week_start
         AND NEW.total_target IS NOT DISTINCT FROM OLD.total_target THEN
        RETURN OLD;
      END IF;
    END IF;

    RAISE EXCEPTION 'week_already_frozen';
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS week_targets_freeze ON public.week_targets;
CREATE TRIGGER week_targets_freeze
  BEFORE UPDATE OR DELETE ON public.week_targets
  FOR EACH ROW EXECUTE FUNCTION public.freeze_week();

DROP TRIGGER IF EXISTS week_snapshots_freeze ON public.week_snapshots;
CREATE TRIGGER week_snapshots_freeze
  BEFORE UPDATE OR DELETE ON public.week_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.freeze_week();

DROP TRIGGER IF EXISTS goal_week_snapshots_freeze ON public.goal_week_snapshots;
CREATE TRIGGER goal_week_snapshots_freeze
  BEFORE UPDATE OR DELETE ON public.goal_week_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.freeze_week();

-- ---------- 10. Hard delete protection & append-only logs guard (ADR-05 #3, ADR-15 #2) ----------
CREATE OR REPLACE FUNCTION public.prevent_hard_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF coalesce(current_setting('app.allow_account_reset', true), '') = 'on' THEN
    RETURN OLD;
  END IF;

  IF TG_TABLE_NAME IN (
    'logs',
    'negative_occurrences',
    'goal_changes',
    'action_adjustments',
    'sync_conflicts',
    'profiles'
  ) THEN
    RAISE EXCEPTION 'direct_delete_forbidden';

  ELSIF TG_TABLE_NAME = 'actions' THEN
    IF EXISTS (SELECT 1 FROM public.logs l WHERE l.action_id = OLD.id) THEN
      RAISE EXCEPTION 'delete_forbidden_has_logs';
    END IF;

  ELSIF TG_TABLE_NAME = 'goals' THEN
    IF EXISTS (
         SELECT 1 FROM public.logs l
          JOIN public.actions a ON a.id = l.action_id
         WHERE a.goal_id = OLD.id
       )
       OR EXISTS (
         SELECT 1 FROM public.action_goal_links agl WHERE agl.goal_id = OLD.id
       )
       OR EXISTS (
         SELECT 1 FROM public.stage_items s
          WHERE s.goal_id = OLD.id AND (s.status = 'done' OR s.completed_on IS NOT NULL)
       )
       OR EXISTS (
         SELECT 1 FROM public.goals c
          WHERE c.parent_goal_id = OLD.id AND c.deleted_at IS NULL
       ) THEN
      RAISE EXCEPTION 'delete_forbidden_has_history';
    END IF;

  ELSIF TG_TABLE_NAME = 'negative_habits' THEN
    IF EXISTS (SELECT 1 FROM public.negative_occurrences o WHERE o.negative_id = OLD.id) THEN
      RAISE EXCEPTION 'delete_forbidden_has_logs';
    END IF;
  END IF;

  RETURN OLD;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'actions','goals','negative_habits',
    'logs','negative_occurrences','goal_changes',
    'action_adjustments','sync_conflicts','profiles'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_no_hard_delete ON public.%I', t, t);
    EXECUTE format(
      'CREATE TRIGGER %I_no_hard_delete BEFORE DELETE ON public.%I
       FOR EACH ROW EXECUTE FUNCTION public.prevent_hard_delete()',
      t, t
    );
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.protect_logs_immutable_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.action_id IS DISTINCT FROM OLD.action_id
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW.source IS DISTINCT FROM OLD.source
     OR NEW.stage_id IS DISTINCT FROM OLD.stage_id
     OR NEW.client_mutation_id IS DISTINCT FROM OLD.client_mutation_id
     OR NEW.log_date IS DISTINCT FROM OLD.log_date
     OR NEW.logged_at IS DISTINCT FROM OLD.logged_at
     OR NEW.scope IS DISTINCT FROM OLD.scope
     OR NEW.supersedes IS DISTINCT FROM OLD.supersedes THEN
    RAISE EXCEPTION 'log_immutable_column_update_forbidden';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS logs_protect_immutable ON public.logs;
CREATE TRIGGER logs_protect_immutable
  BEFORE UPDATE ON public.logs
  FOR EACH ROW EXECUTE FUNCTION public.protect_logs_immutable_columns();

-- ---------- 11. log_correction RPC (ADR-12 idempotency, ADR-15 #5 scoped conflict & grants) ----------
CREATE OR REPLACE FUNCTION public.log_correction(
  p_action_id          uuid,
  p_log_date           date,
  p_quantity           numeric,
  p_scope              text,
  p_supersedes         uuid[],
  p_device_id          text,
  p_note               text DEFAULT NULL,
  p_id                 uuid DEFAULT NULL,
  p_logged_at          timestamptz DEFAULT NULL,
  p_client_mutation_id uuid DEFAULT NULL
)
RETURNS public.logs
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user       uuid := auth.uid();
  v_row        public.logs;
  v_other      public.logs;
  v_id         uuid := coalesce(p_id, gen_random_uuid());
  v_supersedes uuid[] := coalesce(p_supersedes, '{}'::uuid[]);
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'unauthenticated' USING ERRCODE = '42501';
  END IF;
  IF p_scope IS NULL OR p_scope NOT IN ('row', 'day') THEN
    RAISE EXCEPTION 'bad_scope';
  END IF;
  IF p_quantity IS NULL OR p_quantity < 0 THEN
    RAISE EXCEPTION 'bad_quantity';
  END IF;

  -- Idempotency check by client_mutation_id (ADR-12)
  IF p_client_mutation_id IS NOT NULL THEN
    SELECT * INTO v_row
      FROM public.logs
     WHERE user_id = v_user AND client_mutation_id = p_client_mutation_id
     LIMIT 1;
    IF FOUND THEN
      RETURN v_row;
    END IF;
  END IF;

  -- Idempotency check by explicit row id
  IF p_id IS NOT NULL THEN
    SELECT * INTO v_row
      FROM public.logs
     WHERE id = p_id AND user_id = v_user
     LIMIT 1;
    IF FOUND THEN
      RETURN v_row;
    END IF;
  END IF;

  -- Scoped conflict detection (ADR-15 #5: prevents false conflict on distinct timer sessions)
  SELECT * INTO v_other
    FROM public.logs
   WHERE user_id = v_user
     AND action_id = p_action_id
     AND log_date = p_log_date
     AND kind = 'correction'
     AND NOT voided
     AND id <> v_id
     AND NOT (id = ANY(v_supersedes))
     AND (
       (p_scope = 'day' AND scope = 'day')
       OR (p_scope = 'row' AND scope = 'row' AND supersedes && v_supersedes)
     )
   ORDER BY server_updated_at DESC, sync_seq DESC
   LIMIT 1;

  INSERT INTO public.logs (
    id, user_id, action_id, log_date, logged_at, quantity,
    kind, source, scope, supersedes, note, client_mutation_id
  )
  VALUES (
    v_id, v_user, p_action_id, p_log_date, coalesce(p_logged_at, now()), p_quantity,
    'correction', 'manual', p_scope, v_supersedes, p_note, p_client_mutation_id
  )
  RETURNING * INTO v_row;

  IF v_other.id IS NOT NULL THEN
    INSERT INTO public.sync_conflicts (
      user_id, table_name, row_id, device_id, resolution, payload
    )
    VALUES (
      v_user,
      'logs',
      v_row.id,
      p_device_id,
      'latest_server_wins',
      jsonb_build_object(
        'log_date', p_log_date,
        'scope', p_scope,
        'existing_id', v_other.id,
        'existing_quantity', v_other.quantity,
        'existing_server_at', v_other.server_updated_at,
        'new_quantity', v_row.quantity
      )
    );
  END IF;

  RETURN v_row;
END $$;

REVOKE ALL ON FUNCTION public.log_correction(
  uuid, date, numeric, text, uuid[], text, text, uuid, timestamptz, uuid
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_correction(
  uuid, date, numeric, text, uuid[], text, text, uuid, timestamptz, uuid
) TO authenticated;
