-- ============================================================
-- Mirror (مرآة) — Migration 0006: RLS initplan Optimization & FK Covering Indexes
-- Binding refs: ADR-04, ADR-15, §11.2, §11.3, v1.3 P2-2
-- Safe Additive & Idempotent.
-- Notes:
--   1. Rewrites all 23 RLS policies to wrap auth.uid() in a scalar subselect
--      `(select auth.uid())` so Postgres evaluates it once per statement (initplan)
--      instead of per row.
--   2. Adds 4 missing covering B-tree indexes for foreign-key columns.
-- Rollback Notes:
--   DROP INDEX IF EXISTS public.periods_main_goal_idx;
--   DROP INDEX IF EXISTS public.timer_sessions_action_idx;
--   DROP INDEX IF EXISTS public.timer_sessions_log_idx;
--   DROP INDEX IF EXISTS public.action_adjustments_action_idx;
--   (Policies remain functionally identical with or without initplan wrapping.)
-- ============================================================

-- 1. Re-create profiles_self with initplan-cached auth.uid()
DROP POLICY IF EXISTS profiles_self ON public.profiles;
CREATE POLICY profiles_self ON public.profiles
  FOR ALL TO authenticated
  USING (id = (select auth.uid()))
  WITH CHECK (id = (select auth.uid()));

-- 2. Re-create all 22 *_owner RLS policies with initplan-cached auth.uid()
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'periods','goals','stage_items','actions','action_goal_links',
    'action_targets','logs','week_targets','week_snapshots',
    'goal_week_snapshots','goal_completions','day_marks',
    'action_exceptions','goal_links','negative_habits','negative_occurrences',
    'templates','timer_sessions','goal_changes','action_adjustments',
    'export_snapshots','sync_conflicts'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_owner ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY %I_owner ON public.%I
       FOR ALL TO authenticated
       USING (user_id = (select auth.uid()))
       WITH CHECK (user_id = (select auth.uid()))',
      t, t
    );
  END LOOP;
END $$;

-- 3. Add the 4 missing covering FK indexes
CREATE INDEX IF NOT EXISTS periods_main_goal_idx
  ON public.periods (main_goal_id);

CREATE INDEX IF NOT EXISTS timer_sessions_action_idx
  ON public.timer_sessions (action_id);

CREATE INDEX IF NOT EXISTS timer_sessions_log_idx
  ON public.timer_sessions (log_id);

CREATE INDEX IF NOT EXISTS action_adjustments_action_idx
  ON public.action_adjustments (action_id);
