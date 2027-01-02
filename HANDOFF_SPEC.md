# وثيقة الربط الموحّدة — HANDOFF_SPEC.md

> آخر تحديث: 2027-01-02 | الإصدار المنشور حاليًا: **Milestone v1.3 + v1.3.5 (`Quiet Minimal Swiss-Obsidian` — `ADR-20`, `APP_VERSION = '1.3.5'`)** | حالة الإصدار: **WEB PRODUCTION LIVE & VERIFIED ✅ (`https://mirror-rho-bice.vercel.app` · `7700d86` على `origin/main` · CI `#53250921645` ✅ · Supabase `Mirror` `0001..0006` + `0` `auth_rls_initplan` ✅ · HTTPS Magic Link + 2-Window Live Sync ✅ · `0` أخطاء تشغيل) — جاهز للمرحلة التالية الاختيارية `Milestone v1.4 (Capacitor 7 APK + Self-Hosted OTA)`**

## 0. خريطة التنسيق وتركيبة الموديلات المعتمدة (Model-Pinned Subagents)

| الدور | الوكيل / الموديل المعتمد | المسؤولية الحصرية |
| :--- | :--- | :--- |
| **المفكّر والمخطّط والمنسّق (Coordinator)** | الشات الرئيسي (**`Gemini Neon High`**) | المعمارية، حسم الـ`ADRs` (`ADR-01..ADR-20`)، كتابة الخطط وبرومبتات الدفعات الصغيرة (`docs/prompts/`)، تحديث `HANDOFF_SPEC.md`، إطلاق الوكلاء ومراجعة ملخصات التسليم والـ`diff` المركّز، والجهة الوحيدة المصرّح لها بالرفع السحابي أو النشر بعد موافقة المستخدم. **لا يكتب كود منتج ولا سكربتات اختبار ولا يشغّل `Vitest`/`Playwright` بنفسه.** |
| **وكيل التنفيذ (`mirror-executor`)** | Subagent على **`Gemini Helium (XHigh)`** بدفعات صغيرة متسلسلة (`Chunks`) | تنفيذ دفعة مركّزة واحدة في كل استدعاء، كتابة الاختبارات، تشغيل بوابة التحقق المحلية، الالتزام محليًا، والتوقف المحلي الإلزامي (`HARD STOP`). |
| **وكيل الفحص البصري (`browser` — `ui-visual-qa`)** | Subagent متصفح حي على **`Gemini Helium (High)`** | معاينة حية للشاشات على `320/390×844` و`1280×800` بالوضعين الداكن والفاتح وباللغتين `AR RTL / EN LTR` وبمقارنة مرجعية مباشرة مع الصور الخمس المعتمدة. |
| **وكيل التدقيق المستقل (`mirror-auditor`)** | Subagent قراءة فقط على **`Gemini Neon (High)`** *(أو `Medium` للفروقات الصغيرة)* | تدقيق `git diff` الأمني والمنطقي والمعماري في المراحل الحرجة وبوابة الإطلاق دون تعديل أي ملف. |

**قواعد الحوكمة والتشغيل الملزمة (`Context & Safety Discipline`):**
- **انضباط السياق:** كل تعديل كود أو اختبار أو بوابة تحقق يُفوَّض 100% إلى `mirror-executor` بدفعات صغيرة متسلسلة؛ المنسّق يعتمد الخطة والبرومبت ويراجع ملخص التسليم والـ`diff` المركّز فقط.
- **قاعدة `.next` الحرجة:** يُوقَف أي خادم معاينة على المنفذ `3000` قبل أي `npm run build` أو تدقيق أو `Playwright`، ويُمنع التوازي بين البناء والمتصفح الحي.
- **الاستئذان الصريح للأدوات الحساسة:** قبل استخدام أي أداة تصل لبيانات شخصية خارج `i:\Mirror` (مثل `gmail CLI`) يجب ذكر اسم الأداة صراحةً في سؤال الاستئذان قبل تشغيلها.
- **التوقف المحلي الإلزامي (`HARD STOP`):** لا `git push` ولا تطبيق هجرة `0006` حية ولا نشر `Vercel` إلا بإذن مباشر من المستخدم بعد `GO ✅`.

**الوثائق المرجعية الملزمة داخل `i:\Mirror` (مرتّبة بالأسبقية — ADR-17):**
1. سجل القرارات المعمارية (`docs/decisions.md` — `ADR-01` إلى `ADR-20`).
2. المواصفة المرجعية (`docs/spec-ar-v1.15.md`).
3. البرومبت التقني التنفيذي النشط حاليًا (`v1.3.5`): **`docs/prompts/phase-5.5-v1.3.5-quiet-minimal-ui.md`**.
4. خطة `v1.3` وبوابة الإطلاق الإنتاجي: **`docs/plans/2027-01-01-v1.3-and-launch-plan.md`**.
5. مواثيق الوكلاء الفرعيين المحدّثة: **`docs/coordination/subagent-charters.md`**.
6. الوثائق التشغيلية لـ`v1.3`: `docs/DEPLOY.md` · `docs/restore-drill.md` · `docs/acceptance.md` · `docs/deferred.md`.
7. المراجع المغلقة السابقة: `docs/plans/2026-12-27-mirror-master-plan.md` · `docs/prompts/phase-1..4*.md` · `docs/antigravity-handoff-v2.6.md`.
8. مرجع السلوك فقط (محفوظ محليًا ومستبعد بـ`.gitignore` — ممنوع تعديله أو حذفه): `docs/legacy-mvp/habits-11h.html`.

---

## 1. بطاقة المشروع (Project Card)
- **اسم المشروع وهدفه في سطرين:** **«مرآة – Mirror»**، تطبيق ويب ثنائي اللغة (عربي/إنجليزي) لتتبّع الالتزام بالأهداف والعادات اليومية بمبدأ **«مرآة لا مستشار»**: يربط الأفعال اليومية بالأهداف الطويلة ويشتق النسبة والمتبقي ومعدل الوصول والانتظام والسلاسل والنقاط من دفتر سجل إضافي صادق بلا حكم أو لوم أو نصيحة.
- **الجمهور المستهدف والمنصات:** مستخدم فردي يومي على الهاتف والحاسوب — **Web PWA متجاوب (Mobile-First + Desktop)** بمظهر ثنائي سويسري هادئ (`ADR-20`) يعمل بلا اتصال ويزامن عبر أجهزته ومهيّأ لتغليف أندرويد لاحقًا (`v1.4 Capacitor APK`).
- **التقنيات والأدوات المعتمدة:** `Next.js 16.5.3` (App Router + `proxy.ts`) + `React 19.3.1` + `TypeScript 5.9.3 Strict` + `Tailwind CSS 4.3.5` + `next-intl 4.17.5` (`IBM Plex Sans Arabic` + `Inter` محليًا) + `Dexie 4.4.7` + `Supabase` (`@supabase/supabase-js`, `@supabase/ssr`) + `Zod 4.6.7` + `Vitest` + `fake-indexeddb` + `PGlite` + `Playwright`.
- **بيئة البناء والنشر:** مستودع GitHub العام **`abdelrahmanshams200214-max/mirror`** + مشروع Supabase الحي الوحيد **`Mirror`** (`eu-west-2`, Postgres `17.12`, `0001..0005` مطبّقة؛ و`0006` جاهزة محليًا) + `Vercel` Production (مرحلة الإطلاق).

---

## 2. النطاق المكتمل (`Phase 1 → v1.3.5`) وبوابة الإطلاق الإنتاجي التالية
1. **المكتمل والمُتحقّق منه محليًا بالكامل (`v1.3` — `e24a70f..c72582c`):**
   - إغلاق `P1-1` و`P1-2` و`P2-1` و`P2-2` (`0006` محليًا) و`P3-1` (`mirror-shell-v5`) و`P3-2` (`sb_publishable_` guard) + تغيير البريد الإلكتروني (`§9.7`).
   - مؤقّت الأفعال الزمنية (`§8.2`) + سؤال العادة المتعثّرة (`§8.3` + `action_adjustments`) + القوالب الشخصية (`§5.10`) + تصدير CSV المحصّن بـ`UTF-8 BOM` وتحييد `CWE-1236` + تمرين الاستعادة المعزول (`§8.1`) + وثائق الإطلاق وجناح E2E `09`.
2. **المكتمل والمُتحقّق منه محليًا وبصريًا (`Milestone v1.3.5` — `a87e1a6..837f9af`, `ADR-20`):**
   - `Chunk 1` (`a87e1a6`): توكنات السكون والحدود الشعرية (`#080c10` / `#0e141b` / `#131b24` و`#f8fafc` / `#ffffff` / `--amber: #9a4408`) + الغلاف والشريط السفلي النقي المعتمد على `bg-[var(--bg)]` المعتم بالكامل + شاشات **`التقدّم`** (`2×2` جوال / `4×1` حاسوب، بطاقة النتيجة وأعمدة الأيام السبعة في `progress-view-models.ts`، خريطة الأيام المدمجة بعناوين شهور كاملة، جدول الـ8 أسابيع الطباعي، الانتظام، التفكيك والسلاسل، الأهداف، العوائق) و`تفاصيل الأسبوع`.
   - `Chunk 2` (`1457534`) + جولات التلميع البصري والتدقيقي (`e0d1ce6`, `fdd0732`, `837f9af`): شاشة **`اليوم`** (بطاقة الملخص + شريط الأيام السبعة التفاعلي في `view-models.ts` + الحاوية الموحّدة `divide-y` + تلميع المؤقّت والعادة المتعثّرة والسلبيات) + **`العادات`** + **`الأهداف`** + `SettingsSheet` + إغلاق `P2-1` (تسلسل `supersedes` في تعديل جلسة المؤقّت المتتالي مع `0` تعارضات `sync_conflicts`) و`P3-1` و`P3-2` (`140/140` Vitest · `62/62` Playwright · `ui-visual-qa PASS ✅` · `mirror-auditor GO ✅ 9.6/10`).
3. **بوابة الإطلاق الإنتاجي للويب (`2027-01-02` — مكتملة ومُثبتة حيًا ✅):**
   - طُبّقت `0006_rls_initplan_and_fk_indexes.sql` على Supabase الحي الوحيد (`Mirror`) وهبطت `auth_rls_initplan` (`23 → 0`) و`unindexed_foreign_keys` (`4 → 0`).
   - رُفع `main` (`7700d86`) ونجح **GitHub Actions CI (`#53250921645`)** (`app` + `postgres:16` على `0001..0006`).
   - نُشر الإنتاج على **Vercel** (`https://mirror-rho-bice.vercel.app`) بترويسات أمان كاملة وضُبطت Auth URLs + Custom SMTP، وأُثبت دخول Magic Link ومزامنة نافذتين حيّتين (`profiles`, `actions`, `action_targets`) بصفر أخطاء.
4. **المرحلة القادمة الاختيارية (`Milestone v1.4`):** تغليف أندرويد **`Capacitor 7 + Signed Release APK + Self-Hosted OTA`** (بانتظار إشارة المستخدم للبدء بالتخطيط).

---

## 3. خارج النطاق والمستبعدات القطعية (`§9`)
- **مستبعد نهائيًا (`§9`):** إشعارات (push/email/SMS)، ذكاء اصطناعي، مدير مهام/صندوق مهام، شاشة مراحل مستقلة، تبويب سادس أو تبويب «المهارات»، مشاركة اجتماعية، مكتبة قوالب عامة أو استيراد قوالب خارجية، تقويم، PDF، تحليلات سلوكية، ومستورد `habits-3` القديم (`§11.5 ب`).
- **مؤجّل بقرار صريح (`docs/deferred.md`):** حذف سجل `auth.users` الدائم عبر Supabase Edge Function (تُغطّى إعادة تعيين البيانات حاليًا بـ`reset_user_data` بعد التصدير الإلزامي دون أي `SERVICE_ROLE_KEY` في العميل)، وتغليف أندرويد (`v1.4 Capacitor APK + OTA`).
- **ممنوع تعديل أي هجرة منشورة** داخل `supabase/migrations/0001..0005`.

---

## 4. المناطق المحمية والثوابت (Protected Zones & Non-Negotiables)
- **ملفات ومجلدات ممنوع تعديلها أو حذفها على المنفّذ:**
  - `docs/spec-ar-v1.15.md` · `docs/antigravity-handoff-v2.6.md` · `docs/legacy-mvp/habits-11h.html` · `docs/decisions.md` · `docs/plans/*` · `docs/prompts/*` · `supabase/migrations/0001..0005` · `lib/calc/*` (في `v1.3.5`).
- **ثوابت هندسية وأمنية لا تُخترق (`AGENTS.md` + `ADR-18` + `ADR-19` + `ADR-20`):**
  1. صفر كلمات حكمية، صفر لون أحمر تحذيري، مظهر ثنائي سويسري هادئ (`ADR-20`) بتباين `≥ 4.5:1` لكل النصوص بما فيها `--dim`، خط `IBM Plex Sans Arabic` + `Inter` محليًا، صفر `<select>` أصلي أو `<svg>` يدوية.
  2. صفر عمليات حسابية في `app/` و`components/`، صفر `Math.min` في النقاط أو نسبة الهدف، صفر نصوص حرفية في JSX عدا `app/global-error.tsx`، صفر `eslint-disable`، صفر `dangerouslySetInnerHTML`/`eval`.
  3. صفر مفاتيح سرية أو روابط Supabase حقيقية أو `project_ref` أو `sb_publishable_` في أي ملف متتبّع بـGit (`security:check` = `0`).
  4. عزل `num-iso` للأرقام الخالصة فقط (`tabular-nums` للتواريخ والنصوص العربية).
  5. **فصل السلطات الصارم:** المنسّق لا يعدّل كود المنتج ولا يكتب سكربتات اختبار ولا يدقّق لنفسه؛ التنفيذ حصرًا عبر `mirror-executor` بدفعات صغيرة، والتدقيق عبر `mirror-auditor` المستقل، والتوقف المحلي (`HARD STOP`) قبل أي `git push` أو عملية سحابية حية.

---

## 5. الأصول الحرجة (`Crown Jewels`)
1. **المصادقة والجلسات (`/auth/callback`, `session-manager.ts`, `proxy.ts`, `sw.js v5`):** تحويل نسبي `307` + `Cache-Control: no-store`، منع `Open Redirect`/`Host Header Injection`، `updateEmail`، منع `Zombie Session`، عدم الطرد أوفلاين، واستبعاد `/auth/*` و`/(ar|en)/auth` و`*.supabase.co`.
2. **محرك المزامنة واللقطات المجمّدة (`lib/db/sync.ts`, `sync-transport.ts`, `cloud-upload.ts`, `export-import.ts`):** سحب `sync_seq` بلا فقد (`LIMIT 500`)، ترتيب `++seq` السببي، `ignoreDuplicates: true` للقطات المغلقة، استيراد JSON سحابيًا أولًا (`P1-1`)، وحفظ `active_user_id` و`export_snapshots` في إعادة التعيين (`P1-2`).
3. **مستورد `v10/v11` (`lib/import/*`) وكيانات `v1.3` (`timer-sessions.ts`, `action-adjustments.ts`, `templates.ts`, `csv-export.ts`, `restore-drill.ts`):** ترتيب `logs` قبل `timer_sessions` في `outbox`، تحييد `CWE-1236` في CSV، وعزل تمرين الاستعادة.
4. **واجهات `ADR-20` السويسرية الهادئة:** نقاء طبقة العرض وحفظ جميع `data-testid` وتباين `≥ 4.5:1`.

---

## 6. شروط القبول المفتوحة لـ `v1.3 + v1.3.5` والإطلاق الإنتاجي
- [x] إغلاق `P1-1`, `P1-2`, `P2-1`, `P2-2` (`0006` محليًا), `P3-1` (`mirror-shell-v5`), `P3-2` (`sb_publishable_` guard)، وتغيير البريد (`§9.7`).
- [x] إنجاز `§8.2` المؤقّت + `§8.3` العادة المتعثّرة + `§5.10` القوالب + `§8.1` CSV بـBOM وتمرين الاستعادة المعزول + وثائق الإطلاق وجناح E2E `09`.
- [x] إنجاز **`Milestone v1.3.5` (`ADR-20` `Chunks 1 → 2` + التلميع `837f9af`)** واجتياز البوابة السداسية الكاملة (`typecheck` 0 · `lint` 0 · `security:check` 0 · `Vitest 140/140` · `build 30/30` نظيف · `Playwright 62/62` في تشغيل واحد نظيف).
- [x] فحص بصري حي مقارن بالصور الخمس (`ui-visual-qa` على `Gemini Helium High` = **`PASS ✅`** مع التحقق المباشر من لقطة `final_step_219.png` و`0` أخطاء Console/CSP/شبكة) ← إيقاف الخادم ← تدقيق مستقل نهائي (`mirror-auditor` على `Gemini Neon High` `e0755f75` = **`GO ✅ 9.6/10`** مع `0 P0 / 0 P1` وإغلاق `P2-1`/`P2-2`/`P3-1`/`P3-2`).
- [x] بإذن المستخدم: تطبيق `0006` على Supabase الحي (`Mirror`: `0` `auth_rls_initplan` و`0` `unindexed_foreign_keys`) + رفع `main` لـGitHub ونجاح CI (`#53250921645` على `postgres:16`) + النشر على Vercel (`https://mirror-rho-bice.vercel.app`) وإغلاق آخر 5% في متصفح عادي (Chrome/Edge نافذة عادية + متخفية: Magic Link PKCE + مزامنة حيّة بـ`0` أخطاء).

---

## 7. سجل التسليم (Handoff Log)
- **Phase 1 → v1.2 (`GO ✅` — مرفوعة حتى `a00e527` + CI `#53191866411` ✅ + Live Supabase `0001..0005` ✅):** موثّقة ومغلقة بالكامل.
- **Pre-v1.3 Independent Audit (`mirror-auditor` `31326a74`, `2027-01-01`):** `CONDITIONAL GO ⚠️` (`0 P0`, `P1-1`/`P1-2`/`P2-1`/`P2-2`/`P3-1`/`P3-2` أُدرجت وأُغلقت بالكامل في `v1.3`).
- **Milestone v1.3 — Advanced Tracking, Cloud Hardening & Launch Docs (`c72582c`, `2027-01-01`, LOCAL 6-GATE PASS ✅):**
  - `e24a70f` (`Chunk 1`): إغلاق `P1-1` و`P1-2` و`P2-1` و`P2-2` (`0006`) و`P3-2` + تغيير البريد (`§9.7`) (`118/118` Vitest).
  - `9fb0e6f` (`Chunk 2`): مؤقّت الأفعال الزمنية (`§8.2`) (`124/124` Vitest).
  - `065a3ed` (`Chunk 3`): سؤال العادة المتعثّرة (`§8.3` + `action_adjustments`) (`130/130` Vitest).
  - `5cdfd53` (`Chunk 4`): القوالب الشخصية (`§5.10`) + CSV بـ`UTF-8 BOM` وتحييد `CWE-1236` + تمرين الاستعادة المعزول (`§8.1`) (`137/137` Vitest).
  - `c72582c` (`Chunk 5`): `mirror-shell-v5` + `APP_VERSION` + جناح Playwright `09` (`62/62` Playwright) + `docs/{restore-drill,acceptance,deferred,DEPLOY}.md`.
- **Milestone v1.3.5 — Quiet Minimal Swiss-Obsidian UI/UX Overhaul (`ADR-20`, `2027-01-02`, `GO ✅` LOCAL GATE):**
  - `a87e1a6` (`Chunk 1`): توكنات `ADR-20` والغلاف النقي وشاشات `التقدّم` وتفاصيل الأسبوع والعوائق (`heroWeekDayBars`, `138/138` Vitest).
  - `1457534` (`Chunk 2`): شريط الأيام السبعة في `اليوم` (`weekStripDays`) والقوائم الموحّدة `divide-y` في `اليوم` و`العادات` و`الأهداف` و`الإعدادات` (`139/139` Vitest · `62/62` Playwright).
  - `e0d1ce6` + `fdd0732`: إغلاق جميع بنود `P1` الثمانية وبنود `P2` العشرة من جولة `ui-visual-qa` الأولى (خريطة الأيام، محاذاة `.num-iso`، `<bdi dir="ltr">`، أزرار هادئة، View Transitions، تعتيم الشريط السفلي، تثبيت E2E `#34`).
  - **Final Independent Audit (`mirror-auditor` `e0755f75`, `Gemini Neon High`, `2027-01-02`):** **`GO ✅` — `9.6 / 10`** (`0 P0`, `0 P1`, تأكيد سلامة `0006` وحماية `0001..0005` و`lib/calc/*` و`lib/db/*` و`WCAG 2.2 AA`).
  - `837f9af` (`Final Polish`): إغلاق `P2-1` (تسلسل `supersedes` في تعديل المؤقّت المتتالي + اختبار وحدة وتكامل `PGlite` بـ`0` تعارضات `sync_conflicts`)، `P3-1` (`--amber: #9a4408` في الفاتح)، `P3-2` (`<bdi dir="ltr" className="num-iso inline-block">` لـ`v10 / v11` و`(.json)` وزر استيراد هادئ ودمج `@media`) — البوابة السداسية الكاملة: `typecheck 0` · `lint 0/0` · `security:check 0/220` · `Vitest 140/140` · `build 30/30` · `Playwright 62/62` · `ui-visual-qa PASS ✅`.
- **Production Web Launch (`2027-01-02`, LIVE & VERIFIED ✅):**
  - **Live Supabase (`Mirror`, Postgres 17.12):** `0006_rls_initplan_and_fk_indexes` مطبّقة (`auth_rls_initplan: 0`, `unindexed_foreign_keys: 0`, `0` أخطاء أمان)، وCustom SMTP مفعّل.
  - **GitHub `origin/main` (`7700d86`) + CI `#53250921645`:** `PostgreSQL 16 Real Migrations` (`success`, `37s`) + `Typecheck, Lint, Tests, Security & Build` (`success`, `1m12s`).
  - **Vercel Production (`https://mirror-rho-bice.vercel.app`):** `READY` (`49s`)، ترويسات `CSP`/`DENY`/`nosniff`/`HSTS preload` + `mirror-shell-v5`، `0` أخطاء `get_runtime_errors`، وإثبات حي لدخول Magic Link PKCE ومزامنة نافذتين (`profiles`, `actions`, `action_targets`) بصفر أخطاء `4xx/5xx`.
