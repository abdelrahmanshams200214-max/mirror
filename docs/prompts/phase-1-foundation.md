# EXECUTABLE PRODUCTION BUILD PROMPT — تطبيق «مرآة – Mirror» (Phase 1 / Foundation — LOCKED v2.0)

> **المسار:** `i:\Mirror`  
> **الحالة:** `PHASE 1 LOCKED ✅` — تم إغلاق المرحلة 0 (المواءمة الثلاثية بين شات 1 المخطّط، شات 2 المنفّذ، وشات 3 المدقّق) ودمج جميع القرارات `ADR-01` حتى `ADR-17`.  
> **النطاق الحصري لهذه الجلسة:** تنفيذ **Commit 0** ثم **Phase 1 فقط (Tasks 1.1 → 1.4)**، تشغيل بوابة التحقق الصارمة ذات الـ 6 محاور المطلوبة من شات 3، تحديث سطر «شات 2» في القسم 7 من `HANDOFF_SPEC.md`، ثم **التوقف الكامل محليًا (`HARD STOP`)** قبل أي `git push` أو `gh repo create` أو تطبيق هجرات على Supabase حي.

## المراجع الملزمة داخل `i:\Mirror` (مرتّبة بالأسبقية — ADR-17)
1. `docs/decisions.md` (`ADR-01` → `ADR-17` — له الأسبقية الحاسمة في البنود المحسومة فيه صراحةً كتصحيح للتعارضات والثغرات).
2. `docs/spec-ar-v1.15.md` (المواصفة السلوكية والحسابية العليا، ومصدر التحقق الآلي لـ `doc.test.ts`).
3. `HANDOFF_SPEC.md` (وثيقة الربط الموحّدة بين الشاتات الثلاثة).
4. `docs/coordination/phase-1-alignment.md` (محضر التنسيق المغلق للمرحلة 0).
5. `docs/plans/2026-12-27-mirror-master-plan.md` (خطة الإصدارات المتدرجة `v1.0 → v1.3`).
6. `docs/legacy-mvp/habits-11h.html` (مرجع السلوك والقاموس فقط — **ممنوع تعديله أو حذفه، ويُستبعد عبر `.gitignore` من الرفع العام**).

---

## المحاور الإثنا عشر الإلزامية (العقد النهائي المقفل — Zero Vagueness)

### المحور 1: نطاق المنتج، الأدوار، وتدفقات المستخدم
- **المبدأ الحاكم (`§1.2`):** «مرآة لا مستشار» — قياس وعرض صادقان بلا حكم أو لوم أو نصيحة أو مكافآت أو لون أحمر تحذيري.
- **الأدوار (`RBAC Matrix`):**
  1. `anonymous_local`: تخزين محلي 100% في `IndexedDB/Dexie` بمعرّف ثابت `LOCAL_USER_ID = '00000000-0000-0000-0000-000000000000'` (`ADR-16`). محظور كليًا من Supabase (`REVOKE ALL FROM anon`).
  2. `authenticated_owner`: مستخدم مسجّل عبر Magic Link (`user_id = auth.uid()` و`profiles.id = auth.uid()`). صفر وصول لبيانات أو علاقات غيره.
  3. `service_role`: للخادم/CI فقط — محظور كليًا في كود المتصفح.
- **المستبعدات المحظورة بالمبدأ (`§9`):** صفر إشعارات (Push/Email/SMS)، صفر ذكاء اصطناعي، صفر مدير مهام/صندوق مهام/شاشة مراحل مستقلة، صفر مشاركة اجتماعية، صفر مكتبة قوالب عامة، صفر تكامل تقويم، صفر PDF، صفر SDK تحليلات سلوكية.
- **المسار المرحلي (المنهجية أ — ADR-09):**
  - **Phase 1 (هذا البرومبت):** التأسيس + ESLint الحارس + CI (`postgres:16`) + هجرات `0001..0005` + `lib/calc` + `doc.test.ts` + `Dexie/Outbox/Repositories`.
  - **v1.0 (#2):** اليوم (التسجيل أولًا)، الأهداف، الفترة، العادات، الإعدادات، أول استخدام، JSON، وService Worker App Shell (`ADR-11`).
  - **v1.1 (#3):** المصادقة، الرفع الذرّي، المزامنة بـ`sync_seq`، `log_correction`، مستورد `v10/v11`.
  - **v1.2 (#4):** التقدّم، اللقطات المجمّدة، خريطة الأيام، العوائق، العادات السلبية.
  - **v1.3 (#5):** المؤقّت، سؤال التعثّر، القوالب الشخصية، CSV، صقل الإطلاق.

### المحور 2: العمارة النظيفة وهيكل المشروع (`Clean Modular Architecture`)
- **الحزمة المعتمدة (`ADR-03`, `ADR-13`):** نطاقات متوافقة في `package.json`: `next@^16` (16.5.x مع `proxy.ts` وليس `middleware.ts`), `react@^19`, `react-dom@^19`, `typescript` (`strict: true`, `noUncheckedIndexedAccess: true`), `tailwindcss@^4`, `@tailwindcss/postcss`, `next-intl@^4`, `dexie@^4`, `zod`, `@supabase/supabase-js@^2`, `@supabase/ssr`, `@fontsource-variable/noto-sans-arabic`, `@fontsource-variable/inter`, `vitest`, `@testing-library/react`, `fake-indexeddb`, `@playwright/test`, `@electric-sql/pglite` (في `devDependencies` لتنفيذ SQL محليًا). تثبيت نظيف عبر `npm ci` بلا `--legacy-peer-deps` وتثبيت الإصدارات الدقيقة في `package-lock.json`.
- **شجرة المشروع (بلا صفحات ميتة قبل مراحلها — ADR-13):**
  - `AGENTS.md` و`.agents/rules/{invariants,calculation,sql,ui}.md`
  - `proxy.ts` (`createMiddleware(routing)` من `next-intl`، مع رفض أي لغة غير `ar`/`en` بـ`404` عبر `notFound()` في `app/[locale]/layout.tsx`)
  - `next.config.ts` (`createNextIntlPlugin('./lib/i18n/request.ts')` + ترويسات الأمان وCSP بلا `unsafe-eval`)
  - `app/globals.css`, `app/manifest.ts`, `app/global-error.tsx`, `app/[locale]/{layout,page,error}.tsx`
  - `components/README.md`, `lib/import/README.md` (بانتظار v1.0 وv1.1 — لا تُنشأ صفحات `(app)/*` الميتة في Phase 1)
  - `lib/calc/{date,units,day-total,expected-days,snap,stages,negatives,ratio,points,streak,consistency,rate,stalled,obstacles,index}.ts`
  - `lib/db/{schema,outbox,sync}.ts`
  - `lib/data/{constants,types,validators,mappers,dev-seed}.ts` و`lib/data/repositories/*.ts`
  - `lib/supabase/{types,client,server}.ts`
  - `lib/i18n/{ar.json,en.json,format.ts,request.ts,routing.ts}`
  - `eslint-rules/mirror-guards.mjs` و`eslint.config.mjs` و`scripts/security-check.mjs`
  - `supabase/migrations/0001..0005`
  - `tests/{unit,rules,integration}/`
- **قواعد ESLint الحارسة الـ4 (`eslint-rules/mirror-guards.mjs` — مُثبتة باختبار سلبي/إيجابي في `tests/unit/eslint-guards.test.ts` — ADR-17):**
  1. `mirror/calc-purity` (على `lib/calc/**`): حظر `react`, `react-dom`, `next`, `next/*`, `@supabase/*`, `dexie`, `window`, `document`, `localStorage`, `fetch`, `Date.now()`, `performance.now()`, و`new Date()` بلا وسيط (`arguments.length === 0`).
  2. `mirror/no-domain-math-in-ui` (على `app/**`, `components/**`): حظر العمليات الحسابية (`/`, `*`, `%`, `**`, `Math.*`) على بيانات المجال أو داخل `{...}` في JSX، مع استثناء منضبط فقط لـ `style={{...}}` وخصائص SVG الصرفة ومعرّفات الفهارس/التمرير (`i`, `idx`, `index`, `length`, `scrollWidth`, `clientWidth`).
  3. `mirror/no-hardcoded-jsx-text` (على `app/**/*.tsx`, `components/**/*.tsx` **باستثناء `app/global-error.tsx` صراحةً**): حظر النصوص العربية/اللاتينية الحرفية في `JSXText` وخصائص العرض/الوصول (`placeholder`, `title`, `alt`, `label`, `aria-label`, `aria-description`) دون إنذارات كاذبة على `className`/`dir`/`role`/`data-*`/`viewBox`.
  4. `mirror/security-guards`: حظر `dangerouslySetInnerHTML`, `eval`, `new Function`, `SUPABASE_SERVICE_ROLE_KEY` في العميل، وحظر `.toISOString().slice(0, 10)` و`.toISOString().split('T')[0]` في `app/`, `components/`, `lib/`.
  - **ممنوع `eslint-disable` غير مبرر في الكود.**

### المحور 3: هندسة البيانات والترحيلات (`supabase/migrations/0001..0005` — ADR-01/04/05/06/12/15)
- **`0001_schema.sql`:**
  - `CREATE EXTENSION IF NOT EXISTS pgcrypto;`, `CREATE EXTENSION IF NOT EXISTS btree_gist;`, `CREATE SEQUENCE public.global_sync_seq AS BIGINT START WITH 1 INCREMENT BY 1;`.
  - الـ **23 جدولًا** كاملة (`profiles`, `periods`, `goals`, `stage_items`, `actions`, `action_goal_links`, `action_targets`, `logs`, `week_targets`, `week_snapshots`, `goal_week_snapshots`, `goal_completions`, `day_marks`, `action_exceptions`, `goal_links`, `negative_habits`, `negative_occurrences`, `templates`, `timer_sessions`, `goal_changes`, `action_adjustments`, `export_snapshots`, `sync_conflicts`).
  - على **كل الجداول الـ23**: `server_updated_at timestamptz NOT NULL DEFAULT now()`, `sync_seq bigint NOT NULL DEFAULT nextval('public.global_sync_seq')`, وفهرس `(user_id, sync_seq)` (و`(id, sync_seq)` لـ`profiles`).
  - `unit` في `goals` و`actions`: `CHECK (char_length(unit) BETWEEN 1 AND 24)`.
  - الكميات بدقة `numeric(14,4)` و`actions.input_step` بدقة `numeric(8,4)`، وتخزين `duration` بالثواني.
  - `periods_no_overlap` (GIST)؛ و`periods_main_goal_fk` بقيد `DEFERRABLE INITIALLY DEFERRED`.
  - `logs`: عمود `client_mutation_id uuid` + `CREATE UNIQUE INDEX logs_user_mutation_uidx ON public.logs (user_id, client_mutation_id) WHERE client_mutation_id IS NOT NULL;` + `logs_one_per_stage` (`WHERE stage_id IS NOT NULL AND deleted_at IS NULL AND voided = false`).
  - `day_marks`: `reason IN ('travel','illness','busy','other','none')`, `note <= 200` (اختياري مع كل الأسباب)، وقيد `CHECK ((kind = 'rest' AND reason IS NULL) OR (kind = 'justified' AND reason IS NOT NULL))`.
  - `action_targets.points_weight CHECK (points_weight BETWEEN 0 AND 100)`.
- **`0002_guards.sql` (مع `SET search_path = public` على كل دالة):**
  1. `set_updated_at()` على الجداول الـ18 القابلة للتحديث، و`set_server_stamp()` (`NEW.server_updated_at := now(); NEW.sync_seq := nextval('public.global_sync_seq');`) `BEFORE INSERT OR UPDATE` على **كل الجداول الـ23**.
  2. `validate_profile_timezone()` (`BEFORE INSERT OR UPDATE OF timezone` على `profiles`): يتحقق من `EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = NEW.timezone)`.
  3. `assert_same_owner()` على كافة الجداول ذات العلاقات بما فيها `periods` (`main_goal_id`), `goals` (`period_id`, `parent_goal_id`), `stage_items`, `actions`, `action_goal_links`, `action_targets`, `logs` (action + stage + supersedes), `week_targets`, `goal_week_snapshots`, `goal_completions`, `action_exceptions`, `goal_links`, `negative_occurrences`, `timer_sessions` (action + `log_id` لنفس المستخدم والفعل), `goal_changes`, `action_adjustments` (`ERRCODE = '42501'`).
  4. `check_goal_hierarchy()` **بالاتجاهين**: يمنع `parent_goal_id = id`، ويمنع أن يكون الأب ابنًا (`par.parent_goal_id IS NOT NULL`)، ويمنع جعل أب يملك أبناءً نشطين ابنًا لهدف آخر (`EXISTS (SELECT 1 FROM public.goals c WHERE c.parent_goal_id = NEW.id AND c.deleted_at IS NULL)`).
  5. `lock_measure_type()`: على `goals` يمنع التعديل بعد أي سجل (عبر `actions.goal_id` أو `action_goal_links`) أو مع أبناء نشطين؛ وعلى `actions` يمنع التعديل بعد أي صف في `logs` **أو** `action_goal_links` **أو** `OLD.goal_id IS NOT NULL`.
  6. `check_link()`: عند `UPDATE` تبقى فيه `(user_id, action_id, goal_id, from_date)` ثابتة مع `to_date >= from_date` يُسمح به دائمًا لفك الربط (مع رفض إعادة فتح فترة مغلقة `OLD.to_date IS NOT NULL AND NEW.to_date IS NULL` لهدف `archived`/`abandoned`). وعند `INSERT` أو تعديل `goal_id`/`action_id`/`from_date`: يُفرض تطابق `measure_type` و`unit` دائمًا، ولا يُتجاوز فحصا `g.status` و`first_log` إلا عند `current_setting('app.snapshot_restore', true) = 'on'` (داخل `0005` فقط).
  7. `reject_future_log()` على `logs` و`negative_occurrences` وفق `profiles.timezone`.
  8. `sync_stage_total()` (`ADR-01` / `§10.9`): يعدّ `status IN ('active','done') OR (status = 'cancelled' AND completed_on IS NOT NULL)`.
  9. `freeze_week()` **`BEFORE UPDATE OR DELETE`** على الجداول الثلاثة **`week_targets` و`week_snapshots` و`goal_week_snapshots`**: يسمح بـ`DELETE` فقط عند `current_setting('app.allow_account_reset', true) = 'on'`؛ وعند `UPDATE` لأسبوع مغلق يُعيد `OLD` بصمت إذا تطابقت جميع الأعمدة المجمّدة (`IS NOT DISTINCT FROM`)، وإلا يرفع `week_already_frozen`.
  10. `prevent_hard_delete()` + حماية الدفتر والتدقيق و`profiles`:
      - منع `DELETE` على `actions` (إذا وُجد `logs`)، `goals` (إذا وُجد `logs` عبر `actions.goal_id` أو `action_goal_links` أو `stage_items` مكتملة أو `child_goals`)، `negative_habits` (إذا وُجد `negative_occurrences`)، و**منع `DELETE` المباشر على `logs`, `negative_occurrences`, `goal_changes`, `action_adjustments`, `sync_conflicts`, و`profiles`** — إلا تحت `current_setting('app.allow_account_reset', true) = 'on'`.
      - `BEFORE UPDATE` على `logs`: منع تعديل الأعمدة الثابتة (`id`, `user_id`, `action_id`, `kind`, `source`, `stage_id`, `client_mutation_id`)، والسماح فقط بـ`voided`/`voided_at`, `deleted_at`, `edited_at`/`quantity` (تعديل جلسة مؤقّت `§8.2`), `note`.
  11. `public.log_correction(..., p_client_mutation_id uuid DEFAULT NULL)` RPC:
      - `REVOKE ALL ON FUNCTION public.log_correction(...) FROM PUBLIC, anon; GRANT EXECUTE TO authenticated;`.
      - إن وُجد صف سابق بنفس `(auth.uid(), p_client_mutation_id)` يُعيده فورًا دون تكرار أو تعارض زائف.
      - فحص التعارض يستثني `v_other.id = ANY(coalesce(p_supersedes, '{}'))` ويطابق النطاق (`scope = 'day'` مع `'day'`، أو `'row'` مع تداخل `supersedes && p_supersedes`).
- **`0003_rls.sql`:** تفعيل RLS + سياسة صاحب الصف على كل الـ23 جدولًا + `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;` + `REVOKE ALL ON SEQUENCE public.global_sync_seq FROM anon, PUBLIC;` + منح `authenticated` الجداول و`USAGE, SELECT` على `global_sync_seq`.
- **`0004_auth_profile_trigger.sql`:** `handle_new_user()` بـ`SECURITY DEFINER SET search_path = public` مع `ON CONFLICT (id) DO NOTHING` و`REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;`.
- **`0005_atomic_sync_and_import_rpcs.sql` (`ADR-12`, `ADR-15`):**
  - الدوال: `import_user_snapshot(p_payload jsonb, p_mode text DEFAULT 'replace')`, `upload_local_snapshot(p_payload jsonb)`, `reset_user_data(p_confirm text, p_export_snapshot_id uuid)` — كلها بصلاحية `SECURITY INVOKER SET search_path = public`، مع `REVOKE ALL FROM PUBLIC, anon; GRANT EXECUTE TO authenticated;`.
  - أول سطرين في كل دالة: تحقق `IF auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthenticated' USING ERRCODE = '42501'; END IF;` + `PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));`.
  - سقف خادمي صلب قبل أي كتابة في `import_user_snapshot` و`upload_local_snapshot`: `octet_length(p_payload::text) <= 10485760` + مجموع صفوف كل المصفوفات `<= 50000`.
  - تجاهل `user_id`, `sync_seq`, `server_updated_at` من `p_payload` وفرض `auth.uid()` في كل `INSERT`.
  - في `replace` و`reset_user_data`: ضبط `set_config('app.allow_account_reset', 'on', true)` ← الحذف بترتيب عكسي صارم يحترم `ON DELETE RESTRICT` لـ`WHERE user_id = auth.uid()` فقط ← إعادة ضبط `set_config('app.allow_account_reset', 'off', true)` فورًا (مع اشتراط وجود `p_export_snapshot_id` مملوك لـ`auth.uid()` في `reset_user_data`).
  - ترتيب الإدراج في `0005`: `periods` (بـ`main_goal_id = NULL`) ← `goals` (الآباء قبل الأبناء) ← تحديث `periods.main_goal_id` ← `stage_items` ← `actions` ← `action_targets` ← `action_goal_links` (مع `set_config('app.snapshot_restore','on',true)` ثم `'off'` فورًا بعده) ← `logs` (مرتّبة: `entry` قبل `correction` ثم `seq, logged_at`) ← `week_targets` ← `week_snapshots` ← `goal_week_snapshots` ← `goal_completions` ← `day_marks` ← `action_exceptions` ← `goal_links` ← `negative_habits` ← `negative_occurrences` ← `templates` ← `timer_sessions` ← `goal_changes` ← `action_adjustments` ← `export_snapshots`.

### المحور 4: العمل أوفلاين، المزامنة، ودورة حياة الموبايل (`ADR-16`)
- `lib/db/schema.ts`: مخطط `Dexie ^4` (v1) للـ23 جدولًا + `outbox` بمفتاح أساسي تصاعدي **`++seq`** مع فهرس فريد **`&client_mutation_id`** وفهارس `status` و`[table+row_id]` وقيم `op: 'upsert' | 'soft_delete' | 'rpc_log_correction'` + مخزن `meta` (مؤشرات `sync_seq`، `device_id`، `last_synced_at`).
- `lib/data/constants.ts`: ثابت `LOCAL_USER_ID = '00000000-0000-0000-0000-000000000000'`.
- `lib/db/outbox.ts` و`lib/data/repositories/*.ts`: كل كتابة تولّد `crypto.randomUUID()` وتكتب محليًا + في `outbox` داخل `db.transaction('rw', ...)` واحدة (مع خيار تخطي `outbox` قبل ربط الحساب أو تفريغه عند الرفع الذرّي في v1.1 وفق `§11.4`).
- قصر `softDelete` على الجداول الـ12 ذات `deleted_at` فقط، وتوفير `voidLog` على `logs` و`closeLink` على `action_goal_links` و`discard` على `timer_sessions`؛ و`actionsRepository.create()` ينشئ الصف الأولي في `action_targets` ذرّيًا.
- `lib/db/sync.ts`: عقود `SyncEngine` (`sync_seq` paginated pull `LIMIT 500`, `Single-Flight` auth refresh, `log_correction` RPC path) جاهزة للربط في v1.1.

### المحور 5: تفاصيل الموبايل والويب PWA الخفية
- `viewport-fit=cover`, `theme-color: #0a0d11`, `safe-area-inset-*`, `app/manifest.ts` (`/manifest.webmanifest` يعيد `200 OK`).
- `lib/calc/date.ts`: اليوم المحلي حصرًا عبر `Intl.DateTimeFormat('en-CA', { timeZone })` لمنطقة `IANA` الصريحة — صفر `toISOString().slice(0, 10)`، مع اختبارات منتصف الليل وتغيّر التوقيت الصيفي (DST).
- `lib/data/validators.ts`: مخططات `Zod` مع تطبيع الأرقام العربية/الفارسية (`٠-٩`, `۰-۹`, `٫` → `0-9`, `.`)، وحد `unit <= 24`، و`weight 0..100`، و`neg_weight 0.5..10`.
- عزل الأرقام (`dir="ltr"`, `tabular-nums`, `unicode-bidi: isolate`).

### المحور 6: الأمان العميق والخصوصية (`OWASP MASVS`)
- RLS + `assert_same_owner` + `anon` revoked + `REVOKE PUBLIC` على الدوال + صفر `SERVICE_ROLE_KEY` في العميل.
- `@supabase/ssr` في `lib/supabase/{client,server}.ts`.
- ترويسات الأمان في `next.config.ts`: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, و`Content-Security-Policy` صريحة **بلا `unsafe-eval`** مع `font-src 'self'` و`connect-src 'self' https://*.supabase.co` مختبرة فعليًا على `npm run build && npm run start`.
- `scripts/security-check.mjs` (`npm run security:check`): يمسح كامل الملفات المتتبّعة بـ Git **بما فيها `docs/`** (مع استثناء سطور قواعد التوثيق الصريحة غير الحساسة دون إضعاف الفحص الحقيقي) للتحقق من خلوها من `SUPABASE_SERVICE_ROLE_KEY`, رموز JWT (`eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+`), مفاتيح `sbp_`, `sk_live`, الإيميلات الشخصية، روابط Supabase حقيقية، `dangerouslySetInnerHTML`/`eval`, `.toISOString().slice(0,10)`, الكلمات المحظورة في `ar.json`/`en.json`، وتطابق مفاتيح اللغتين 100%.

### المحور 7: معايير الـ UX/UI وإتاحة الوصول (`WCAG 2.2 AA · RTL/LTR`)
- `app/globals.css`: Tailwind v4 (`@import "tailwindcss"; @theme`) بالثيم الداكن الهادئ (`--bg:#0a0d11`, `--card:#12171f`, `--card2:#0f141a`, `--line:#1e2631`, `--txt:#e9eff7`, `--mut:#94a1b1`, `--dim:#7b8798` تباين `4.93:1`, `--acc:#4cc98d`, `--acc-fg:#0a0d11` تباين `9.31:1`, `--amber:#d8a94e`, `--amber-fg:#0a0d11` — صفر أحمر تحذيري).
- الخطوط المحلية المدمجة (`@fontsource-variable/noto-sans-arabic` للعربية بارتفاع سطر `1.7` + `@fontsource-variable/inter` للإنجليزية) مع خصائص منطقية فقط (`ms-*`, `me-*`, `ps-*`, `pe-*`, `text-start`).
- أهداف لمس `≥ 48×48px`، دعم `prefers-reduced-motion`، وعرض الصفحة التأسيسية `/ar` و`/en` بأزرار تباينها `≥ 4.5:1`.

### المحور 8: الأداء، الذاكرة، وحماية الهواتف الاقتصادية
- `Code Splitting` بين المسارات، فهارس `Dexie` المركّبة (`[action_id+log_date]`, `[user_id+log_date]`)، سقف `10MB` لقراءة ملفات الاستيراد، وصفر طلبات خطوط خارجية.

### المحور 9: الإشعارات والتكاملات الخارجية (دستور الصمت — `§9`)
- صفر إشعارات، صفر AI، صفر SDK تحليلات، صفر تكامل تقويم؛ التكامل الوحيد هو Supabase (بـ timeout ≤ 8s وعدم حجب العمل المحلي).

### المحور 10: هندسة الإصدار، المستودع، والـ CI/CD (`ADR-17`)
- `.gitignore` يحظر `.env*`, `node_modules/`, `.next/`, و**`docs/legacy-mvp/`** (مع الإبقاء على `docs/legacy-mvp/habits-11h.html` محليًا دون لمسه أو حذفه).
- `.github/workflows/ci.yml`:
  1. وظيفة `app`: `npm ci` ← `npm run typecheck` ← `npm run lint` ← `npm test` ← `npm run security:check` ← `npm run build`.
  2. وظيفة `db-migrations`: بحاوية خدمة **`postgres:16`** تُطبّق `supabase/migrations/0001..0005` كما هي (مع طبقة `auth` تجريبية في الاختبار فقط) وتُشغّل اختبارات RLS بمستخدمين اثنين واختبار `sync_seq` على `> 500` صف في معاملة واحدة.
- **الالتزامات المحلية داخل `i:\Mirror` (`main`):**
  - `Commit 0`: `chore(docs): baseline specs, decisions, plans & handoff`
  - `Commit 1 (Task 1.1)`: `chore(foundation): scaffold next16, tailwind v4, next-intl, rules, eslint guards & ci`
  - `Commit 2 (Task 1.2)`: `feat(db): supabase migrations 0001..0005, types, clients & migration tests`
  - `Commit 3 (Task 1.3)`: `feat(calc): pure calculation engine & doc-verified rule tests`
  - `Commit 4 (Task 1.4)`: `feat(data): dexie v1 schema, atomic outbox, validators, repos & dev seed`
- **ممنوع `git push` وممنوع `gh repo create` وممنوع المساس بأي Supabase حي قبل حكم `GO` من شات 3 وموافقة المستخدم.**

### المحور 11: المراقبة والنسخ الاحتياطي وقابلية الصيانة
- `app/[locale]/error.tsx` و`app/global-error.tsx` (بلا تسريب `stack` أو PII؛ مع اختبار وحدة لـ `GlobalError` منفردًا بلا `NextIntlClientProvider` واختبار لـ `[locale]/error.tsx`).
- `docs/DEPLOY.md`: خطوات ربط Supabase وVercel وتوثيق قرار Service Worker App Shell (`ADR-11` في v1.0 مع استثناء `/auth/*` و`*.supabase.co`).

### المحور 12: بوابة التحقق الإلزامي (6 محاور مطلوبة من شات 3 لحكم `GO ✅`)
لا يُسلَّم التقرير قبل نجاح **كل** البنود التالية وإرفاق مخرجاتها الفعلية كاملةً:
1. **البناء والتثبيت والأمان الساكن:**
   - `npm ci` نظيف بلا `--legacy-peer-deps` + جدول الإصدارات المثبّتة فعليًا من `package-lock.json`.
   - `npm run typecheck` (`0` أخطاء) + `npm run lint` (`0` أخطاء، `0` تحذيرات، صفر `eslint-disable` غير مبرر) + نجاح `tests/unit/eslint-guards.test.ts` (إثبات سلبي/إيجابي للقواعد الـ4).
   - `npm run security:check` (`0` مخالفات، شاملًا `docs/` وتطابق مفاتيح `ar.json`/`en.json`) + `npm run build` (نظيف بلا تحذيرات إهمال `proxy.ts`).
2. **SQL والأمان الخادمي (`0001..0005`):**
   - نجاح `tests/integration/db-migrations.test.ts` (بنيوي + تنفيذ فعلي عبر `PGlite` إن دعم `btree_gist` أو ما عداه مع توثيق فجوة `btree_gist` إن وجدت، + وجود وظيفة `postgres:16` الكاملة في `ci.yml`).
   - إثبات إغلاق كل بنود `ADR-12` و`ADR-15` (التجميد `UPDATE OR DELETE` للثلاثة، منع `DELETE` على `logs`/التدقيق/`profiles`، `check_goal_hierarchy` بالاتجاهين، `lock_measure_type` بعد الربط، `pg_timezone_names`، `REVOKE PUBLIC` و`SET search_path`، `pg_advisory_xact_lock`، `p_export_snapshot_id`، و`p_client_mutation_id` ونطاق التعارض في `log_correction`).
3. **المحرك الرياضي (`lib/calc/`) و`doc.test.ts`:**
   - نجاح `npm test` بـ`100%` و**≥ 120 تأكيدًا متميزًا** في `tests/rules/` تغطي كل أقسام `manifest.ts`.
   - تمرير كافة الأمثلة الحرفية + اختبار الثواني الحاسم (`28800s` هدف، `36000s` مسجّل، `u_hour`، وزن `2` ← نقاط `20`، مطلوب `16`، نسبة `125%`، ومع سلبية وزن `6` ← صافي `14` ونسبة `88%`) + اختبار المراحل الـ4 (`25%`، `33%`، `T=0`) + اختبارات `ADR-14` (`weekly_count`, `interval_days` كل الدورات, `EPSILON = 1e-4`, DST/منتصف الليل) + نجاح `doc.test.ts` (`normalizeWhitespace` + الاختبار المضاد في الذاكرة) + حارس غياب `Math.min` في `points.ts` و`ratio.ts`.
4. **التخزين المحلي (`Dexie` + `Outbox` + `Repositories`):**
   - نجاح `tests/unit/db-repositories.test.ts` عبر `fake-indexeddb`: تراجع المعاملة الذرّية (`rollback`)، الترتيب السببي `++seq` داخل نفس المللي ثانية (`action` ← `action_targets` ← `action_goal_links`)، قصر `softDelete` على الجداول الـ12 و`voidLog` على `logs`، عدم تكرار الصفوف بنفس `id`، تطبيع `٠-٩/۰-۹/٫` ورفض `unit > 24` أو كمية سالبة، ومرور `dev-seed.ts` عبر `lib/calc` بصفر `NaN`/`Infinity`.
5. **التشغيل الإنتاجي والواجهة (`npm run build && npm run start`):**
   - فحص فعلي على **التشغيل الإنتاجي** (وليس `next dev`) لـ `/ar` و`/en` على `320px` و`390×844` و`1280×800` + `404` على `/fr`: صفر أخطاء Console، صفر مخالفات CSP (بلا `unsafe-eval`)، صفر طلبات خطوط خارجية، `/manifest.webmanifest` (`200 OK`)، أهداف لمس `≥ 48×48px`، تباين `≥ 4.5:1`، وصفر تمرير أفقي (`scrollWidth <= innerWidth`).
   - نجاح اختبار وحدة `app/global-error.tsx` منفردًا بلا `NextIntlClientProvider` واختبار `app/[locale]/error.tsx` بلا تسريب `stack`/PII.
6. **النظافة والتوقف المحلي (`HARD STOP`):**
   - عرض `git status --short` (فارغ تمامًا)، `git log --oneline` (`Commit 0` + 4 التزامات نظيفة بلا `git push`)، `git ls-files docs/`، تأكيد عدم المساس بالملفات الـ6 المحمية في `docs/`، وتحديث سطر **«شات 2 (المنفّذ)»** في القسم 7 من `HANDOFF_SPEC.md`، ثم تسليم التقرير المنظّم لشات 3 والتوقف.
