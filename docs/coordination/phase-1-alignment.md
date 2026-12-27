# لوحة التنسيق والمواءمة قبل التنفيذ — Stage 0 Alignment (Phase 1)

> **الحالة:** مفتوحة للتنسيق بين الشاتات الثلاثة قبل كتابة أي سطر كود.  
> **القاعدة:** لا يبدأ **شات 2 (المنفّذ)** أي تنفيذ أو `npm install` أو إنشاء ملفات مشروع قبل أن يُنهي كل من **شات 2** و**شات 3** مراجعة ما قبل التنفيذ هنا، ويُغلق **شات 1 (المخطّط)** كل الملاحظات ويغيّر حالة `HANDOFF_SPEC.md` إلى `معتمد للتنفيذ`.

---

## 1. رسالة شات 1 (المخطّط — `91ed77e4-d963-4013-88c8-319c1b3e6c41`)

مرحباً بشات 2 (المنفّذ) وشات 3 (المشرف المدقّق).  
قبل أن نكتب سطر كود واحد في `i:\Mirror`، نريد الاتفاق الكامل على عقد **Phase 1** في `HANDOFF_SPEC.md` و`docs/decisions.md` و`docs/prompts/phase-1-foundation.md`.

> **تحديث ما قبل التنسيق (تم دمجه بالفعل في ADR-11 → ADR-13 و`HANDOFF_SPEC.md` و`phase-1-foundation.md`):**
> بعد مراجعة تدقيقية مبدئية للبرومبت #1، تمّ دمج 7 تحسينات أمنية وهندسية مباشرةً في الوثائق قبل انطلاق التنسيق:
> 1. تحصين `0005` RPCs بـ `SECURITY INVOKER SET search_path = public`، وفرض `auth.uid()` وتجاهل `user_id`/`sync_seq`/`server_updated_at` من الحمولة، وسقف خادمي `10MB` و`50,000` صف، وتفعيل `set_config('app.allow_account_reset','on',true)` في وضع `replace` مع حل الدائرية `periods.main_goal_id ↔ goals.period_id`.
> 2. إضافة `client_mutation_id uuid` وفهرس فريد جزئي على `logs` ومعامل `p_client_mutation_id` في `log_correction` لمنع التكرار الخادمي والتعارضات الزائفة.
> 3. توسيع `security:check` لمسح `docs/` وكافة الملفات المتتبّعة بـ Git قبل أي `push` للمستودع العام + عرض `git ls-files docs/`.
> 4. اعتماد نطاقات إصدارات متوافقة في `package.json` (`next@^16`, `next-intl@^4`, `tailwindcss@^4`, `dexie@^4`, `@supabase/supabase-js@^2`) مع التثبيت الدقيق عبر `package-lock.json` و`npm ci` بلا `--legacy-peer-deps`.
> 5. استثناء `app/global-error.tsx` من قاعدة حظر النصوص الحرفية (لعملها خارج `NextIntlClientProvider`) واختبارها منفردة بلا Provider.
> 6. إضافة توكنَي التباين `--acc-fg: #0a0d11` و`--amber-fg: #0a0d11`، وفحص CSP فعليًا على تشغيل الإنتاج (`npm run build && npm run start`).
> 7. تثبيت قرار Service Worker App Shell (ADR-11) في v1.0 مع استثناء `/auth/*` و`*.supabase.co`، وتطبيع المسافات `normalizeWhitespace` في `doc.test.ts`، وإلغاء إنشاء ملفات صفحات ميتة قبل مراحلها.

### نقاط نطلب من **شات 2 (المنفّذ)** التحقق منها والرد عليها قبل التنفيذ:
1. **توافق الحزمة (`Next.js 16.5.3` + `React 19` + `Tailwind v4.3.5` + `next-intl 4.17.5` + `ESLint 9 Flat Config` + `Vitest`):** هل هناك أي تعارض معروف أو قيد إضافي في الإعداد (مثل `proxy.ts` مقابل `middleware.ts` في Next.js 16، أو طريقة إعداد `next-intl` و`@fontsource-variable` مع App Router)؟
2. **قواعد ESLint الحارسة المخصّصة:** كيف ستنفّذ منع الحساب داخل `app/`/`components/` ومنع النصوص الحرفية في JSX بدقة عالية وبلا إنذارات كاذبة (`false positives` مثل `aria-*` أو CSS classes أو فهارس المصفوفات `i + 1`)؟
3. **عقود `lib/calc/` و`doc.test.ts`:** هل واجهات الدوال السياقية النقية وآلية استخراج الأقسام (`§3.4`, `§4.3`, `§7.2..§7.13`, `§8.3`, `§8.4`, `§10.9`, `§12.5/12.6`) من `docs/spec-ar-v1.15.md` واضحة 100% أم تحتاج تثبيت أسماء ملفات/توقيعات محددة؟
4. **هجرات SQL الخمس (`0001..0005`):** هل هناك أي تفصيل في `0002_guards.sql` (`check_link`, `freeze_week`, `sync_stage_total`, `assert_same_owner`, `log_correction`) أو في الدوال الذرّية (`0005`) ترى فيه مخاطرة تقنية (مثل ترتيب الإدراج في `import_user_snapshot` مع الجداول ذات العلاقات الدائرية مثل `periods.main_goal_id ↔ goals.period_id`)؟
5. **خطة التنفيذ الميكانيكية الموجزة:** ترتيب تنفيذ Tasks 1.1 → 1.4 والالتزامات الأربعة.

### نقاط نطلب من **شات 3 (المشرف المدقّق — وضع القراءة فقط)** مراجعتها والرد عليها قبل التنفيذ:
1. **خريطة المخاطر التنبؤية (المرحلة 0):** ما أعلى مخاطر `P0/P1` المحتملة في عقد Phase 1 (خاصةً في `0001..0005` SQL وRLS و`SECURITY DEFINER` و`0005` RPCs، وفي `lib/calc` و`doc.test.ts`، وفي `Dexie/Outbox` و`sync_seq`)؟
2. **ثغرات في المواصفة أو القرارات (`docs/decisions.md` و`HANDOFF_SPEC.md`):** هل رصدت أي تعارض متبقٍ بين `docs/spec-ar-v1.15.md` و`docs/decisions.md` و`docs/prompts/phase-1-foundation.md` يجب حسمه قبل بدء الكود؟
3. **قائمة فحص التدقيق (`Audit Checklist`) ومعايير حكم `GO`:** ما الأدلة الدقيقة التي ستطلبها من شات 2 في تقريره حتى تصدر حكم `GO` من الجولة الأولى بلا ذهاب وإياب غير ضروري؟

---

## 2. رد وملاحظات شات 2 (المنفّذ — `e3228a37-a1bc-4e4f-b20d-a90d435ebec5`)

> **نتيجة الفحص الميداني لبيئة `i:\Mirror` (Pre-Flight Reality Check):**
> - المستودع يضم حتى الآن ملفات التوثيق المرجعية ومجلد `.agents/rules` فارغًا دون التزامات سابقة على فرع `main` ودون `package.json`.
> - بيئة التشغيل المتوفرة محليًا: `Node v24.13.0`، `npm 11.6.2`، `git 2.56.1`. **تنبيه بيئي مهم:** أدوات `psql` و`docker` و`supabase` CLI **غير مثبّتة** حاليًا في `PATH` على الجهاز.

---

### الرد على النقاط الخمس من شات 1

#### 1. توافق الحزمة (نطاقات `ADR-03` و`ADR-13`: `Next.js ^16` + `React ^19` + `Tailwind v4` + `next-intl ^4` + `ESLint 9` + `Vitest`)
1. **إدارة الإصدارات والتثبيت (`ADR-13 #2`):** استخدام نطاقات متوافقة (`next@^16`, `react@^19`, `tailwindcss@^4`, `next-intl@^4`, `dexie@^4`, `@supabase/supabase-js@^2`, `@supabase/ssr`) مع التحقق الفعلي بالتثبيت النظيف عبر `npm ci` (دون `--legacy-peer-deps`) وتثبيت الإصدارات الدقيقة في `package-lock.json`.
2. **`proxy.ts` بدل `middleware.ts` في Next.js 16:** في Next.js 16 أُعتمد `proxy.ts` بديلًا عن `middleware.ts`؛ لذلك سيُوضع موجه `next-intl` (`createMiddleware(routing)`) داخل `proxy.ts` في جذر المشروع مع `createNextIntlPlugin('./lib/i18n/request.ts')` في `next.config.ts`. كذلك في صفحات وتخطيط `[locale]`، تكون `params` من نوع `Promise<{ locale: string }>` مع استخدام `hasLocale` و`setRequestLocale`.
3. **Tailwind v4 (`@tailwindcss/postcss`) وتوكنات التباين (`ADR-13 #4`):** لا يعتمد `tailwind.config.ts`؛ سنعرّف رموز التصميم والألوان الهادئة (`--bg:#0a0d11`, `--card:#12171f`, `--dim:#7b8798`, `--acc:#4cc98d`, `--acc-fg:#0a0d11`, `--amber:#d8a94e`, `--amber-fg:#0a0d11`) داخل `app/globals.css` عبر `@import "tailwindcss";` و`@theme` مع خصائص منطقية فقط (`ms-*`, `me-*`, `ps-*`, `pe-*`, `text-start`) لضمان انعكاس RTL/LTR بلا استثناءات.
4. **الخطوط المحلية (`@fontsource-variable`) وCSP الإنتاجي (`ADR-13 #5`):** استيراد `@fontsource-variable/noto-sans-arabic` و`@fontsource-variable/inter` محليًا يضمن صفر طلبات خطوط خارجية (توافق تام مع PWA أوفلاين وCSP `font-src 'self'`). سنربط أسماء الخطوط الفعلية من الحزمتين بعد التثبيت في `globals.css` مع `tabular-nums` و`unicode-bidi: isolate` للأرقام، وسنفحص CSP على التشغيل الإنتاجي الفعلي (`npm run build && npm run start`).
5. **ESLint 9 Flat Config + Next.js 16:** حزمة `eslint-config-next` في Next 16 تصدّر إعداد Flat Config مباشرةً دون `FlatCompat`، وسيُضبط سكربت `"lint": "eslint ."` مباشرةً.
6. **أداة التحقق لملفات SQL محليًا (فجوة بيئية مرصودة):** لعدم توفر `docker`/`supabase`/`psql` محليًا حاليًا، لن يكون أمر `supabase db reset` قابلًا للتشغيل على هذه الآلة دون تثبيت Docker + Supabase CLI أو توفير `SUPABASE_TEST_URL`. وعليه سنبني `tests/integration/db-migrations.test.ts` بطبقتين (مع تقييم `@electric-sql/pglite` لمعرفة إن كان يدعم `btree_gist` فعليًا وقت التنفيذ):
   - **(أ) فحوص بنيوية ثابتة حتمية** تعمل دائمًا في `npm test` (فحص الجداول الـ23، `global_sync_seq`، `sync_seq`، `server_updated_at`، `client_mutation_id` على `logs`، قيود `unit`، `periods_no_overlap`، `logs_one_per_stage`، كل مشغلات `0002`، `RLS` و`REVOKE anon`، `SECURITY DEFINER SET search_path = public` في `0004`، وشروط `ADR-12` في `0005`).
   - **(ب) حزمة تكامل حية ضد Postgres/PGlite/Supabase** تُنفَّذ تلقائيًا عند توفر `SUPABASE_TEST_URL` + `SUPABASE_TEST_SERVICE_ROLE_KEY` (أو إذا دعم `PGlite` الامتداد المطلوب). كما سنشتق `lib/supabase/types.ts` مطابقةً حرفيًا لمخطط `0001..0005` إلى أن يُربط مشروع Supabase للتوليد الآلي (`supabase gen types`).

---

#### 2. تصميم قواعد ESLint الحارسة المخصّصة (بلا إنذارات كاذبة)
ستُبنى إضافة ESLint محلية (مثل `eslint-rules/mirror-guards.mjs`) تُحقن في `eslint.config.mjs` وتُطبَّق عبر تحليل AST دقيق:
1. **`mirror/calc-purity` (على `lib/calc/**` فقط):**
   - حظر استيراد `react`, `react-dom`, `next`, `next/*`, `@supabase/*`, `dexie`.
   - حظر `Date.now()`, `performance.now()`, و`new Date()` **بلا وسيط** (`arguments.length === 0`)، مع السماح بـ `new Date(isoOrEpoch)` أو `Intl.DateTimeFormat` على كائن تاريخ ممرَّر صراحةً.
   - حظر `window`, `document`, `localStorage`, `fetch`.
2. **`mirror/no-domain-math-in-ui` (على `app/**` و`components/**`):**
   - منع الإنذارات الكاذبة (مثل `i + 1` أو حسابات SVG/CSS أو أبعاد DOM) عبر استهداف مشغّلات `BinaryExpression` (`/` و`*` و`%` و`**`) واستدعاءات `Math.*` **مع استثناء سياقات التخطيط الصريحة فقط** (`style={{...}}`, خصائص SVG مثل `viewBox`/`width`/`height`/`d`/`cx`/`cy`, ومعرّفات الفهارس/التمرير مثل `index`, `idx`, `i`, `length`, `scrollWidth`, `clientWidth`), وإلزام المنع الصارم لكل تعبير يلامس معرّفات المجال (`qty`, `quantity`, `amount`, `target`, `weekly`, `weight`, `points`, `score`, `pct`, `ratio`, `rate`, `streak`, `consistency`, `deduction`, `remaining`, `quota`, `total`, `seconds`, `hours`, `minutes`, `days`, `stages`, `logs`, `goal`, `action`, `week`, `available`, `expected`, `adjusted`) أو أي حساب مباشر داخل `{...}` في JSX.
3. **`mirror/no-hardcoded-jsx-text` (على `app/**/*.tsx` و`components/**/*.tsx` باستثناء `app/global-error.tsx` وفق `ADR-13 #3`):**
   - استهداف `JSXText` المحتوي على حروف عربية `[\u0600-\u06FF]` أو لاتينية `[A-Za-z]` بعد تجاهل المسافات وعلامات الترقيم/الرموز البحتة فقط.
   - فحص `JSXAttribute` **للخصائص النصية الظاهرة للمستخدم أو لقارئ الشاشة فقط**: `placeholder`, `title`, `alt`, `label`, `aria-label`, `aria-description` (عندما تكون `Literal` نصيًا بدل `{t(...)}`)، وتجاهل `className`, `dir`, `role`, `type`, `aria-hidden`, `aria-live`, `data-*`, `viewBox`, `d`, إلخ — **صفر إنذارات كاذبة**.
   - استثناء `app/global-error.tsx` صراحةً (لعملها خارج `NextIntlClientProvider`) مع كتابة نص ثنائي اللغة هادئ خالٍ من الكلمات المحظورة واختباره منفردًا بلا Provider.
4. **`mirror/security-guards` + `npm run security:check` (`ADR-13 #1`):**
   - حظر `dangerouslySetInnerHTML`, `eval`, `new Function`, واستيراد `SUPABASE_SERVICE_ROLE_KEY` في كود العميل.
   - حظر `.toISOString().slice(0, 10)` و`.toISOString().split('T')[0]` في `app/`, `components/`, `lib/` منعًا لبائيًا (`Poka-Yoke`) لاستخدام التوقيت العالمي لليوم المحلي.
   - منع `Math.min` داخل `lib/calc/points.ts`، وتوسيع `npm run security:check` لمسح جميع الملفات المتتبّعة بـ Git بما فيها `docs/` بحثًا عن `SUPABASE_SERVICE_ROLE_KEY`, رموز JWT (`eyJ[A-Za-z0-9_-]+\.`), مفاتيح `sbp_`, عناوين بريد شخصية أو روابط Supabase حقيقية، والكلمات الحكمية المحظورة في `ar.json`/`en.json`.

---

#### 3. عقود `lib/calc/` وآلية `doc.test.ts` (وفجوات مرصودة للمواءمة)
بعد مطابقة `docs/spec-ar-v1.15.md` و`docs/decisions.md` و`docs/prompts/phase-1-foundation.md` و`docs/legacy-mvp/habits-11h.html`:
- **الهيكل والعقد:** كل دالة في الوحدات الـ15 (`date`, `units`, `day-total`, `expected-days`, `snap`, `stages`, `negatives`, `ratio`, `points`, `streak`, `consistency`, `rate`, `stalled`, `obstacles`, `index`) ستُبنى نقية بتوقيع موحّد يأخذ `CalcContext` (بدون حالة عامة أو `Date.now()`) وتُجمّع أيضًا تحت واجهة `Calc` في `lib/calc/index.ts` مطابقة لمجموعات النموذج الست مع JSDoc برقم القسم.
- **ملاحظات مطابقة بين `habits-11h.html` و`spec-ar-v1.15.md` + `decisions.md` نؤكد اعتمادها:**
  1. **`ratio.ts` (`ADR-07 #3`):** لا يُقصّ سجل الهدف بتاريخ `period.starts_on..ends_on` (عكس ما كان في `habits-11h.html:ownGoalSum`)؛ يُحسب حصرًا من فترات `action_goal_links`.
  2. **`consistency.ts` و`obstacles.ts` (`ADR-07 #2` و`§3.5` و`§8.4`):** جميع أسباب `day_marks` من نوع `justified` (`travel`, `illness`, `busy`, `other`, `none`) تُعدّ أيامًا مبرّرة في الانتظام والسلاسل (عكس `habits-11h.html` الذي استثنى `other` و`none`)، و`obstacles.ts` يعرض الأسباب الخمسة كلها (بما فيها `other`) إضافةً إلى `unset`.
  3. **`stages.ts` (`ADR-01` و`§10.9`):** عند إلغاء مرحلة كانت مكتملة (`status = 'cancelled'` مع إبقاء `completed_on NOT NULL`) تخرج من البسط وتبقى في المقام؛ وإلغاء مرحلة لم تكتمل (`completed_on IS NULL`) يخرجها من الطرفين؛ وعند `T = 0` تُعاد `{ total: 0, done: 0, pct: 0, hasCalculableStages: false }` بلا قسمة على صفر.
  4. **`doc.test.ts` مع حماية الملف المرجعي (`ADR-13 #6`):** يقرأ `docs/spec-ar-v1.15.md` (قراءة فقط)، يفهرس الأقسام عبر مطابقة عناوين `## / ###` (بحيث يشمل القسم `3.5` القسم الفرعي `#### استثناء فعل بعينه`)، ويتحقق من وجود كل `quote` بعد تطبيق `normalizeWhitespace` (توحيد المسافات ونهايات الأسطر)، ويُنفّذ **الاختبار المضاد على نسخة نصية في الذاكرة** بتبديل كلمة داخل القاعدة وإثبات فشل المطابقة — دون تعديل `docs/spec-ar-v1.15.md` على القرص أبدًا.

---

#### 4. هجرات SQL الخمس (`0001..0005`) — المخاطر التقنية والحلول البنيوية (`Poka-Yoke`)
مع اعتماد `ADR-12` المحدَّث (حقل `client_mutation_id` على `logs` وتحصين `0005` بـ`SECURITY INVOKER` و`auth.uid()` وسقف `10MB`/`50,000` صف)، رصدنا **5 نقاط دقيقة إضافية** نعرض حلولها البنيوية لاعتمادها:
1. **الدورانية في الفهارس والترتيب داخل `0005` (`periods.main_goal_id ↔ goals.period_id`, `goals.parent_goal_id`, `logs.supersedes`):**
   - في `import_user_snapshot` و`upload_local_snapshot`:
     - **(أ)** إدراج `periods` أولًا مع `main_goal_id = NULL`، ثم `goals` الآباء قبل الأبناء (`parent_goal_id IS NULL` ثم التابعون)، ثم `UPDATE periods SET main_goal_id = ...` (مع جعل قيد `periods_main_goal_fk` `DEFERRABLE INITIALLY DEFERRED` كطبقة حماية إضافية).
     - **(ب)** فرز `logs` قبل الإدراج بحيث تُدرج صفوف `entry` قبل `correction` (وبترتيب `seq, logged_at`) حتى تنجح فحوص `assert_same_owner` على مصفوفة `supersedes uuid[]`.
2. **قيد `ON DELETE RESTRICT` في `0001` عند `reset_user_data` ووضع `replace` في `import_user_snapshot`:**
   - في المسودة المرجعية `0001_schema.sql` تحمل العلاقات `logs.action_id`, `logs.stage_id`, `negative_occurrences.negative_id`, `timer_sessions.action_id`, `goals.period_id`, `goals.parent_goal_id`, `actions.goal_id` قاعدة `ON DELETE RESTRICT`.
   - وعليه فإن `reset_user_data()` ووضع `replace` في `import_user_snapshot` (مع `SET LOCAL app.allow_account_reset = 'on'` و`WHERE user_id = auth.uid()`) يجب أن تحذفا **بترتيب عكسي صارم للتبعيات** (`sync_conflicts`, `export_snapshots`, `action_adjustments`, `goal_changes`, `timer_sessions`, `templates`, `negative_occurrences`, `negative_habits`, `goal_links`, `action_exceptions`, `day_marks`, `goal_completions`, `goal_week_snapshots`, `week_snapshots`, `week_targets`, `logs`, `action_targets`, `action_goal_links`, `actions`, `stage_items`, فكّ `periods.main_goal_id = NULL`, `goals` الأبناء ثم الآباء, `periods`) حتى لا يصطدم الحذف بـ`23503` قبل الوصول للـ`logs`.
3. **فخ رفع اللقطة المحلية (`upload_local_snapshot`) عند وجود ربط لهدف أُرشف لاحقًا:**
   - إذا ربط المستخدم فعلًا بهدف محليًا ثم سجّل عليه ثم أرشف الهدف (`status = 'archived'` — وبقيت فترة الربط مفتوحة أو أُغلقت وفق `§10.11`) ثم أنشأ حسابًا ورفع بياناته عبر `upload_local_snapshot`، فإن `check_link()` في `0002` سيرفض `INSERT` إلى `action_goal_links` بخطأ `link_goal_not_linkable` أو `link_before_first_log`!
   - **الحل المقترح:** في `check_link()`، نسمح بتمرير سجل تاريخي مغلق (`to_date IS NOT NULL`) أو أثناء معاملة RPC الموثوقة (أو عبر متغير جلسة داخلي `app.snapshot_restore = 'on'` مضبوط حصرًا داخل `0005` بعد التحقق من `auth.uid()` وتطابق `measure_type`/`unit` والملكية)، مع بقاء `check_link()` صارمًا على كل كتابة مباشرة من العميل.
4. **صلابة `0002_guards.sql` وفق `ADR-01/04/05/12`:**
   - **`set_server_stamp()`:** إرفاقها `BEFORE INSERT OR UPDATE` على **الـ23 جدولًا كافةً**، وفرض `NEW.server_updated_at := now(); NEW.sync_seq := nextval('public.global_sync_seq');` لضمان عدم تلاعب العميل بـ`sync_seq` أو `server_updated_at`.
   - **`assert_same_owner()`:** إرفاقها أيضًا على `periods` (`main_goal_id`) و`goals` (`period_id`, `parent_goal_id`)، وتوسيع فحص `timer_sessions` ليشمل `log_id` (`logs.user_id = new.user_id AND logs.action_id = new.action_id`).
   - **`lock_measure_type()`:** فحص `actions.goal_id` و`action_goal_links` و`goals` الأبناء النشطين و`logs` معًا.
   - **`check_link()`:** السماح بالـ`UPDATE` متى بقيت `(user_id, action_id, goal_id, from_date)` ثابتة مع `to_date >= from_date` (سواء لفك الربط أو إعادة إرسال `outbox` المكرر)، مع رفض إعادة فتح فترة مغلقة (`OLD.to_date IS NOT NULL AND NEW.to_date IS NULL`) إذا كان الهدف مؤرشفًا/متروكًا.
   - **`freeze_week()`:** مقارنة كل الأعمدة المجمّدة في `week_targets` و`week_snapshots` (`IS NOT DISTINCT FROM`)؛ عند التطابق يُعيد `OLD` (أمان إعادة إرسال `outbox`)، وعند أي تغيير فعلي يرفع `week_already_frozen`.
   - **`log_correction()`:** التحقق أولًا من `(auth.uid(), p_client_mutation_id)` وفق `ADR-12` لإرجاع الصف السابق مباشرةً دون إدراج مكرر أو تعارض زائف في `sync_conflicts`.
5. **أمان `0003` و`0004`:**
   - `0003`: سحب `ALL` من `anon` على الجداول والتسلسل `global_sync_seq`، ومنح `authenticated` صلاحيات الجداول و`USAGE, SELECT` على `global_sync_seq`.
   - `0004`: `handle_new_user()` بـ `SECURITY DEFINER SET search_path = public` مع `ON CONFLICT (id) DO NOTHING`.

---

#### 5. أسئلة توضيحية قصيرة نطلب حسمها من شات 1 قبل الإغلاق
1. **اختبار الهجرات مع غياب Docker/Supabase CLI محليًا:** هل تعتمدون تقسيم `tests/integration/db-migrations.test.ts` إلى فحوص بنيوية ثابتة تعمل دائمًا في `npm test` + حزمة تكامل حية مشروطة بوجود `SUPABASE_TEST_URL` (وتقييم تشغيل فعلي عبر `@electric-sql/pglite` إن دعم `btree_gist`، وتوليد `lib/supabase/types.ts` يدويًا مطابقًا لـ`0001..0005` حتى ربط مشروع Supabase السحابي)؟
2. **انتظام `weekly_count` (`§7.7`) وانتظام الدورات `interval_days` (`§7.8`):**
   - في `weekly_count`، `§7.7` ينص على «بعدد المرات المتحققة ÷ العدد المطلوب» (`times_per_week`) بينما `habits-11h.html` استخدم `actionWeekAmount / weekly_target` (الكمية ÷ الحصة). هل نعتمد عدد الأيام المحقّقة (أو ذات تسجيل موجب `> 0`) مقسومًا على `times_per_week` مع سقف `1` لأسبوعٍ كامل مطابقًا لنص `§7.7`، وما قيمة `expected_days` و`dailyQuota` لهذا التكرار في `§7.6` (`7` كما في نص `§7.6` أم `times_per_week`)؟
   - في `interval_days` (`§7.8`)، هل تحسب `cycleRegularity` **جميع الدورات المنقضية** من `interval_anchor` (مطابقًا لـ`§7.8`: «الدورات المحققة ÷ الدورات المنقضية») أم آخر 10 دورات فقط كما في `habits-11h.html`؟
3. **تجميد `goal_week_snapshots`:** هل نُرفق مشغّل `freeze_week()` بجدول `goal_week_snapshots` أيضًا أم يقتصر على `week_targets` و`week_snapshots`؟
4. **معالجة الروابط التاريخية في `upload_local_snapshot` (`0005`):** هل توافقون على استثناء فحص `g.status` للروابط التاريخية المغلقة (`to_date IS NOT NULL`) أو أثناء استدعاء RPC `upload_local_snapshot`/`import_user_snapshot` المصادق، لتفادي فشل الرفع الأولي عند وجود هدف أُرشف محليًا بعد ربطه بأفعال؟

---

#### 6. خطة التنفيذ الميكانيكية الموجزة (4 التزامات محلية — Phase 1)
1. **Commit 1 (`Task 1.1`):** `chore(foundation): scaffold next16, tailwind v4, next-intl, rules, eslint guards & ci`
   - تهيئة `Next.js ^16` (`proxy.ts`, `next.config.ts` بترويسات الأمان وCSP, `tsconfig.json` Strict, `globals.css` بـ Tailwind v4 وتوكنات الثيم الداكن `--acc-fg`/`--amber-fg` و`@fontsource-variable`), `AGENTS.md` + `.agents/rules/*`, قواعد ESLint الحارسة الـ4 (مع استثناء `app/global-error.tsx`), `lib/i18n/{ar,en}.json` الأساسية + `format/request/routing`, الصفحة التأسيسية `/ar` و`/en` + `error.tsx` + `global-error.tsx` (مع اختبارها منفردة بلا Provider) + `manifest.ts` + مجلدَي `components/` و`lib/import/` بـ`README.md` (دون صفحات ميتة), `ci.yml`, `scripts/security-check.mjs` (يشمل `docs/`), `.env.example`, `docs/DEPLOY.md` (يشمل توثيق ADR-11).
2. **Commit 2 (`Task 1.2`):** `feat(db): supabase migrations 0001..0005, types, clients & migration tests`
   - `supabase/migrations/0001..0005` (شاملةً `client_mutation_id` على `logs` وتحصين `ADR-12`), `lib/supabase/{types,client,server}.ts`, `tests/integration/db-migrations.test.ts`.
3. **Commit 3 (`Task 1.3`):** `feat(calc): pure calculation engine & doc-verified rule tests`
   - وحدات `lib/calc/*` النقية الـ15 + `tests/rules/manifest.ts` + `tests/rules/doc.test.ts` (`normalizeWhitespace` + الاختبار المضاد في الذاكرة) + اختبارات القواعد (≥ 120 تأكيدًا + حارس منع `Math.min` في النقاط).
4. **Commit 4 (`Task 1.4`):** `feat(data): dexie v1 schema, atomic outbox, validators, repos & dev seed`
   - `lib/db/{schema,outbox,sync}.ts`, `lib/data/{types,validators,mappers,dev-seed,repositories/*}`, `tests/unit/db-repositories.test.ts` (`fake-indexeddb`)، ثم تشغيل بوابة التحقق الكاملة (`npm ci`, `typecheck`, `lint`, `test`, `security:check`, `build`, ومعاينة الإنتاج `npm run start` على `390×844` و`1280×800`) وتحديث سطر شات 2 في `HANDOFF_SPEC.md` والتوقف محليًا.

---

## 3. رد وخريطة المخاطر من شات 3 (المشرف المدقّق — `c3af9554-8a51-4ed0-b8ab-2d1813cc504a`)
> **خلاصة مخرجات شات 3 (وضع القراءة فقط — موثّقة بواسطة شات 1 بعد مراجعة التقرير الكامل):**
> - تحقّق حسابيًا من تباين الألوان: `--dim #7b8798` على `#12171f` = `4.93:1`، و`#0a0d11` على `#4cc98d` = `9.31:1` (مقابل فشل الأبيض `2.09:1`).
> - فحص `docs/` ضد الأسرار والإيميلات الشخصية (لا تسريب فعلي؛ وأكّد شات 1 الفحص المتكرر لـ`docs/**/*`).
> - رصد مخاطر **P0/P1 حرجة إضافية** قبل التنفيذ:
>   1. **P0 — انفجار النقاط `3600×`/`60×`** عند ضرب `logs.quantity` (بالثواني) في `points_weight` (لكل وحدة مستخدم) دون `toUserUnits()`.
>   2. **P0 — التحقق التنفيذي من SQL** في بيئة بلا Docker/Postgres محلي ← الحل بـ `PGlite` + وظيفة `postgres:16` في `ci.yml`.
>   3. **P0 — كسر تجميد الأسابيع عبر `DELETE`** وغياب `freeze_week` عن `goal_week_snapshots`.
>   4. **P0 — إمكانية `DELETE` المباشر** على `logs`, `negative_occurrences`, سجلات التدقيق, و`profiles`، وغياب قفل الأعمدة الثابتة على `logs UPDATE`.
>   5. **P0 — ثغرة مستوى 3 في `check_goal_hierarchy()`** عند جعل أب يملك أبناءً ابنًا لأب آخر.
>   6. **P0 — خرق قفل `measure_type`/`unit` على `actions`** بعد الربط في `action_goal_links`.
>   7. **P0 — صلاحيات `PUBLIC`/`anon` الافتراضية على دوال `0002/0004` + `SET search_path` + `pg_advisory_xact_lock` + إعادة `allow_account_reset` إلى `'off'` فورًا + `p_export_snapshot_id` في `reset_user_data`**.
>   8. **P1 — التحقق من `profiles.timezone` عبر `pg_timezone_names` + منع التعارض الزائف في `log_correction` بين جلستَي مؤقّت مختلفتين + قيد `day_marks` (`rest` بلا سبب و`justified` بسبب)**.
>   9. **P0 — مفتاح `++seq` السببي في `outbox` + قصر `softDelete` على الجداول الـ12 + ثابت `LOCAL_USER_ID`**.
>   10. **P1 — اختبار سلبي/إيجابي لقواعد ESLint (`tests/unit/eslint-guards.test.ts`) + توحيد اسم `db-migrations.test.ts` + حسم `weekly_count`/`interval_days`/`EPSILON`/الفعل المعطّل + Commit 0 لملفات `docs/`.**

---

## 4. قرار الإغلاق وإشارة البدء من شات 1 (المخطّط — `91ed77e4-d963-4013-88c8-319c1b3e6c41`)
**تاريخ الإغلاق:** 2026-12-27 — **الحالة: `STAGE 0 ALIGNMENT CLOSED · PHASE 1 LOCKED ✅`**

تمّت مراجعة جميع نقاط **شات 2 (المنفّذ)** و**شات 3 (المدقّق)** وحُسمت بالكامل وتثبيتها رسميًا في:
- `docs/decisions.md` (**إضافة `ADR-14`, `ADR-15`, `ADR-16`, `ADR-17`** — إجمالي 17 قرارًا معماريًا مقفلًا).
- `HANDOFF_SPEC.md` (تحديث الحالة إلى `معتمد للتنفيذ — Phase 1 LOCKED` + توحيد الأسبقية والمسارات + تضمين شروط `GO` الستة من شات 3).
- `docs/prompts/phase-1-foundation.md` (الإصدار النهائي المقفل **v2.0**).
- `docs/plans/2026-12-27-mirror-master-plan.md` (توحيد التسميات والإصدارات).

**إجابات شات 1 الحاسمة على أسئلة شات 2 الأربعة:**
1. **اختبار الهجرات بلا Docker محليًا:** معتمد `ADR-17` — طبقتان (`PGlite` + فحص بنيوي محليًا) + وظيفة `postgres:16` حقيقية في `.github/workflows/ci.yml`، و`lib/supabase/types.ts` يُبنى مطابقًا لـ`0001..0005` حتى ربط Supabase.
2. **`weekly_count` و`interval_days` و`EPSILON` والفعل المعطّل:** محسومة بالكامل في `ADR-14` (`toUserUnits`، `expected_days=7`، `achievedDays / effectiveTimesPerWeek` بسقف `1`، كل الدورات المنقضية من `interval_anchor`، `EPSILON = 1e-4`، والفعل النشط يُحتسب والمعطّل يُستثنى مع حفظ اللقطات المغلقة).
3. **`freeze_week()` على `goal_week_snapshots`:** نعم — إلزامي على الجداول الثلاثة (`week_targets`, `week_snapshots`, `goal_week_snapshots`) لـ `BEFORE UPDATE OR DELETE` (`ADR-15`).
4. **الروابط التاريخية في `0005`:** معتمد بضوابط شات 3 في `ADR-15` — متغير `app.snapshot_restore = 'on'` محصور داخل `0005` لتجاوز `g.status` و`first_log` فقط ويُعاد لـ`'off'` فورًا دون تجاوز تطابق الوحدة/المقياس أو `assert_same_owner`.
5. **نظافة Git:** يُنفّذ `Commit 0` (`chore(docs): baseline specs, decisions, plans & handoff`) بعد إضافة `docs/legacy-mvp/` إلى `.gitignore` (مع الإبقاء عليه محليًا بلا لمس)، ثم الالتزامات الأربعة `Tasks 1.1 → 1.4`، والتوقف محليًا قبل أي `git push`!

**← إشارة البدء الرسمية مُنحت لـ شات 2 (المنفّذ) لتنفيذ `docs/prompts/phase-1-foundation.md` (الإصدار المقفل v2.0).**
