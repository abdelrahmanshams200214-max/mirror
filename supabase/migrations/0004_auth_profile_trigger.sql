-- ============================================================
-- Mirror (مرآة) — Migration 0004: Auth Profile Creation Trigger
-- Binding refs: §11.3, ADR-15 #5
-- Safe Additive & Idempotent.
-- Rollback Notes:
--   DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
--   DROP FUNCTION IF EXISTS public.handle_new_user();
-- ============================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, locale, timezone, week_start)
  VALUES (NEW.id, 'ar', 'Africa/Cairo', 6)
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
