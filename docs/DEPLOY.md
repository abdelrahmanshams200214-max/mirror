# دليل النشر والتشغيل — مرآة (Mirror Deploy Runbook)

> **الإصدار المستهدف:** `v1.3.0` (`APP_VERSION = '1.3.0'`, `mirror-shell-v5`, الهجرات `0001..0006`)  
> **وثائق مكمّلة:** [`docs/restore-drill.md`](./restore-drill.md) · [`docs/acceptance.md`](./acceptance.md) · [`docs/deferred.md`](./deferred.md)

## 1. المتغيرات البيئية المطلوبة
انسخ `.env.example` إلى `.env.local` للتشغيل المحلي (أو أضفها في إعدادات Vercel):

- `NEXT_PUBLIC_SUPABASE_URL`: رابط مشروع Supabase العام (مثال شكلي فقط: `https://your-project-ref.supabase.co`).
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: المفتاح العام (Anon / Publishable Key) فقط.

> **قاعدة أمنية إلزامية:** يُحظر تمامًا وضع أي مفتاح خدمة خادمي أو مفاتيح سرية أو روابط مشروع حقيقية أو `project_ref` أو عناوين بريد شخصية في `.env.example` أو في أي ملف متتبَّع في Git (بما فيها `docs/`). يتحقق `npm run security:check` آليًا من ذلك.

## 2. تطبيق هجرات قاعدة البيانات (Supabase)
تقع الهجرات الإضافية بالترتيب داخل `supabase/migrations/` (ممنوع تعديل أي هجرة منشورة `0001..0005`):
1. `0001_schema.sql` — الجداول الـ23، `global_sync_seq`، `sync_seq`، `server_updated_at`، الفهارس، `client_mutation_id` على `logs`، وقيود الدقة والتقاطع.
2. `0002_guards.sql` — المشغلات الحارسة (`set_server_stamp`, `assert_same_owner`, `check_goal_hierarchy`, `lock_measure_type`, `check_link`, `reject_future_log`, `validate_profile_timezone`, `sync_stage_total`, `freeze_week`, `prevent_hard_delete`, وحماية `logs`) ودالة `log_correction`.
3. `0003_rls.sql` — تفعيل RLS وسياسات صاحب الصف وسحب صلاحيات `anon`.
4. `0004_auth_profile_trigger.sql` — إنشاء `profiles` تلقائيًا عند تسجيل مستخدم جديد في `auth.users`.
5. `0005_atomic_sync_and_import_rpcs.sql` — دوال المعاملة الذرّية `import_user_snapshot`, `upload_local_snapshot`, `reset_user_data`.
6. `0006_rls_initplan_and_fk_indexes.sql` — تحسين أداء سياسات RLS الـ23 باستخدام `(select auth.uid())` وإضافة فهارس المفاتيح الأجنبية الأربعة (`periods_main_goal_idx`, `timer_sessions_action_idx`, `timer_sessions_log_idx`, `action_adjustments_action_idx`) بصيغة إضافية قابلة لإعادة التشغيل (`idempotent`).

للتطبيق عبر Supabase CLI (بعد ربط المشروع `Mirror`):
```bash
supabase link --project-ref <project-ref>
supabase db push
```
بعد تطبيق `0006`، تحقّق عبر مستشاري الأداء والأمان (`get_advisors`) من هبوط تحذيرات `auth_rls_initplan` و`unindexed_foreign_keys` إلى `0`.

ولإعادة توليد أنواع TypeScript بعد أي هجرة مستقبلية:
```bash
npx supabase gen types typescript --linked > lib/supabase/types.ts
```

## 3. إعدادات Supabase Auth المطلوبة للإنتاج
> **قرار معتمد (`2027-01-01`):** يُستخدم مشروع Supabase الحالي الوحيد (**`Mirror`**) للإطلاق الإنتاجي على Vercel (بينما تعمل اختبارات التحقق المعزولة محليًا عبر `PGlite` وفي CI عبر حاوية `postgres:16` مؤقتة).

1. أضف روابط العودة المسموح بها في **Supabase Auth → URL Configuration → Redirect URLs**:
   - `https://<your-production-domain>/auth/callback`
   - `http://127.0.0.1:3000/auth/callback` (للاختبار المحلي فقط)
2. اضبط `Site URL` إلى `https://<your-production-domain>`.
3. فعّل تأكيد البريد المزدوج (**Double Confirm Email Changes**) لدعم تغيير البريد الإلكتروني من الإعدادات بتأكيد من البريد القديم والجديد (`§9.7`).

## 4. النشر على Vercel (الفرع `main`)
1. اربط مستودع GitHub (`mirror`) بمشروع **Vercel** مع تعيين الفرع الإنتاجي إلى `main`.
2. أضف `NEXT_PUBLIC_SUPABASE_URL` و`NEXT_PUBLIC_SUPABASE_ANON_KEY` في بيئة **Production** (يشيران إلى مشروع `Mirror`).
3. تأكد من نجاح CI بالكامل (`app` + `db-migrations` على `postgres:16` شاملة `0001..0006`) قبل الدمج أو الإطلاق.
4. تحقق من ترويسات الأمان على نسخة الإنتاج (`CSP` بلا `unsafe-eval`, `font-src 'self'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`).
5. نفّذ جولة القبول الحية في متصفح سطح مكتب عادي (نافذة عادية + متخفية) وفق [`docs/acceptance.md`](./acceptance.md):
   - إتمام دخول **Magic Link** (`/ar/auth` ← البريد ← `/auth/callback` ← تثبيت كوكيز `@supabase/ssr`).
   - الرفع الذرّي (`upload_local_snapshot`) للبيانات المحلية من الواجهة.
   - مزامنة نافذتين حيّتين بنفس الحساب والتحقق من `sync_conflicts`.
   - تنفيذ تمرين استعادة حيّ وفق [`docs/restore-drill.md`](./restore-drill.md) وتسجيل `restore_ok = true` في `export_snapshots`.

## 5. استراتيجية العمل أوفلاين وغلاف PWA (`ADR-11` — `mirror-shell-v5`)
- ملف `public/sw.js` يستخدم مساحة الكاش **`mirror-shell-v5`** ويُخزّن مسبقًا في `CORE_SHELL_URLS` المسارات التالية:
  - `/manifest.webmanifest`, `/icon.svg`, `/theme-init.js`
  - `/ar`, `/en`, `/ar/today`, `/en/today`, `/ar/goals`, `/en/goals`, `/ar/periods`, `/en/periods`, `/ar/habits`, `/en/habits`, `/ar/progress`, `/en/progress`, `/ar/progress/obstacles`, `/en/progress/obstacles`, `/ar/import`, `/en/import`, `/ar/onboarding`, `/en/onboarding`.
- **قواعد الكاش الأمنية الإلزامية (`NetworkOnly`):**
  - استثناء صريح وحازم لمسارات `/auth/*` و`/(ar|en)/auth` و`/api/*` وجميع طلبات `*.supabase.co` أو الطلبات خارج النطاق (`cross-origin`) حتى لا تُكسر المصادقة أو استجابات المزامنة.
- التحقق الآلي: `tests/e2e/06-pwa-offline-and-responsive-audit.spec.ts` و`tests/e2e/09-v1.3-timer-stalled-templates-csv.spec.ts`.

## 6. تمرين الاستعادة الشهري والتحقق الدوري
راجع [`docs/restore-drill.md`](./restore-drill.md) لتنفيذ `runLocalRestoreDrill` شهريًا ومطابقة `docs/checks.sql` بعد أي عملية استعادة أو ترحيل سحابي.
