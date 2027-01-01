# وثيقة الربط الموحّدة — HANDOFF_SPEC.md

> آخر تحديث: 2027-01-02 | الإصدار المستهدف: **Milestone v1.3.5 — الهوية البصرية السويسرية الهادئة (`Quiet Minimal Swiss-Obsidian UI/UX Overhaul` — `ADR-20`)** | حالة الإصدار: **Phase 1–v1.2: GO ✅ (Pushed `a00e527` + CI `#53191866411` ✅ + Live Supabase `0001..0005` ✅) · v1.3 (`c72582c`): LOCAL 6-GATE PASS ✅ (`137/137` Vitest · `62/62` Playwright) · v1.3.5 (`ADR-20`): قيد التنفيذ الآن (`Chunks 1 → 2`) يتبعه `ui-visual-qa` ثم `mirror-auditor` قبل الإطلاق**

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

## 2. النطاق المكتمل (`Phase 1 → v1.3`) والمرحلة النشطة الحالية (`v1.3.5` ← الإطلاق)
1. **المكتمل والمُتحقّق منه محليًا بالكامل (`v1.3` — `e24a70f..c72582c`):**
   - إغلاق `P1-1` و`P1-2` و`P2-1` و`P2-2` (`0006` محليًا) و`P3-1` (`mirror-shell-v5`) و`P3-2` (`sb_publishable_` guard) + تغيير البريد الإلكتروني (`§9.7`).
   - مؤقّت الأفعال الزمنية (`§8.2`) + سؤال العادة المتعثّرة (`§8.3` + `action_adjustments`) + القوالب الشخصية (`§5.10`) + تصدير CSV المحصّن بـ`UTF-8 BOM` وتحييد `CWE-1236` + تمرين الاستعادة المعزول (`§8.1`) + وثائق الإطلاق وجناح E2E `09` (`137/137` Vitest · `62/62` Playwright · `0` مخالفات أمنية).
2. **المرحلة النشطة الآن — `Milestone v1.3.5` (`Quiet Minimal Swiss-Obsidian UI/UX Overhaul` — `ADR-20`):**
   - `Chunk 1`: توكنات السكون والحدود الشعرية (`globals.css`, `theme-init.js`, `theme-provider.tsx`, `layout.tsx`, `ui/*`) + الغلاف النقي ومؤشّر المؤقّت في `AppShell` + ترقية شاشات **`التقدّم`** (`2×2`، بطاقة النتيجة وأعمدة الأيام السبعة في `progress-view-models.ts`، خريطة الأيام المدمجة، جدول الـ8 أسابيع الطباعي، الانتظام، التفكيك والسلاسل، الأهداف، العوائق) و`تفاصيل الأسبوع`.
   - `Chunk 2`: شاشة **`اليوم`** (بطاقة الملخص + شريط الأيام السبعة التفاعلي في `view-models.ts` + الحاوية الموحّدة `divide-y` + تلميع المؤقّت والعادة المتعثّرة والسلبيات) + شاشة **`العادات`** (الحاوية الموحّدة) + شاشة **`الأهداف`** + `SettingsSheet` + البوابة السداسية الكاملة (`typecheck`, `lint`, `security:check`, `Vitest`, `build`, `Playwright 01..09`).
3. **بوابة الإطلاق التالية (بعد `v1.3.5` مباشرةً وقبل `v1.4 APK`):**
   - `ui-visual-qa` حي مقارن بالصور الخمس (`Gemini Helium High`) ← إيقاف الخادم ← `mirror-auditor` النهائي على `v1.3 + v1.3.5` (`Gemini Neon High` = `GO ✅`) ← بإذن المستخدم: تطبيق `0006` على `Mirror` Supabase + `git push origin main` ونجاح CI (`postgres:16`) + النشر على Vercel **وإغلاق آخر 5% في متصفح عادي (Chrome/Edge نافذة عادية + متخفية)** (Magic Link `/auth/callback` + `@supabase/ssr` ← الرفع الذرّي ← مزامنة نافذتين).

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
- [x] إنجاز `§8.2` المؤقّت + `§8.3` العادة المتعثّرة + `§5.10` القوالب + `§8.1` CSV بـBOM وتمرين الاستعادة المعزول + وثائق الإطلاق وجناح E2E `09` (`137/137` Vitest · `62/62` Playwright).
- [ ] إنجاز **`Milestone v1.3.5` (`ADR-20` `Chunks 1 → 2`)** واجتياز البوابة السداسية الكاملة (`typecheck` 0 · `lint` 0 · `security:check` 0 · `Vitest` 100% · `build` نظيف · `Playwright 01..09` 100%).
- [ ] فحص بصري حي مقارن بالصور الخمس (`ui-visual-qa` على `Gemini Helium High` = `PASS ✅`) ← إيقاف الخادم ← تدقيق مستقل نهائي (`mirror-auditor` على `Gemini Neon High` = `GO ✅` مع `0 P0 / 0 P1`).
- [ ] بإذن المستخدم: تطبيق `0006` على Supabase الحي (`Mirror`) + رفع `main` لـGitHub ونجاح CI (`postgres:16`) + النشر على Vercel وإغلاق آخر 5% في متصفح عادي (Chrome/Edge نافذة عادية + متخفية).

---

## 7. سجل التسليم (Handoff Log)
- **Phase 1 → v1.2 (`GO ✅` — مرفوعة حتى `a00e527` + CI `#53191866411` ✅ + Live Supabase `0001..0005` ✅):** موثّقة ومغلقة بالكامل.
- **Pre-v1.3 Independent Audit (`mirror-auditor` `31326a74`, `2027-01-01`):** `CONDITIONAL GO ⚠️` (`0 P0`, `P1-1`/`P1-2`/`P2-1`/`P2-2`/`P3-1`/`P3-2` أُدرجت وأُغلقت بالكامل في `v1.3`).
- **Milestone v1.3 — Advanced Tracking, Cloud Hardening & Launch Docs (`c72582c`, `2027-01-01`, LOCAL 6-GATE PASS ✅):**
  - `e24a70f` (`Chunk 1`): إغلاق `P1-1` و`P1-2` و`P2-1` و`P2-2` (`0006`) و`P3-2` + تغيير البريد (`§9.7`) (`118/118` Vitest).
  - `9fb0e6f` (`Chunk 2`): مؤقّت الأفعال الزمنية (`§8.2`) (`124/124` Vitest).
  - `065a3ed` (`Chunk 3`): سؤال العادة المتعثّرة (`§8.3` + `action_adjustments`) (`130/130` Vitest).
  - `5cdfd53` (`Chunk 4`): القوالب الشخصية (`§5.10`) + CSV بـ`UTF-8 BOM` وتحييد `CWE-1236` + تمرين الاستعادة المعزول (`§8.1`) (`137/137` Vitest).
  - `c72582c` (`Chunk 5`): `mirror-shell-v5` + `APP_VERSION 1.3.0` + جناح Playwright `09` (`62/62` Playwright) + `docs/{restore-drill,acceptance,deferred,DEPLOY}.md` (`security:check` `0/219`).
- **Milestone v1.3.5 — Quiet Minimal Swiss-Obsidian UI/UX Overhaul (`ADR-20`, `2027-01-02`, قيد التنفيذ):**
  - اعتمد المستخدم `ADR-20` وخطة `docs/prompts/phase-5.5-v1.3.5-quiet-minimal-ui.md` (دفعتان `Chunk 1 → Chunk 2` على `mirror-executor` `Gemini Helium XHigh` تليهما بوابة `ui-visual-qa` المقارنة بالصور الخمس ثم `mirror-auditor` النهائي).
