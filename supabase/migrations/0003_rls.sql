-- ============================================================
-- Mirror (مرآة) — Migration 0003: Row Level Security (All 23 Tables)
-- Binding refs: §11.2, §11.3, ADR-04, ADR-15
-- Safe Additive & Idempotent.
-- Rollback Notes:
--   Drop policies and disable RLS only on ephemeral test instances; never on live data.
-- ============================================================

ALTER TABLE public.profiles             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.periods              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goals                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stage_items          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.actions              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.action_goal_links    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.action_targets       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.logs                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.week_targets         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.week_snapshots       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goal_week_snapshots  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goal_completions     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.day_marks            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.action_exceptions    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goal_links           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.negative_habits      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.negative_occurrences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.templates            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timer_sessions       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goal_changes         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.action_adjustments   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.export_snapshots     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_conflicts       ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiles_self ON public.profiles;
CREATE POLICY profiles_self ON public.profiles
  FOR ALL TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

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
       USING (user_id = auth.uid())
       WITH CHECK (user_id = auth.uid())',
      t, t
    );
  END LOOP;
END $$;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, PUBLIC;
REVOKE ALL ON SEQUENCE public.global_sync_seq FROM anon, PUBLIC;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.global_sync_seq TO authenticated;
