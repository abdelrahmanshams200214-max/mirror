# قواعد SQL وSupabase (ADR-01, ADR-04, ADR-05, ADR-06, ADR-12, ADR-15)

1. **ترحيلات إضافية فقط:** ممنوع تعديل هجرة منشورة؛ التغييرات دائمًا في ملفات مرقّمة جديدة `supabase/migrations/NNNN_*.sql`.
2. **عزل الصفوف والعلاقات:** RLS مفعّل على الجداول الـ23 كلها مع سياسة صاحب الصف + `REVOKE ALL FROM anon` + مشغّل `assert_same_owner` على كل علاقة أجنبية بما فيها `periods.main_goal_id`, `goals.period_id`, `goals.parent_goal_id`, `timer_sessions.log_id`.
3. **طابع الخادم ومؤشّر المزامنة (`ADR-04`):** `server_updated_at` و`sync_seq` (`public.global_sync_seq`) مع فهرس `(user_id, sync_seq)` ومشغّل `set_server_stamp()` على الـ23 جدولًا كافةً.
4. **صلابة الدوال (`ADR-12`, `ADR-15`):**
   - `SET search_path = public` على كل دالة، و`REVOKE ALL FROM PUBLIC, anon` مع منح `authenticated` فقط للدوال المصرّح بها.
   - `0005` RPCs بصلاحية `SECURITY INVOKER` + فحص `auth.uid() IS NOT NULL` + `pg_advisory_xact_lock` + سقف `10MB` و`50,000` صف + تجاهل `user_id`/`sync_seq`/`server_updated_at` من الحمولة.
   - إعادة ضبط متغيّري الجلسة `app.allow_account_reset` و`app.snapshot_restore` إلى `'off'` فور انتهاء خطوتهما.
5. **عدم التكرار وحماية التاريخ:**
   - `client_mutation_id` فريد جزئيًا على `logs` ومعامل `p_client_mutation_id` في `log_correction`.
   - `freeze_week` على `BEFORE UPDATE OR DELETE` للجداول الثلاثة (`week_targets`, `week_snapshots`, `goal_week_snapshots`).
   - منع `DELETE` المباشر على `logs`, `negative_occurrences`, `goal_changes`, `action_adjustments`, `sync_conflicts`, و`profiles` إلا تحت `app.allow_account_reset = 'on'`.
