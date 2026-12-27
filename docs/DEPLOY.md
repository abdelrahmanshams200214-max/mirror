# دليل النشر والتشغيل — مرآة (Mirror Deploy Runbook)

## 1. المتغيرات البيئية المطلوبة
انسخ `.env.example` إلى `.env.local` للتشغيل المحلي (أو أضفها في إعدادات Vercel):

- `NEXT_PUBLIC_SUPABASE_URL`: رابط مشروع Supabase العام.
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: المفتاح العام (Anon Key) فقط.

> **قاعدة أمنية إلزامية:** يُحظر تمامًا وضع `SUPABASE_SERVICE_ROLE_KEY` في `.env.example` أو في أي ملف يصل للمتصفح.

## 2. تطبيق هجرات قاعدة البيانات (Supabase)
تقع الهجرات الإضافية بالترتيب داخل `supabase/migrations/`:
1. `0001_schema.sql` — الجداول الـ23، `global_sync_seq`، `sync_seq`، `server_updated_at`، الفهارس، وقيود الدقة والتقاطع.
2. `0002_guards.sql` — المشغلات الحارسة (`set_server_stamp`, `assert_same_owner`, `check_goal_hierarchy`, `lock_measure_type`, `check_link`, `reject_future_log`, `validate_profile_timezone`, `sync_stage_total`, `freeze_week`, `prevent_hard_delete`, وحماية `logs`) ودالة `log_correction`.
3. `0003_rls.sql` — تفعيل RLS وسياسات صاحب الصف وسحب صلاحيات `anon`.
4. `0004_auth_profile_trigger.sql` — إنشاء `profiles` تلقائيًا عند تسجيل مستخدم جديد في `auth.users`.
5. `0005_atomic_sync_and_import_rpcs.sql` — دوال المعاملة الذرّية `import_user_snapshot`, `upload_local_snapshot`, `reset_user_data`.

للتطبيق عبر Supabase CLI (بعد ربط المشروع التجريبي ثم الإنتاجي):
```bash
supabase link --project-ref <project-ref>
supabase db push
```
ولإعادة توليد أنواع TypeScript بعد أي هجرة مستقبلية:
```bash
npx supabase gen types typescript --linked > lib/supabase/types.ts
```

## 3. النشر على Vercel
1. اربط مستودع GitHub (`mirror`) بمشروع Vercel مع تعيين الفرع الإنتاجي إلى `main`.
2. أضف `NEXT_PUBLIC_SUPABASE_URL` و`NEXT_PUBLIC_SUPABASE_ANON_KEY` في بيئتي Preview وProduction (باستخدام مشروع Supabase تجريبي منفصل لبيئة Preview).
3. تأكد من مرور CI بالكامل (`app` و`db-migrations` بحاوية `postgres:16`) قبل الدمج إلى `main`.
4. تحقق من ترويسات الأمان (`CSP` بلا `unsafe-eval`, `font-src 'self'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`) على نسخة الإنتاج عبر `npm run build && npm run start`.

## 4. استراتيجية العمل أوفلاين وغلاف PWA (ADR-11)
- في **Phase 1**: يكتمل مخطط `Dexie` (`IndexedDB`) والطابور الصادر `outbox` ومستند `manifest.webmanifest` والخطوط المحلية المدمجة (`@fontsource-variable`).
- في **v1.0 (البرومبت #2)**: يُفعَّل **Service Worker App Shell** (عبر `Serwist` أو SW خفيف مضبوط) لتخزين غلاف التطبيق (HTML/JS/CSS والخطوط المحلية) لضمان فتح التطبيق وإعادة تحميله بلا إنترنت.
- **قواعد الكاش الإلزامية في Service Worker:**
  - **استثناء صريح وحازم** لمسارات `/auth/*` وجميع طلبات `https://*.supabase.co/*` من التخزين المؤقت (`NetworkOnly`) حتى لا تُكسر المصادقة أو استجابات المزامنة.
  - اختبار إلزامي في بوابة قبول v1.0: فتح التطبيق وإعادة تحميله في وضع `Offline` والتحقق من عمل الواجهة و`Dexie` بصفر أخطاء شبكة حاسمة.
