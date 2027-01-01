# وثيقة الربط الموحّدة — HANDOFF_SPEC.md

> آخر تحديث: 2027-01-01 | الإصدار المستهدف: **Milestone v1.2 — التقدّم واللقطات المجمّدة وخريطة الأيام والعوائق والعادات السلبية والقوائم المنسدلة المخصّصة** | حالة الإصدار: **Phase 1: GO ✅ · v1.0: GO ✅ (Pushed) · v1.1: GO ✅ (Local) · v1.1.5: GO ✅ (Local) · v1.2: GO ✅ (LOCAL GATE — Ready for Push Approval)**

## 0. خريطة التنسيق وتركيبة الموديلات المعتمدة (Model-Pinned Subagents)

| الدور | الوكيل / الموديل المعتمد | المسؤولية الحصرية |
| :--- | :--- | :--- |
| **المفكّر والمخطّط والمنسّق (Coordinator)** | الشات الرئيسي (`Gemini Carbon Medium/High`) | المعمارية، حسم القرارات (`docs/decisions.md` — `ADR-01..ADR-19`)، كتابة الخطط وبرومبتات الدفعات الصغيرة (`docs/prompts/`)، تحديث `HANDOFF_SPEC.md`، إطلاق الوكلاء ومراجعة الـ`diff`، والجهة الوحيدة المصرّح لها بالرفع السحابي بعد موافقة المستخدم. |
| **وكيل التنفيذ (`mirror-executor`)** | Subagent على **`Gemini Helium (XHigh)`** بدفعات صغيرة متسلسلة | تنفيذ دفعة مركّزة واحدة في كل استدعاء (سياق خفيف + دقة عالية + توكن أقل)، تشغيل بوابة التحقق، والتوقف المحلي الإلزامي (`HARD STOP`). |
| **وكيل التدقيق المستقل (`mirror-auditor`)** | Subagent قراءة فقط على **`Gemini Neon (High)`** *(أو `Medium` للتدقيق السريع)* | تدقيق `git diff` الأمني والمنطقي في المراحل الحرجة (`v1.3` أو تعديلات الأمان والبيانات). |
| **وكيل الفحص البصري (`browser` — `ui-visual-qa`)** | Subagent متصفح حي على **`Gemini Helium (High)`** | معاينة حية للشاشات على `390×844` و`1280×800` بالوضعين الداكن والفاتح وباللغتين `AR RTL / EN LTR` وفحص الخط العربي والإطارات. |

**الوثائق المرجعية الملزمة داخل `i:\Mirror` (مرتّبة بالأسبقية — ADR-17):**
1. سجل القرارات المعمارية (`docs/decisions.md` — `ADR-01` إلى `ADR-19`): له الأسبقية الحاسمة في **البنود المحسومة فيه صراحةً** كتصحيح معتمد للتعارضات والثغرات.
2. المواصفة المرجعية (`docs/spec-ar-v1.15.md`): المرجع الأعلى في كل قاعدة سلوكية وحسابية عدا ما صحّحته `decisions.md`.
3. البرومبت التقني التنفيذي المقفل للمرحلة الحالية: **`docs/prompts/phase-4-v1.2-progress-negatives.md`** (Milestone `v1.2` — 4 دفعات متسلسلة `Chunks 1 → 4` على `Gemini Helium XHigh`).
4. خطة التنفيذ الشاملة (المنهجية أ — `v1.0 → v1.3`): `docs/plans/2026-12-27-mirror-master-plan.md`
5. المراجع المغلقة السابقة: `docs/prompts/phase-1-foundation.md` و`docs/prompts/phase-2-v1.0-core.md` و`docs/prompts/phase-3-v1.1-sync-auth.md` و`docs/prompts/phase-3.5-v1.1.5-design-overhaul.md`
6. مرجع الترحيل السابق: `docs/antigravity-handoff-v2.6.md` (`§4.1..§4.7`)
7. مرجع السلوك واللغة البصرية فقط (محفوظ محليًا ومستبعد بـ`.gitignore` — ممنوع تعديله أو حذفه): `docs/legacy-mvp/habits-11h.html`

---

## 1. بطاقة المشروع (Project Card)
- **اسم المشروع وهدفه في سطرين:** **«مرآة – Mirror»**، تطبيق ويب ثنائي اللغة (عربي/إنجليزي) لتتبّع الالتزام بالأهداف والعادات اليومية بمبدأ **«مرآة لا مستشار»**: يربط الأفعال اليومية بالأهداف الطويلة ويشتق النسبة والمتبقي ومعدل الوصول والانتظام والسلاسل والنقاط من دفتر سجل إضافي صادق بلا حكم أو لوم أو نصيحة.
- **الجمهور المستهدف والمنصات:** مستخدم فردي يومي على الهاتف والحاسوب — **Web PWA متجاوب (Mobile-First + Desktop)** بمظهر ثنائي هادئ (داكن + فاتح) يعمل بلا اتصال ويزامن عبر أجهزته.
- **التقنيات والأدوات المعتمدة:** `Next.js 16.5.3` (App Router + `proxy.ts`) + `React 19.3.1` + `TypeScript 5.9.3 Strict` + `Tailwind CSS 4.3.5` + `next-intl 4.17.5` (AR RTL / EN LTR + خطوط محلية مدمجة) + `Dexie 4.4.7` + `Supabase` (`@supabase/supabase-js`, `@supabase/ssr`) + `Zod 4.6.7` + `Vitest` + `fake-indexeddb` + `PGlite` + `Playwright`.
- **بيئة البناء والنشر:** مستودع GitHub العام **`abdelrahmanshams200214-max/mirror`** (مرفوع ومفعّل عليه `GitHub Actions CI`) + `Vercel` + `Supabase` (الرفع والتطبيق السحابي محجوز للمنسّق بعد تدقيق `mirror-auditor` وموافقة المستخدم).

---

## 2. النطاق المعتمد لهذا الإصدار (In-Scope — Milestone v1.1 + ADR-18 ONLY)
> **التفاصيل التقنية الكاملة ومسارات الملفات ومعايير الاختبار في `docs/prompts/phase-3-v1.1-sync-auth.md`.**

1. **الثيم الفاتح الهادئ (`ADR-18` — `dark` / `light` / `system`):**
   - إضافة توكنات `html[data-theme="light"]` في `app/globals.css` بتباين `≥ 4.5:1` وصفر ألوان حمراء، وملف منع الوميض الساكن `public/theme-init.js` (مُخزّن في `public/sw.js` وبلا `dangerouslySetInnerHTML`)، ومزوّد المظهر مع زر التبديل السريع في الرأس والخيار الثلاثي في `SettingsSheet` وتحديث `theme-color`.
2. **المصادقة الاختيارية برابط البريد (`Magic Link` — `§6 Step 5`, `§11.3`):**
   - مسار `app/auth/callback/route.ts` (مستبعد صراحةً من `proxy.ts` ومن `public/sw.js` مع حماية ضد `Open Redirect`) + صفحة `app/[locale]/auth/page.tsx` (بلا كلمة مرور، مهلة إعادة إرسال 60 ثانية، تراجع هادئ عند غياب متغيرات Supabase أو انقطاع الشبكة).
   - بطاقة الحساب غير المعترضة أسفل شاشة اليوم بعد أول تسجيل (`§6 الخطوة 5`: التذكير في الفتحة التالية ثم أسبوعيًا عند اختيار «لاحقًا»، ولا تحجب أي وظيفة).
   - مدير الجلسة (`lib/auth/session-manager.ts`): تجديد التوكن بطلب وحيد (`Single-Flight Refresh`) ومنع طرد المستخدم عند انقطاع الإنترنت ومنع الجلسة الشبحية (`Zombie Session`) عند `401/403`، وقسم الحساب الكامل في `SettingsSheet`.
3. **الرفع الأولي الذرّي (`upload_local_snapshot` — `ADR-06`, `ADR-12`, `ADR-16 #3`):**
   - نقل بيانات `LOCAL_USER_ID` المحلية إلى حساب المستخدم داخل معاملة خادمية واحدة عبر `rpc('upload_local_snapshot')` بمؤشر تقدّم واضح، ثم تحويل ملكية صفوف Dexie المحلية إلى `auth.uid()` وتفريغ `outbox` المحلي السابق وإجراء سحب أولي بـ`sync_seq`.
4. **محرك المزامنة الأوفلاين (`lib/db/sync.ts` — `§11.4`, `ADR-04`, `ADR-12`, `ADR-16`):**
   - تفريغ طابور `outbox` بترتيب `++seq` السببي (`upsert`, `soft_delete` كتومبستون، و`rpc_log_correction` عبر `rpc('log_correction')` حصرًا لا `INSERT` مباشر)، ثم سحب الفروقات بصفحات `500` عبر `sync_seq > cursor` لكل جدول، مع محفّزات الفتح و`visibilitychange` و`online` وdebounce ثانيتين و5 دقائق نشطة فقط، وحل التعارضات وعرضها في `SettingsSheet`، وزر «زامن الآن» وزر «تحميل البيانات من الخادم».
5. **مستورد `v10 / v11` الذرّي وتقرير التحقق السداسي (`lib/import/`, `/[locale]/import`, `docs/checks.sql` — `§11.5`, `ADR-02`, `ADR-05 #5`):**
   - تحويل كل حقول `v10/v11` بخريطة معرّفات `oldId → uuid`، وتحويل المدة الشرطي (`u_hour × 3600`, `u_minute × 60`، ورفض الوحدة غير المعروفة مع `duration`)، ومعالجة ملاحظات الأيام اليتيمة وفق `ADR-02`، وإكمال لقطات الأسابيع الناقصة، وبصمة منع تكرار الاستيراد، ومحرك التحقق ذو المستويات الستة (شاملًا بوابة فرق الصفر للمجاميع الخام)، وتقرير ترحيل قابل للتنزيل، وملف `docs/checks.sql`.

---

## 3. خارج النطاق (Out-of-Scope — ممنوع إضافته في Milestone v1.1)
- **تبويب `التقدّم` (الداشبورد)، خريطة الأيام، جدول الـ8 أسابيع، شاشة العوائق التفصيلية، وواجهة العادات السلبية:** ← مؤجلة إلى `v1.2` (البرومبت #4). **ممنوع إظهار تبويب `التقدّم` في شريط التنقل خلال `v1.1`.**
- **مؤقّت المدة (`§8.2`)، سؤال العادة المتعثّرة (`§8.3`)، القوالب الشخصية (`§5.10`)، وتصدير CSV:** ← مؤجلة إلى `v1.3` (البرومبت #5).
- **مستورد `habits-3` القديم (`habits-tracker-v1`):** مؤجّل وفق `§11.5 ب`.
- **المستبعدات الدائمة (`§9`)** وأي تعديل على هجرات `supabase/migrations/0001..0005` المنشورة.

---

## 4. المناطق المحمية والثوابت (Protected Zones & Non-Negotiables)
- **ملفات ومجلدات ممنوع تعديلها أو حذفها:**
  - `docs/spec-ar-v1.15.md` · `docs/antigravity-handoff-v2.6.md` · `docs/legacy-mvp/habits-11h.html` · `docs/decisions.md` · `docs/plans/2026-12-27-mirror-master-plan.md` · `docs/prompts/phase-1-foundation.md` · `docs/prompts/phase-2-v1.0-core.md` · `docs/prompts/phase-3-v1.1-sync-auth.md` · `supabase/migrations/0001..0005`.
- **ثوابت هندسية وأمنية لا تُخترق (`AGENTS.md` + `ADR-18`):**
  1. صفر كلمات حكمية، صفر لون أحمر تحذيري، تباين `≥ 4.5:1` في **الوضعين الداكن والفاتح**.
  2. صفر عمليات حسابية في `app/` و`components/`، صفر نصوص حرفية في JSX عدا `app/global-error.tsx`، صفر `eslint-disable`، صفر `dangerouslySetInnerHTML`/`eval`.
  3. صفر مفاتيح سرية أو روابط Supabase حقيقية في أي ملف متتبّع بـGit (`security:check` = `0`).
  4. حماية `app/auth/callback/route.ts` ضد `Open Redirect` واستبعاده صراحةً من `public/sw.js` و`proxy.ts`.
  5. التوقف المحلي (`HARD STOP`): ممنوع `git push` أو لمس Supabase حي قبل تدقيق `mirror-auditor` وموافقة المستخدم.

---

## 5. الأصول الحرجة للتدقيق في جولة `mirror-auditor` (`v1.1 Crown Jewels`)
1. **المصادقة والجلسات (`/auth/callback`, `session-manager.ts`, `proxy.ts`):** منع `Open Redirect`، منع تسريب التوكنات، منع الـ `Zombie Session`، عدم طرد المستخدم أوفلاين، وعدم تخزين `/auth/*` أو `*.supabase.co` في `sw.js`.
2. **محرك المزامنة (`lib/db/sync.ts`, `cloud-upload.ts`):** عدم فقدان الصفوف المتساوية التوقيت عبر `sync_seq` (`LIMIT 500`)، ترتيب `++seq` السببي، عدم تكرار `log_correction` عبر `p_client_mutation_id`، حفظ التعارض في `sync_conflicts`، عدم مسح بيانات محلية عند فشل الرفع الأولي.
3. **مستورد `v10/v11` (`lib/import/*`):** معامل الثواني (`3600` / `60` ورفض الوحدة المجهولة مع `duration`)، بوابة فرق الصفر الخام، معالجة `ADR-02` للـ`notes`، الحماية ضد Prototype Pollution و`10MB/50k`، بصمة منع الازدواج، والاتساق مع `0005_atomic_sync_and_import_rpcs.sql`.
4. **الثيم الفاتح (`ADR-18`):** تباين `WCAG 2.2 AA ≥ 4.5:1`، منع الوميض بلا `dangerouslySetInnerHTML`، وصفر أخطاء CSP أو ألوان حمراء.

---

## 6. شروط القبول قبل إغلاق Milestone v1.1 (Definition of Done — v1.1)
- [x] `npm run typecheck` (`0`) · `npm run lint` (`0` أخطاء، `0` تحذيرات، `0` `eslint-disable`) · `npm run security:check` (`172` ملفًا، `0` مخالفات، تطابق `i18n` `100%`) · `npm run build` (`26/26` مسارًا، `0` تحذيرات).
- [x] `npm test` (`88/88` اختبارًا عبر `14` ملف Vitest — `100%` نجاح) يشمل كل اختبارات Phase 1 و`v1.0` **بالإضافة إلى**:
  - `tests/integration/sync-engine.test.ts` (`5/5`: عميلان متزامنان، 10 كتابات أوفلاين → مزامنة، سحب `650` صفًا متساوي التوقيت على دفعتين `500 + 150` بلا فقد، تومبستون، تصحيحان متزامنان عبر `rpc_log_correction` ينتجان `sync_conflicts` مع عدم تكرار `p_client_mutation_id`، وفشل رفع أولي بلا ضياع).
  - `tests/unit/v11-importer.test.ts` (`6/6`: تحويل `u_hour × 3600` و`u_minute × 60`، رفض وحدة مجهولة مع `duration`، ملاحظات `ADR-02` اليتيمة، `other` بلا ملاحظة، `tired → fatigue`، إكمال لقطة أسبوع ناقصة، بوابة فرق الصفر الخام، بصمة منع الازدواج مقابل `v10 → v11`، وإثبات الحتمية المستوى 6).
  - `tests/unit/theme-and-auth.test.ts` (`4/4`: تفضيلات `dark/light/system`، حماية `Open Redirect` في `/auth/callback`، دورة تأجيل بطاقة الحساب `§6 الخطوة 5`، ومنع طرد المستخدم أوفلاين و`Zombie Session` في `session-manager`).
- [x] `npm run test:e2e` (`49/49` اختبار Playwright إنتاجي): اجتياز كل اختبارات `v1.0` الـ46 (شاملًا `PWA Offline Reload` على `mirror-shell-v2`) + اختبارات `v1.1` الجديدة الـ3 (`07-v1.1-theme-auth-import.spec.ts`: تبديل المظهر وثباته وفحص الوضعين الداكن والفاتح على `390×844` و`1280×800` باللغتين، صفحة `/auth` وحماية `/auth/callback` وبطاقة الحساب بعد أول تسجيل، ومسار `/import` كاملًا بملف `v11` حقيقي + التقرير السداسي + رفض التكرار + مسار الحقل الخاطئ).
- [x] تدقيق أمني ومنطقي عميق من المنسّق على كامل `git diff` لـ `v1.1` (صفر `P0` وصفر `P1` مع تحصين إضافي لـ `/auth/callback` بإعادة توجيه نسبي + `Cache-Control: no-store` منعًا لـ `Host Header Injection`) — مع إمكانية تشغيل جولة ثانية عبر `mirror-auditor` بعد تجدّد حصة الوكلاء الفرعيين قبل الرفع إن رغب المستخدم.
- [x] جميع الملفات المحمية لم تُمس (سوى إضافة `docs/checks.sql` المخطّطة)، `git status --short` فارغ، والتوقف محليًا قبل أي `git push` أو لمس Supabase حي.

---

## 7. سجل التسليم (Handoff Log)
- **Phase 1 — Foundation (`GO ✅`):** مغلقة ومُتحقّق منها حتى `65b55d7`.
- **Milestone v1.0 — Core Local Product (`GO ✅` — مرفوعة على GitHub `abdelrahmanshams200214-max/mirror`):** أُنجزت في الالتزامات `602cfc6..79d4cf8` (بما فيها تلميع `RTL BiDi` في `bea26b6` و`73/73` Vitest و`46/46` Playwright إنتاجي)، وتم رفع `main` إلى المستودع العام `mirror` بعزل كامل لاعتمادات المستودع (`i:\Mirror\.git\config` فقط).
- **Milestone v1.1 — Auth, Sync Engine, `v10/v11` Migration & Calm Light Theme (المرحلة النشطة الحالية):**
  - **المخطط (`91ed77e4`, `2027-01-01`):** اعتمد `ADR-18` (الثيم الفاتح الهادئ) وأصدر البرومبت المقفل `docs/prompts/phase-3-v1.1-sync-auth.md` وفتح التنفيذ لوكيل `mirror-executor` محليًا، يتبعه تدقيق إلزامي من `mirror-auditor` على الفروقات.
  - **المنفّذ (`mirror-executor` — `0b73a53b` و`ebb9a2db`, `2027-01-01`):** أنجز كامل كود `v1.1` + `ADR-18` عبر 4 التزامات نظيفة (`c145a17` الثيم الفاتح الهادئ و`theme-init.js` · `0c3139d` المصادقة و`session-manager` وبطاقة الحساب · `27a0d26` الرفع الذرّي ومحرك `sync_seq` وواجهة التعارضات · `561e454` مستورد `v10/v11` والتحقق السداسي و`docs/checks.sql`) وكتب ملفات الاختبار الأربعة الجديدة قبل توقف الحصة.
  - **التحقق والتدقيق الأمني (المنسّق `91ed77e4`, `2027-01-01`):** راجع المنسّق كامل `git diff` للملفات الحرجة (صفر `P0`/`P1`، صفر `eslint-disable`، صفر لمس للملفات المحمية)، وحصّن `app/auth/callback/route.ts` بإعادة توجيه نسبي + `Cache-Control: no-store` منعًا لـ `Host Header Injection`، وأتمّ التحقق الشامل (`typecheck` 0 · `lint` 0 · `security:check` 172 ملفًا 0 مخالفات · `Vitest` `88/88` · `build` 26/26 مسارًا · `Playwright` `49/49`). **الحكم المحلي لـ Milestone v1.1: `GO ✅`**.
- **Milestone v1.1.5 — قفزة التصميم التقني اللامع والطباعة العربية (`ADR-19` — المرحلة النشطة الحالية):**
  - **المخطط (`91ed77e4`, `2027-01-01`):** اعتمد تركيبة الموديلات (`Helium XHigh` للتنفيذ بدفعات صغيرة، `Neon High` للتدقيق، `Helium High` لـ`ui-visual-qa`) وثبّت `ADR-19` (`IBM Plex Sans Arabic` + `lucide-react` + بدائيات `shadcn/ui` + لمسات `Magic UI` + الأخضر الزمردي اللامع `#10b981`/`#34d399` + منع خروج النصوص العربية عن إطاراتها) وأصدر `docs/prompts/phase-3.5-v1.1.5-design-overhaul.md` في 3 دفعات (`Chunks A → B → C`).
  - **المنفّذ (`mirror-executor` على `Gemini Helium (XHigh)`):** أتمّ كامل **Milestone v1.1.5 (`ADR-19`)** عبر الدفعات الثلاث (`d1b7c5c` الدفعة A: الحزم و`IBM Plex Sans Arabic` وبدائيات `ui/` و`AppShell`/`SettingsSheet`/`Onboarding` و`mirror-shell-v3` · `4a59c26` الدفعة B: شاشات `Today` و`Goals` · `0373501` الدفعة C: ترقية `Periods`/`PeriodForm`/`Habits`/`HabitForm`/`Auth`/`Import` مع `ShineBorder` خفيف على بطاقة `Auth` وصفر `<svg>` يدوية) وتحديث اختبارات `Playwright` (`ADR-19` الداكن والفاتح) وإضافة الاختبار **#50** (`RTL Arabic Text Containment & IBM Plex Sans Arabic Audit` على 6 شاشات بمقاسي `320×568` و`390×844` في الوضعين الفاتح والداكن) واجتياز البوابة السداسية الكاملة: `typecheck` `0` · `lint` `0` أخطاء/`0` تحذيرات/`0` `eslint-disable` · `security:check` `179` ملفًا/`0` مخالفات/تطابق `i18n` `100%` · `Vitest` `88/88` عبر `14` ملفًا · `build` `26/26` مسارًا · `Playwright` **`50/50`** (شاملًا `PWA Offline Reload` على `mirror-shell-v3` واختبار `#50`). التوقف المحلي (`HARD STOP`) بلا `git push`.
  - **الفحص البصري (`browser` على `Gemini Helium (High)` — `d867c8ad`, `2027-01-01`):** نفّذ مراجعة `ui-visual-qa` حيّة على `390×844` و`1280×800` في الوضعين الداكن والفاتح (`AR RTL / EN LTR`)؛ النتيجة **`0 P0`** مع 5 تلميعات `P1` أُغلقت بالكامل في الالتزام `1a85751` (وإصلاح تداخل زر RTL في `b227450`). **الحكم المحلي لـ `v1.1.5`: `GO ✅`.**
- **Milestone v1.2 — التقدّم، اللقطات المجمّدة، خريطة الأيام، العوائق، العادات السلبية، والقوائم المنسدلة المخصّصة (`GO ✅` محليًا — جاهز للموافقة على الرفع):**
  - **المخطط (`91ed77e4`, `2027-01-01`):** اعتمد خطة `v1.2` مع المستخدم (القوائم المنسدلة المخصّصة المضيئة + معاينة يوم الخريطة و`/today?date=...` + أيقونة `Lock` دقيقة `12px` للأسابيع المغلقة فقط، مع استبعاد الرسم المصغّر فوق جدول الـ8 أسابيع و`NumberTicker`) وأصدر `docs/prompts/phase-4-v1.2-progress-negatives.md` في 4 دفعات متسلسلة.
  - **المنفّذ (`mirror-executor` على `Gemini Helium (XHigh)`):** أتمّ الدفعات الأربع في التزامات محلية نظيفة (`bd5f864` الدفعة 1: `<Select>` المخصّص عبر كل القوائم الـ18 + إصلاح `النشطة` + إغلاق `P2` الخمسة + `ensureClosedWeekSnapshots` · `8b4f50f` الدفعة 2: تفعيل تبويب `التقدّم` + `/progress/week/[start]` · `e1a5906` الدفعة 3: خريطة أيام الفترة الحتمية + `?date=` في اليوم + `/progress/obstacles` · `0c3b05a` الدفعة 4: العادات السلبية في اليوم والعادات + `mirror-shell-v4` + جناح `Playwright 08`).
  - **التدقيق المستقل الشامل (`mirror-auditor` على `Gemini Neon High` — `aa16cd69`) + الفحص البصري الحي (`browser` على `Gemini Helium High` — `be0212f2`):** كشف المدقّق بند `P1-1` حقيقي (تعارض `23505` وتكرار Dexie عند تجميد نفس الأسبوع المغلق على جهازين) و`P2-1` (انقلاب `<Select>` للأعلى) و`P3-1` (استثناء `/ar/auth` و`/en/auth` في `sw.js`)، وكشف المتصفح بند `P1-2` (عكس BiDi العربي بسبب `num-iso` فوق نصوص وتواريخ عربية). أُغلقت كل البنود في حزمة واحدة (`c2c46f4` على `Gemini Helium XHigh`) مع اجتياز البوابة السداسية الكاملة (`typecheck` 0 · `lint` 0 · `security:check` 0 / `199` ملفًا · `Vitest` `18/18` ملفات `113/113` اختبارًا · `build` نظيف `30/30` مسارًا · `Playwright` **`57/57`**)، ثم وقّع **`mirror-auditor`** بـ **`GO ✅` (`9.8 / 10`)** ووقّع **`ui-visual-qa`** بـ **`PASS ✅`** بعد إعادة الفحص الحي (HTTP `200` للوصول المباشر + BiDi عربي سليم + فجوة `6px` لـ`<Select>` المقلوب للأعلى). **الحكم المحلي النهائي لـ `v1.1 + v1.1.5 + v1.2`: `GO ✅`.**
