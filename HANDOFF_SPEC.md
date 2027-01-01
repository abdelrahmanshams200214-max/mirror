# وثيقة الربط الموحّدة — HANDOFF_SPEC.md

> آخر تحديث: 2027-01-01 | الإصدار المستهدف: **Milestone v1.3 — تحصين السحابة، المؤقّت، العادة المتعثّرة، القوالب الشخصية، CSV، تمرين الاستعادة، والإطلاق الإنتاجي** | حالة الإصدار: **Phase 1–v1.2: GO ✅ (Pushed `a00e527` + CI `#53191866411` ✅ + Live Supabase `0001..0005` ✅) · Pre-v1.3 Audit (`31326a74`): CONDITIONAL GO ⚠️ (`0 P0`, `2 P1` مدمجة في `v1.3 Chunk 1`) · بانتظار موافقة البدء بـ `v1.3 Chunk 1`**

## 0. خريطة التنسيق وتركيبة الموديلات المعتمدة (Model-Pinned Subagents)

| الدور | الوكيل / الموديل المعتمد | المسؤولية الحصرية |
| :--- | :--- | :--- |
| **المفكّر والمخطّط والمنسّق (Coordinator)** | الشات الرئيسي (**`Gemini Neon High`**) | المعمارية، حسم الـ`ADRs`، كتابة الخطط وبرومبتات الدفعات الصغيرة (`docs/prompts/`)، تحديث `HANDOFF_SPEC.md`، إطلاق الوكلاء ومراجعة ملخصات التسليم والـ`diff` المركّز، والجهة الوحيدة المصرّح لها بالرفع السحابي أو النشر بعد موافقة المستخدم. **لا يكتب كود منتج ولا سكربتات اختبار ولا يشغّل `Vitest`/`Playwright` بنفسه.** |
| **وكيل التنفيذ (`mirror-executor`)** | Subagent على **`Gemini Helium (XHigh)`** بدفعات صغيرة متسلسلة (`Chunks`) | تنفيذ دفعة مركّزة واحدة في كل استدعاء، كتابة الاختبارات، تشغيل بوابة التحقق المحلية، الالتزام محليًا، والتوقف المحلي الإلزامي (`HARD STOP`). |
| **وكيل الفحص البصري (`browser` — `ui-visual-qa`)** | Subagent متصفح حي على **`Gemini Helium (High)`** | معاينة حية للشاشات على `320/390×844` و`1280×800` بالوضعين الداكن والفاتح وباللغتين `AR RTL / EN LTR` وفحص الخط العربي وBiDi وWCAG. |
| **وكيل التدقيق المستقل (`mirror-auditor`)** | Subagent قراءة فقط على **`Gemini Neon (High)`** *(أو `Medium` للفروقات الصغيرة)* | تدقيق `git diff` الأمني والمنطقي والمعماري في المراحل الحرجة وبوابة الإطلاق دون تعديل أي ملف. |

**قواعد الحوكمة والتشغيل الملزمة (`Context & Safety Discipline`):**
- **انضباط السياق:** كل تعديل كود أو اختبار أو بوابة تحقق يُفوَّض 100% إلى `mirror-executor` بدفعات صغيرة متسلسلة؛ المنسّق يعتمد الخطة والبرومبت ويراجع ملخص التسليم والـ`diff` المركّز فقط.
- **قاعدة `.next` الحرجة:** يُوقَف أي خادم معاينة على المنفذ `3000` قبل أي `npm run build` أو تدقيق أو `Playwright`.
- **الاستئذان الصريح للأدوات الحساسة:** قبل استخدام أي أداة تصل لبيانات شخصية خارج `i:\Mirror` (مثل قراءة البريد عبر `gmail CLI`) يجب ذكر اسم الأداة صراحةً في سؤال الاستئذان قبل تشغيلها.
- **التوقف المحلي الإلزامي (`HARD STOP`):** لا `git push` ولا هجرة Supabase حية ولا نشر `Vercel` إلا بإذن مباشر من المستخدم.

**الوثائق المرجعية الملزمة داخل `i:\Mirror` (مرتّبة بالأسبقية — ADR-17):**
1. سجل القرارات المعمارية (`docs/decisions.md` — `ADR-01` إلى `ADR-19`).
2. المواصفة المرجعية (`docs/spec-ar-v1.15.md`).
3. خطة المراحل المتبقية الكاملة لـ `v1.3` والإطلاق الإنتاجي: **`docs/plans/2027-01-01-v1.3-and-launch-plan.md`**.
4. مواثيق الوكلاء الفرعيين المحدّثة (`ADR-19`): **`docs/coordination/subagent-charters.md`**.
5. خطة التنفيذ الشاملة الأصلية (`v1.0 → v1.3`): `docs/plans/2026-12-27-mirror-master-plan.md`.
6. المراجع المغلقة السابقة: `docs/prompts/phase-1-foundation.md` و`phase-2-v1.0-core.md` و`phase-3-v1.1-sync-auth.md` و`phase-3.5-v1.1.5-design-overhaul.md` و`phase-4-v1.2-progress-negatives.md`.
7. مرجع الترحيل وقائمة القبول: `docs/antigravity-handoff-v2.6.md` (`§4.1..§4.7`, `§9.1..§9.8`).
8. مرجع السلوك فقط (محفوظ محليًا ومستبعد بـ`.gitignore` — ممنوع تعديله أو حذفه): `docs/legacy-mvp/habits-11h.html`.

---

## 1. بطاقة المشروع (Project Card)
- **اسم المشروع وهدفه في سطرين:** **«مرآة – Mirror»**، تطبيق ويب ثنائي اللغة (عربي/إنجليزي) لتتبّع الالتزام بالأهداف والعادات اليومية بمبدأ **«مرآة لا مستشار»**: يربط الأفعال اليومية بالأهداف الطويلة ويشتق النسبة والمتبقي ومعدل الوصول والانتظام والسلاسل والنقاط من دفتر سجل إضافي صادق بلا حكم أو لوم أو نصيحة.
- **الجمهور المستهدف والمنصات:** مستخدم فردي يومي على الهاتف والحاسوب — **Web PWA متجاوب (Mobile-First + Desktop)** بمظهر ثنائي هادئ (داكن + فاتح) يعمل بلا اتصال ويزامن عبر أجهزته.
- **التقنيات والأدوات المعتمدة:** `Next.js 16.5.3` (App Router + `proxy.ts`) + `React 19.3.1` + `TypeScript 5.9.3 Strict` + `Tailwind CSS 4.3.5` + `next-intl 4.17.5` (`IBM Plex Sans Arabic` + `Inter` محليًا) + `Dexie 4.4.7` + `Supabase` (`@supabase/supabase-js`, `@supabase/ssr`) + `Zod 4.6.7` + `Vitest` + `fake-indexeddb` + `PGlite` + `Playwright`.
- **بيئة البناء والنشر:** مستودع GitHub العام **`abdelrahmanshams200214-max/mirror`** (محدّث حتى `a00e527` + `GitHub Actions CI` `#53191866411` أخضر على `postgres:16`) + مشروع Supabase الحي المعزول **`Mirror`** (`eu-west-2`, Postgres `17.12`, `0001..0005` مطبّقة) + `Vercel` (مرحلة الإطلاق).

---

## 2. النطاق المكتمل (`Phase 1 → v1.2` + الربط السحابي) والمرحلتان المتبقيتان
1. **المكتمل والمرفوع والمُتحقّق منه حيًّا (`a00e527` — `CI #53191866411` ✅):**
   - كامل التطبيق المحلي والسحابي لـ `v1.0 + v1.1 + v1.1.5 + v1.2` (5 تبويبات كاملة: اليوم، الأهداف، الفترة، العادات، التقدّم + خريطة الأيام + العوائق + العادات السلبية + المظهر الثنائي المضيء `ADR-19` + `<Select>` المخصّص + المصادقة + محرك المزامنة `sync_seq` + مستورد `v10/v11`).
   - تطبيق `0001..0005` حرفيًا على مشروع Supabase الحي **`Mirror`** (`eu-west-2`, Postgres `17.12`, `23/23` RLS مفعّل، `0` أخطاء `get_advisors security`)، واجتياز اختبارات عزل `anon` (`42501`) و`user_B` vs `user_A` و`upload_local_snapshot` و`import_user_snapshot` + `docs/checks.sql` بـ`0` فروق، و`POST /auth/v1/otp` (`200`) + مشغّل `0004`.
2. **المتبقي حتى الانتهاء الكامل (مرحلتان فقط وفق `docs/plans/2027-01-01-v1.3-and-launch-plan.md`):**
   - **المرحلة 1 المتبقية — Milestone `v1.3` (`5` دفعات صغيرة عبر `mirror-executor`):**
     - `Chunk 1`: إغلاق ملاحظات `mirror-auditor` (`P1-1` مزامنة استيراد JSON من الإعدادات، `P1-2` حفظ `active_user_id` و`export_snapshots` في إعادة التعيين وحظرها أوفلاين، `P2-1` استئناف تلقائي لـ`actions.paused_until`، `P2-2` هجرة إضافية جديدة `0006_rls_initplan_and_fk_indexes.sql`، `P3-2` حارس `sb_publishable_` في `security-check.mjs`).
     - `Chunk 2`: مؤقّت الأفعال الزمنية (`§8.2`).
     - `Chunk 3`: سؤال العادة المتعثّرة (`§8.3` + `action_adjustments`).
     - `Chunk 4`: القوالب الشخصية (`§5.10`) + تصدير CSV بـ`UTF-8 BOM` وتحييد `CWE-1236` وتمرين الاستعادة المعزول (`§8.1`).
     - `Chunk 5`: ترقية `sw.js` إلى `mirror-shell-v5` (`P3-1`) + `APP_VERSION = '1.3.0'` + جناح Playwright `09` + وثائق `docs/restore-drill.md` و`docs/acceptance.md` و`docs/deferred.md`.
   - **المرحلة 2 المتبقية — بوابة التدقيق النهائي والنشر الإنتاجي (`Launch Gate`):**
     - الفحص البصري الحي `ui-visual-qa` (`Gemini Helium High`) ← التدقيق المستقل النهائي `mirror-auditor` (`Gemini Neon High` = `GO ✅`) ← تطبيق `0006` على Supabase الحي والرفع إلى GitHub/CI بإذن المستخدم ← النشر على Vercel **وإغلاق آخر 5% من فجوة Supabase في متصفح عادي (Chrome/Edge نافذة عادية + متخفية)** لإثبات: `/auth/callback` + كوكيز `@supabase/ssr` ← الرفع الذرّي من الواجهة ← مزامنة نافذتين حيّتين بنفس الحساب.

---

## 3. خارج النطاق والمستبعدات القطعية (`§9`)
- **مستبعد نهائيًا (`§9`):** إشعارات (push/email/SMS)، ذكاء اصطناعي، مدير مهام/صندوق مهام، شاشة مراحل مستقلة، مشاركة اجتماعية، مكتبة قوالب عامة أو استيراد قوالب خارجية، تقويم، PDF، تحليلات سلوكية، ومستورد `habits-3` القديم (`§11.5 ب`).
- **ممنوع تعديل أي هجرة منشورة** داخل `supabase/migrations/0001..0005` (أي تحسين فهارس أو سياسات يُضاف في هجرة إضافية `0006` فقط بعد موافقة المستخدم).

---

## 4. المناطق المحمية والثوابت (Protected Zones & Non-Negotiables)
- **ملفات ومجلدات ممنوع تعديلها أو حذفها:**
  - `docs/spec-ar-v1.15.md` · `docs/antigravity-handoff-v2.6.md` · `docs/legacy-mvp/habits-11h.html` · `docs/decisions.md` · `docs/plans/2026-12-27-mirror-master-plan.md` · `docs/prompts/phase-1..4*.md` · `supabase/migrations/0001..0005`.
- **ثوابت هندسية وأمنية لا تُخترق (`AGENTS.md` + `ADR-18` + `ADR-19`):**
  1. صفر كلمات حكمية، صفر لون أحمر تحذيري، مظهر ثنائي هادئ مضيء بتباين `≥ 4.5:1`، خط `IBM Plex Sans Arabic` + `Inter` محليًا، صفر `<select>` أصلي أو `<svg>` يدوية.
  2. صفر عمليات حسابية في `app/` و`components/`، صفر `Math.min` في النقاط أو نسبة الهدف، صفر نصوص حرفية في JSX عدا `app/global-error.tsx`، صفر `eslint-disable`، صفر `dangerouslySetInnerHTML`/`eval`.
  3. صفر مفاتيح سرية أو روابط Supabase حقيقية أو `project_ref` أو `sb_publishable_` في أي ملف متتبّع بـGit (`security:check` = `0`).
  4. عزل `num-iso` للأرقام الخالصة فقط (`tabular-nums` للتواريخ والنصوص العربية).
  5. **فصل السلطات الصارم:** المنسّق لا يعدّل كود المنتج ولا يكتب سكربتات اختبار ولا يدقّق لنفسه؛ التنفيذ حصرًا عبر `mirror-executor` بدفعات صغيرة، والتدقيق عبر `mirror-auditor` المستقل، والتوقف المحلي (`HARD STOP`) قبل أي `git push` أو عملية سحابية حية.

---

## 5. الأصول الحرجة (`Crown Jewels`)
1. **المصادقة والجلسات (`/auth/callback`, `session-manager.ts`, `proxy.ts`, `sw.js`):** تحويل نسبي `307` + `Cache-Control: no-store`، منع `Open Redirect`/`Host Header Injection`، منع `Zombie Session`، عدم الطرد أوفلاين، واستبعاد `/auth/*` و`/(ar|en)/auth` و`*.supabase.co` من `sw.js`.
2. **محرك المزامنة واللقطات المجمّدة (`lib/db/sync.ts`, `sync-transport.ts`, `cloud-upload.ts`, `frozen-snapshots.ts`):** سحب `sync_seq` بلا فقد (`LIMIT 500`)، ترتيب `++seq` السببي، `ignoreDuplicates: true` بالمفاتيح الطبيعية للجداول المجمّدة، عدم تكرار `log_correction` عبر `p_client_mutation_id`، ومزامنة الاستيراد وإعادة التعيين سحابيًا (`P1-1`/`P1-2` في `v1.3 Chunk 1`).
3. **مستورد `v10/v11` (`lib/import/*`):** معامل الثواني (`3600`/`60`)، بوابة فرق الصفر الخام، معالجة `ADR-02` للـ`notes`، الحماية ضد Prototype Pollution و`10MB/50k`، وبصمة منع الازدواج.
4. **التقدّم وخريطة الأيام والسلبيات (`lib/data/progress-view-models.ts`, `heatmap.ts`, `negatives-view-models.ts`) وكيانات `v1.3` (`timer_sessions`, `action_adjustments`, `templates`, `export_snapshots`):** نقاء الحساب 100%، ترتيب FK في `outbox`، وتحييد `CWE-1236` في CSV.

---

## 6. شروط القبول المفتوحة لـ Milestone v1.3 والإطلاق الإنتاجي
- [ ] إغلاق `P1-1`, `P1-2`, `P2-1`, `P2-2` (`0006` إضافية), `P3-1` (`mirror-shell-v5`), `P3-2` (`sb_publishable_` guard).
- [ ] إنجاز `§8.2` المؤقّت + `§8.3` العادة المتعثّرة + `§5.10` القوالب الشخصية + `§8.1` CSV بـBOM وتمرين الاستعادة المعزول + وثائق `docs/restore-drill.md` و`docs/acceptance.md` و`docs/deferred.md`.
- [ ] اجتياز البوابة السداسية الكاملة (`typecheck` 0 · `lint` 0 · `security:check` 0 · `Vitest` 100% شاملة `0001..0006` · `build` نظيف · `Playwright` `01..09` 100%).
- [ ] فحص بصري حي `ui-visual-qa` (`Gemini Helium High` = `PASS ✅`) + تدقيق مستقل نهائي `mirror-auditor` (`Gemini Neon High` = `GO ✅` مع `0 P0 / 0 P1`).
- [ ] تطبيق `0006` على Supabase الحي (`0` تحذيرات `auth_rls_initplan` و`unindexed_foreign_keys`) + رفع `main` لـGitHub ونجاح CI (`app` + `postgres:16`).
- [ ] **إغلاق آخر 5% من فجوة Supabase في متصفح عادي (Chrome/Edge نافذة عادية + متخفية على `127.0.0.1:3000` أو Vercel Preview عبر HTTPS):** إتمام Magic Link (`/auth/callback` + كوكيز `@supabase/ssr`) ← الرفع الذرّي من الواجهة ← مزامنة نافذتين حيّتين بنفس الحساب ← النشر الإنتاجي الرسمي على Vercel.

---

## 7. سجل التسليم (Handoff Log)
- **Phase 1 — Foundation (`GO ✅`):** مغلقة ومُتحقّق منها حتى `65b55d7`.
- **Milestone v1.0 — Core Local Product (`GO ✅` — مرفوعة):** الالتزامات `602cfc6..79d4cf8` (`73/73` Vitest · `46/46` Playwright).
- **Milestone v1.1 — Auth, Sync Engine, `v10/v11` Migration & Calm Light Theme (`GO ✅` — مرفوعة):** الالتزامات `d7c5ba0..818013e` (`ADR-18` · `88/88` Vitest · `49/49` Playwright).
- **Milestone v1.1.5 — Luminous Tech Design & Arabic Typography (`GO ✅` — مرفوعة):** الالتزامات `b8a07a3..b227450` (`ADR-19` · `IBM Plex Sans Arabic` + `lucide-react` + `shadcn/ui` · `50/50` Playwright + فحص بصري `ui-visual-qa`).
- **Milestone v1.2 — Progress, Frozen Snapshots, Heatmap, Obstacles, Negatives & Custom `<Select>` (`GO ✅` — مرفوعة):** الالتزامات `bd5f864..a00e527` (`113/113` Vitest · `57/57` Playwright · تدقيق `mirror-auditor` = `9.8/10 GO ✅` · فحص بصري `ui-visual-qa` = `PASS ✅`).
- **إغلاق فجوة Supabase الحي والرفع على GitHub والتدقيق التمهيدي لـ `v1.3` (`2fa2f3d5`, `2027-01-01`):**
  - **الربط الحي مع Supabase (`Mirror` · `eu-west-2` · Postgres `17.12`):** طُبّقت الهجرات `0001..0005` حرفيًا (`23/23` جدول مفعّل RLS، `0` أخطاء `get_advisors security`)، ضُبط `.env.local` بالمفتاح العام فقط (`security:check` = `0` من `200` ملف)، وأثبتت الفحوصات الحية رفض `anon` (`23/23` جدول و`4/4` RPCs برمز `42501`)، ونجاح `17/17` اختبار معاملة وعزل RLS بين مستخدمَين (`0` صفوف متسرّبة) وتطابق مخرج محلّل `v11` الفعلي مع `import_user_snapshot` و`docs/checks.sql` بـ`0` فروق، ونجاح `POST /auth/v1/otp` (`200`) ومشغّل `0004` (مع تثبيت إغلاق آخر 5% — تبادل PKCE ومزامنة نافذتين في متصفح عادي خارج قيد `webview` — كبند إلزامي قبل الإغلاق النهائي).
  - **الرفع على GitHub وتأكيد CI:** رُفعت `23` التزامًا (`79d4cf8..a00e527`) إلى `origin/main` واجتازت **GitHub Actions CI** (`Run #53191866411`) بنجاح كامل (`app`: `success` · `db-migrations` على `postgres:16`: `success`).
  - **جولة التدقيق التمهيدي لـ `v1.3` (`mirror-auditor` `31326a74` على `Gemini Neon High`):** أصدرت **`CONDITIONAL GO ⚠️`** (`0 P0`، وكشفت `P1-1` استيراد JSON من الإعدادات في الوضع السحابي، `P1-2` حفظ `active_user_id` وحظر الأوفلاين عند إعادة التعيين، `P2-1` الاستئناف التلقائي لـ`actions.paused_until`، `P2-2` هجرة `0006` لتحذيرات الأداء، `P3-1` و`P3-2`).
  - **التخطيط والحوكمة (`2fa2f3d5`):** صيغت خطة المراحل المتبقية الكاملة في `docs/plans/2027-01-01-v1.3-and-launch-plan.md` وتُحدّث تركيبة النماذج والانضباط السياقي هنا قبل بدء `v1.3 Chunk 1` بموافقة المستخدم.
