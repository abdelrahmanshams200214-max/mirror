# وثيقة الربط الموحّدة — HANDOFF_SPEC.md

> آخر تحديث: 2027-01-02 | الإصدار الجاهز للنشر: **Milestone v1.4.5 (`v1.4.5` — Native Android WebView Routing Fix + Pure Free-Text Custom Units + `habits-11h` Interaction Craft · `ADR-22`, `MIN_NATIVE_VERSION: 1.4.5`)** | حالة الإصدار: **LOCAL GO GATE PASSED — Ready for Push & Release Approval (`mirror-auditor GO ✅ 9.86/10` · `ui-visual-qa PASS ✅ 9.1/10` · `192/192` Vitest · `65/65` Playwright · `security:check 0/288` · `JUnit 5/5 + Intercept 5/5`)** | الحيّ حاليًا: `v1.4.1` (`https://mirror-rho-bice.vercel.app`)

## 0. خريطة التنسيق وتركيبة الموديلات المعتمدة (Model-Pinned Subagents)

| الدور | الوكيل / الموديل المعتمد | المسؤولية الحصرية |
| :--- | :--- | :--- |
| **المفكّر والمخطّط والمنسّق (Coordinator)** | الشات الرئيسي (**`Gemini Neon High`**) | المعمارية، حسم الـ`ADRs` (`ADR-01..ADR-21`)، كتابة الخطط وبرومبتات الدفعات الصغيرة (`docs/prompts/`)، تحديث `HANDOFF_SPEC.md`، إطلاق الوكلاء ومراجعة ملخصات التسليم والـ`diff` المركّز، والجهة الوحيدة المصرّح لها بالرفع السحابي أو النشر بعد موافقة المستخدم. **لا يكتب كود منتج ولا سكربتات اختبار ولا يشغّل `Vitest`/`Playwright` بنفسه.** |
| **وكيل التنفيذ (`mirror-executor`)** | Subagent على **`Gemini Helium (XHigh)`** بدفعات صغيرة متسلسلة (`Chunks`) | تنفيذ دفعة مركّزة واحدة في كل استدعاء، كتابة الاختبارات، تشغيل بوابة التحقق المحلية، الالتزام محليًا، والتوقف المحلي الإلزامي (`HARD STOP`). |
| **وكيل الفحص البصري (`browser` — `ui-visual-qa`)** | Subagent متصفح حي على **`Gemini Helium (High)`** | معاينة حية للشاشات على `320/390×844` و`1280×800` بالوضعين الداكن والفاتح وباللغتين `AR RTL / EN LTR` وبمقارنة مرجعية مباشرة مع الصور الخمس المعتمدة. |
| **وكيل التدقيق المستقل (`mirror-auditor`)** | Subagent قراءة فقط على **`Gemini Neon (High)`** *(أو `Medium` للفروقات الصغيرة)* | تدقيق `git diff` الأمني والمنطقي والمعماري في المراحل الحرجة وبوابة الإطلاق دون تعديل أي ملف. |

**قواعد الحوكمة والتشغيل الملزمة (`Context & Safety Discipline`):**
- **انضباط السياق:** كل تعديل كود أو اختبار أو بوابة تحقق يُفوَّض 100% إلى `mirror-executor` بدفعات صغيرة متسلسلة؛ المنسّق يعتمد الخطة والبرومبت ويراجع ملخص التسليم والـ`diff` المركّز فقط.
- **قاعدة `.next` الحرجة:** يُوقَف أي خادم معاينة على المنفذ `3000` قبل أي `npm run build` أو تدقيق أو `Playwright`، ويُمنع التوازي بين البناء والمتصفح الحي.
- **الاستئذان الصريح للأدوات الحساسة:** قبل استخدام أي أداة تصل لبيانات شخصية خارج `i:\Mirror` (مثل `gmail CLI`) يجب ذكر اسم الأداة صراحةً في سؤال الاستئذان قبل تشغيلها.
- **التوقف المحلي الإلزامي (`HARD STOP`):** لا `git push` ولا تطبيق هجرة `0006` حية ولا نشر `Vercel` إلا بإذن مباشر من المستخدم بعد `GO ✅`.

**الوثائق المرجعية الملزمة داخل `i:\Mirror` (مرتّبة بالأسبقية — ADR-17):**
1. سجل القرارات المعمارية (`docs/decisions.md` — `ADR-01` إلى `ADR-22`).
2. المواصفة المرجعية (`docs/spec-ar-v1.15.md`).
3. البرومبت التقني التنفيذي النشط حاليًا (`v1.4.5`): **`docs/prompts/phase-6.5-v1.4.5-ux-and-free-units.md`**.
4. خطط وبرومبتات المراحل المغلقة: `docs/prompts/phase-6-v1.4-capacitor-android-ota.md` · `docs/prompts/phase-5.5-v1.3.5-quiet-minimal-ui.md` · `docs/plans/2027-01-01-v1.3-and-launch-plan.md` · `docs/plans/2026-12-27-mirror-master-plan.md` · `docs/prompts/phase-1..4*.md` · `docs/antigravity-handoff-v2.6.md`.
5. مواثيق الوكلاء الفرعيين المحدّثة: **`docs/coordination/subagent-charters.md`**.
6. الوثائق التشغيلية: `docs/DEPLOY.md` · `docs/restore-drill.md` · `docs/acceptance.md` · `docs/deferred.md`.
7. مرجع السلوك فقط (محفوظ محليًا ومستبعد بـ`.gitignore` — ممنوع تعديله أو حذفه): `docs/legacy-mvp/habits-11h.html`.

---

## 1. بطاقة المشروع (Project Card)
- **اسم المشروع وهدفه في سطرين:** **«مرآة – Mirror»**، تطبيق ويب ثنائي اللغة (عربي/إنجليزي) لتتبّع الالتزام بالأهداف والعادات اليومية بمبدأ **«مرآة لا مستشار»**: يربط الأفعال اليومية بالأهداف الطويلة ويشتق النسبة والمتبقي ومعدل الوصول والانتظام والسلاسل والنقاط من دفتر سجل إضافي صادق بلا حكم أو لوم أو نصيحة.
- **الجمهور المستهدف والمنصات:** مستخدم فردي يومي على الهاتف والحاسوب — **Web PWA متجاوب على Vercel** + **تطبيق أندرويد أصيل موقّع (`Capacitor 7 APK`, `com.mirror.app`)** بمظهر ثنائي سويسري هادئ (`ADR-20`) يعمل بلا اتصال ويزامن عبر أجهزته مع تحديثات هوائية ذاتية (`Self-Hosted OTA`).
- **التقنيات والأدوات المعتمدة:** `Next.js 16.5.3` (بناء مزدوج: App Router + `proxy.ts` للويب و`output: 'export'` لأندرويد) + `React 19` + `TypeScript 5.9.3 Strict` + `Tailwind CSS 4.3.5` + `next-intl 4.17.5` (`IBM Plex Sans Arabic` + `Inter` محليًا) + `Dexie 4.4.7` + `Supabase` (`@supabase/supabase-js`, `@supabase/ssr`) + `Zod 4.6.7` + **`Capacitor 7` + `@capgo/capacitor-updater` (`Self-Hosted`)** + `Vitest` + `fake-indexeddb` + `PGlite` + `Playwright`.
- **بيئة البناء والنشر:** مستودع GitHub العام **`abdelrahmanshams200214-max/mirror`** + مشروع Supabase الحي الوحيد **`Mirror`** (`eu-west-2`, Postgres `17.12`, `0001..0006` مطبّقة) + `Vercel` Production (`https://mirror-rho-bice.vercel.app`) + **`GitHub Releases` (`android-release.yml` للـAPK الموقّع وOTA)**.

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
4. **المكتمل والمُتحقّق منه محليًا (`Milestone v1.4` — `af9f566..b1df1b3`, `ADR-21`, `GO ✅ 9.7/10`):**
   - `Chunk 1` (`f8eb608`): البناء المزدوج (`NEXT_BUILD_TARGET=capacitor` + `scripts/build-capacitor.mjs`) + 5 مسارات `query-param` ساكنة في `lib/platform/routes.ts` + `mirror://auth/callback` Deep Link + رسالة `429` الواضحة + تعطيل وإلغاء `sw.js` داخل أندرويد WebView.
   - `Chunk 2` (`288fc14`): حزم `Capacitor 7` + مشروع `android/` بأذونات `INTERNET` و`ACCESS_NETWORK_STATE` فقط + Android 15 Edge-to-Edge + `system-bars.ts` + مكدّس زر الرجوع الخماسي (`back-handler.ts`) + هندسة `IME` (`keyboard.ts`) + `file-io.ts` (`Directory.Cache` + `Share`) + `appStateChange` + `haptics.ts` الاختياري.
   - `Chunk 3` (`12d4087`): محرّك `Self-Hosted OTA` (`lib/native/ota-updater.ts` + `@capgo/capacitor-updater@7.54.22` بوضع `autoUpdate: false` و`statsUrl: ''` + `notifyAppReady` + `CapacitorHttp` بمهلة `8s` + `minNativeVersion` + `SHA-256` + `Active-Task Guard`).
   - `Chunk 4` (`3874af6`) + التثبيت النهائي بعد التدقيق (`b1df1b3`): توقيع `Release APK` من env + `R8/ProGuard` + مولّد ZIP بمسارات POSIX + `.github/workflows/android-release.yml` (مع حماية `IS_PRERELEASE`/`make_latest`) + `SystemNavBarPlugin.java` لأيقونات شريط التنقل الفاتح + `resizeOnFullScreen: false` + `resetWhenUpdate: true` + `android:allowBackup="false"` + Allowlist صارمة في `scripts/security-check.mjs` + إخفاء الاهتزاز عن الويب + تحديث `docs/DEPLOY.md`.
5. **المكتمل والمُتحقّق منه محليًا (`v1.4.1` — `c779a6e..895a67e`, `GO ✅ 9.9/10`):**
   - `Chunk 1` (`c779a6e`): إقصاء `DebugProbesKt.bin`/`META-INF/AL2.0`/`LGPL2.1` في `android/app/build.gradle`، إخفاء `app/manifest.ts` وحذف `sw.js`/`manifest.webmanifest` ومنع `rel="manifest"` داخل `out/` مع حارس Poka-Yoke في `generate-ota-manifest.mjs`، تقليص الخطوط `-53.58%` (`28 ← 9` ملفات `.woff2` بإجمالي `278.22 KB`) وحذف `@fontsource-variable/noto-sans-arabic` غير المستخدمة، وإغلاق `P0-1` بتثبيت `MIN_NATIVE_VERSION = '1.4.0'` و`APP_VERSION = '1.4.1'` (`VERSION_CODE = 10401`) ومنع `minNativeVersion > version`.
   - `Chunk 2` (`895a67e`): حفظ معاملات الاستعلام عند تبديل اللغة (`buildLocaleSwitchHref`)، معالجة `429` (`rate_limited`) + عدّاد `60s` في تغيير البريد (`updateEmail` / `SettingsSheet`)، استبدال شعار Capacitor الأزرق و11 ملف `splash.png` بهوية «مرآة» (`ic_mirror_foreground.xml`, `splash.xml`, 15 أيقونة `mipmap-*`)، إلغاء ازدواج مزامنة `visibilitychange` على أندرويد + تجميد الأسابيع المغلقة عند منتصف الليل بعد السحب السحابي، ترقية `actions/setup-java@v5`، و`motion-safe:animate-spin`. (منشورة حيًا: `CI #53291703253 ✅`, `Android Release #53291710633 ✅`, `Vercel READY ✅`, `APK 4.61 MB`, `OTA 3.06 MB`, `SHA-256 match: True`).
6. **المكتمل والمُتحقّق منه محليًا (`Milestone v1.4.5` — `b2396bb..bb5d405`, `ADR-22`, `GO ✅ 9.86/10` — Pure OTA):**
   - `Chunk 1` (`e2d4021`): حرية كتابة الوحدات النصية الحرّة بالكامل (`unit_key: null` بلا رقائق مقيّدة وحارس `unitTouched` ضد المسح + تنبيه `--amber` وزر تحويل لـ`count` عند `duration` غير الزمنية)، مكوّن `SegmentedPills` (`role="radiogroup"`, `≥ 44px`, أسهم RTL)، ومكوّن `DatePreviewHint` لإزالة غموض `MM/DD/YYYY`، وعزل `<bdi>` عبر الشاشات والقوالب + اختبارات `free-custom-units.test.ts` و`10-v1.4.5-free-units-and-craft.spec.ts`.
   - `Chunk 2` (`78ba013`) + جولة التلميع البصري (`4c0851d`): السطح الغائر `--card3` والإضاءة العلوية الهادئة (`radial-gradient` مع بقاء `--bg: #080c10` لـ`system-bars.ts`)، التوسيع الموضعي في اليوم والأهداف والعادات، تجميع عادات الهدف، الشريط الزمني للفترات وقسم «العادات التي تخدمها» وربط `period-delete-sheet` بـ`registerBackOverlay`، تسميات فلاتر الأهداف الذاتية (`كل الحالات` / `كل الفترات` / `كل الوحدات`)، المثنى المجرور (`منذ يومين`)، وترقية `APP_VERSION = '1.4.5'`.
   - **إصلاح إقلاع أندرويد الأصلي العاجل (`aef48f2` — `GO ✅ 9.86/10`):** إغلاق حلقة `WebViewLocalServer.java:503` اللانهائية عبر `MirrorStaticWebViewClient.java` (بحارس `JSInjector` `available() > 0` وتوافق `minSdkVersion 23` و`Capgo OTA`) وربطه في `MainActivity.java`، إزالة `android:background` الخاطئة من `styles.xml`، إضافة `MirrorStaticWebViewClientTest.java` مع `./gradlew testDebugUnitTest assembleRelease` في `android-release.yml`، ورفع `MIN_NATIVE_VERSION = '1.4.5'` (`versionCode 10405`) مع بقاء `AndroidManifest.xml` و`lib/calc/*` و`lib/db/*` و`supabase/migrations/*` دون أي مساس.

---

## 3. خارج النطاق والمستبعدات القطعية (`§9`)
- **مستبعد نهائيًا (`§9`):** إشعارات (push/email/SMS)، ذكاء اصطناعي، مدير مهام/صندوق مهام، شاشة مراحل مستقلة، تبويب سادس أو تبويب «المهارات»، مشاركة اجتماعية، مكتبة قوالب عامة أو استيراد قوالب خارجية، تقويم، PDF، تحليلات سلوكية، ومستورد `habits-3` القديم (`§11.5 ب`).
- **مؤجّل بقرار صريح (`docs/deferred.md`):** حذف سجل `auth.users` الدائم عبر Supabase Edge Function (تُغطّى إعادة تعيين البيانات حاليًا بـ`reset_user_data` بعد التصدير الإلزامي دون أي `SERVICE_ROLE_KEY` في العميل)، وتغليف أندرويد (`v1.4 Capacitor APK + OTA`).
- **ممنوع تعديل أي هجرة منشورة** داخل `supabase/migrations/0001..0005`.

---

## 4. المناطق المحمية والثوابت (Protected Zones & Non-Negotiables)
- **ملفات ومجلدات ممنوع تعديلها أو حذفها على المنفّذ:**
  - `docs/spec-ar-v1.15.md` · `docs/antigravity-handoff-v2.6.md` · `docs/legacy-mvp/habits-11h.html` · `docs/decisions.md` · `docs/plans/*` · `docs/prompts/*` · `supabase/migrations/0001..0006` · `lib/calc/*` (في `v1.4`).
- **ثوابت هندسية وأمنية لا تُخترق (`AGENTS.md` + `ADR-18` + `ADR-19` + `ADR-20` + `ADR-21`):**
  1. صفر كلمات حكمية، صفر لون أحمر تحذيري، مظهر ثنائي سويسري هادئ (`ADR-20`) بتباين `≥ 4.5:1` لكل النصوص بما فيها `--dim`، خط `IBM Plex Sans Arabic` + `Inter` محليًا، صفر `<select>` أصلي أو `<svg>` يدوية.
  2. صفر عمليات حسابية في `app/` و`components/`، صفر `Math.min` في النقاط أو نسبة الهدف، صفر نصوص حرفية في JSX عدا `app/global-error.tsx`، صفر `eslint-disable`، صفر `dangerouslySetInnerHTML`/`eval`.
  3. صفر مفاتيح سرية أو روابط Supabase حقيقية أو `project_ref` أو `sb_publishable_` أو `*.jks`/`*.keystore`/`keystore.properties` في أي ملف متتبّع بـGit (`security:check` = `0`)، وحصر أذونات `AndroidManifest.xml` في `INTERNET` و`ACCESS_NETWORK_STATE` فقط (صفر إشعارات `POST_NOTIFICATIONS` أو كاميرا أو موقع أو تخزين قديم).
  4. عزل `num-iso` للأرقام الخالصة فقط (`tabular-nums` للتواريخ والنصوص العربية).
  5. **فصل السلطات الصارم:** المنسّق لا يعدّل كود المنتج ولا يكتب سكربتات اختبار ولا يدقّق لنفسه؛ التنفيذ حصرًا عبر `mirror-executor` بدفعات صغيرة، والتدقيق عبر `mirror-auditor` المستقل، والتوقف المحلي (`HARD STOP`) قبل أي `git push` أو دفع Tag أو عملية سحابية حية.

---

## 5. الأصول الحرجة (`Crown Jewels`)
1. **المصادقة والجلسات (`/auth/callback`, `session-manager.ts`, `proxy.ts`, `sw.js v5`):** تحويل نسبي `307` + `Cache-Control: no-store`، منع `Open Redirect`/`Host Header Injection`، `updateEmail`، منع `Zombie Session`، عدم الطرد أوفلاين، واستبعاد `/auth/*` و`/(ar|en)/auth` و`*.supabase.co`.
2. **محرك المزامنة واللقطات المجمّدة (`lib/db/sync.ts`, `sync-transport.ts`, `cloud-upload.ts`, `export-import.ts`):** سحب `sync_seq` بلا فقد (`LIMIT 500`)، ترتيب `++seq` السببي، `ignoreDuplicates: true` للقطات المغلقة، استيراد JSON سحابيًا أولًا (`P1-1`)، وحفظ `active_user_id` و`export_snapshots` في إعادة التعيين (`P1-2`).
3. **مستورد `v10/v11` (`lib/import/*`) وكيانات `v1.3` (`timer-sessions.ts`, `action-adjustments.ts`, `templates.ts`, `csv-export.ts`, `restore-drill.ts`):** ترتيب `logs` قبل `timer_sessions` في `outbox`، تحييد `CWE-1236` في CSV، وعزل تمرين الاستعادة.
4. **واجهات `ADR-20` السويسرية الهادئة وطبقة `ADR-21` لأندرويد:** نقاء طبقة العرض، حفظ جميع `data-testid`، عزل `mirror://auth/callback` ضد Open Redirect، حارس الأذونات الصارم في `AndroidManifest.xml`، وحماية `SHA-256` و`Active-Task Guard` في `ota-updater.ts`.

---

## 6. شروط القبول المفتوحة لـ `Milestone v1.4` (`ADR-21`)
- [x] إغلاق كامل `v1.3 + v1.3.5` وإطلاق الويب الإنتاجي الحي (`https://mirror-rho-bice.vercel.app` · `0001..0006` · CI `#53250921645` · Magic Link PKCE + مزامنة نافذتين حيّتين بـ`0` أخطاء).
- [x] إنجاز **`v1.4 Chunk 1`** (`f8eb608`): البناء المزدوج `npm run build:capacitor` (`42/42` في `out/`) + 5 مسارات `query-param` + `mirror://auth/callback` + رسالة `429` + تعطيل وإلغاء `sw.js` داخل أندرويد.
- [x] إنجاز **`v1.4 Chunk 2`** (`288fc14`): `Capacitor 7 Android` + Edge-to-Edge + `system-bars.ts` + مكدّس الرجوع الخماسي + `IME` + `file-io.ts` + `appStateChange` + `haptics.ts` + `npx cap sync android`.
- [x] إنجاز **`v1.4 Chunk 3`** (`12d4087`): محرّك `Self-Hosted OTA` (`notifyAppReady` + `statsUrl: ''` + `CapacitorHttp` + `minNativeVersion` + `SHA-256` + `Active-Task Guard`) + `17` اختبار وحدة.
- [x] إنجاز **`v1.4 Chunk 4`** (`3874af6`) وتثبيت التدقيق (`b1df1b3`): توقيع `Release APK` عبر env + `R8/ProGuard` + `android-release.yml` + `SystemNavBarPlugin.java` + `resizeOnFullScreen: false` + `resetWhenUpdate: true` + `allowBackup="false"` + Allowlist صارمة في `security:check` + `docs/DEPLOY.md` + البوابة السداسية الكاملة (`185/185` Vitest · `62/62` Playwright · `0/280` `security:check` · `build:capacitor` · `cap sync android` · `generate-ota-manifest --dry-run`).
- [x] جولة `ui-visual-qa` على الويب (`53bd42f6`, `Gemini Helium High` = **`PASS ✅`** مع `0 P0 / 0 P1`) ← إيقاف الخادم ← جولة `mirror-auditor` النهائية (`d91e217e`, `Gemini Neon High` = **`GO ✅ 9.7/10`** مع `0 P0 / 0 P1 / 0 P2`).
- [x] بإذن المستخدم: `git push origin main` (`CI #53278372436` ✅ + `Vercel READY` ✅) + اختبار `dry_run=true` (`#53278402628` ✅) + إعداد الأسرار الـ6 ودفع الوسم **`v1.4.0`** (`Android Release #53284844249` ✅ — نشر `mirror-v1.4.0-release.apk` الموقّع `5.09 MB` + `mirror-ota-v1.4.0.zip` `3.38 MB` + `ota-manifest.json` بتطابق `SHA-256` حي 100%).
- [x] إصدار التحسين والتثبيت **`v1.4.1`** (`30f1dbd`): نُشر حيًا (`CI #53291703253 ✅` · `Android Release #53291710633 ✅` · `Vercel READY ✅` · `APK 4.61 MB` بنظافة `DebugProbesKt=0 / sw.js=0 / woff2=9 / splash.png=0` · `OTA 3.06 MB` بتطابق `SHA-256 = True`).
- [x] **`Milestone v1.4.5` (`ADR-22`, `b2396bb..aef48f2`, LOCAL GO GATE PASSED ✅):** حرية الوحدات النصية الحرّة + `SegmentedPills` + التوسيع الموضعي (`--card3`) + تجميع العادات + الشريط الزمني للفترات + `DatePreviewHint` + **إصلاح إقلاع أندرويد الأصلي (`MirrorStaticWebViewClient` + `MainActivity` + `styles.xml` + `MirrorStaticWebViewClientTest` + `MIN_NATIVE_VERSION = '1.4.5'`)**. البوابة الكاملة: `192/192` Vitest · `65/65` Playwright · `security:check 0/288` · `ui-visual-qa PASS ✅ (9.1/10, 0 P0 / 0 P1)` · `mirror-auditor GO ✅ (9.86/10, 0 P0 / 0 P1 / 0 P2)`.
- [ ] **بوابة إذن المستخدم (`HARD STOP`):** دفع `origin/main` (تحديث Vercel Production + CI) وإطلاق وسم **`v1.4.5`** (تشغيل `./gradlew testDebugUnitTest assembleRelease` وبناء ونشر APK `v1.4.5` الموقّع العامل على الهاتف + حزمة OTA `1.4.5` على GitHub Releases).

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
- **Milestone v1.4 — Capacitor 7 Android APK + Native UX + Self-Hosted OTA (`ADR-21`, `2027-01-02`, `GO ✅ 9.7/10` LOCAL LAUNCH GATE):**
  - `af9f566`: تثبيت `ADR-21` (`com.mirror.app`, `mirror://auth/callback`, رسالة `429`) وخطة `docs/prompts/phase-6-v1.4-capacitor-android-ota.md`.
  - `f8eb608` (`Chunk 1`): البناء المزدوج `npm run build:capacitor` (`42/42` في `out/`) + المسارات الـ5 الساكنة + `mirror://auth/callback` + رسالة `429` + تعطيل وإلغاء `sw.js` على أندرويد (`150/150` Vitest).
  - `288fc14` (`Chunk 2`): حزم `Capacitor 7` + مشروع `android/` بأذونات `INTERNET`/`ACCESS_NETWORK_STATE` فقط + Edge-to-Edge + مكدّس الرجوع الخماسي + `IME` + `file-io.ts` + `Haptics` (`161/161` Vitest · `npx cap sync android`).
  - `12d4087` (`Chunk 3`): `@capgo/capacitor-updater@7.54.22` (`autoUpdate: false`, `statsUrl: ''`) + `lib/native/ota-updater.ts` (`notifyAppReady`, `CapacitorHttp` 8s, `minNativeVersion`, `SHA-256`, `Active-Task Guard`) (`178/178` Vitest).
  - `3874af6` (`Chunk 4`): توقيع `Gradle` من env + `R8/ProGuard` + مولّد ZIP POSIX + `.github/workflows/android-release.yml` + حارس الأذونات في `security:check` + `APP_VERSION = '1.4.0'` + `docs/DEPLOY.md` (`183/183` Vitest · `62/62` Playwright).
  - **Live Web Zero-Regression `ui-visual-qa` (`53bd42f6`, `Gemini Helium High`):** **`PASS ✅`** (`0 P0 / 0 P1`, `0` أخطاء Console/CSP/شبكة/تجاوز أفقي).
  - **Independent Audit (`mirror-auditor` `d91e217e`, `Gemini Neon High`):** `CONDITIONAL GO ⚠️ (8.6/10)` ← أُغلقت كل الملاحظات العشر (`P1-1..P1-3`, `P2-1..P2-4`, `P3-1..P3-3`) في **`b1df1b3`** (`SystemNavBarPlugin.java`, `resizeOnFullScreen: false`, `resetWhenUpdate: true`, `allowBackup="false"`, Allowlist صارمة في `security:check`, حارس `IS_PRERELEASE`/`make_latest`) ← إعادة التدقيق: **`GO ✅ — 9.7 / 10`** (`0 P0 / 0 P1 / 0 P2` · `typecheck 0` · `lint 0/0` · `security:check 0/280` · `Vitest 185/185` · `Playwright 62/62` · `build:capacitor` + `cap sync android` + `generate-ota-manifest --dry-run` ✅).
  - **Android Production Release (`v1.4.0`, `2027-01-02`, LIVE & VERIFIED ✅):**
    - `CI #53278372436` (`7c5e0d6`): `PostgreSQL 16` (`42s`) + `App & Build` (`55s`) ✅ · `Vercel Production` (`dpl_HcMEU9hqbefNgssMhnyB7mrDjBpW`): `READY` ✅.
    - `Android Release dry-run #53278402628`: `success` (`2m49s`) ✅ · **`Android Release v1.4.0 #53284844249`**: **`success` (`20/20` خطوة)** ✅.
    - **GitHub Release `v1.4.0`** (`https://github.com/abdelrahmanshams200214-max/mirror/releases/tag/v1.4.0`): `mirror-v1.4.0-release.apk` (`5.09 MB` موقّع + R8) + `mirror-ota-v1.4.0.zip` (`3.38 MB`) + `ota-manifest.json` (`SHA-256` متطابق حيًا `100%`).
- **Release `v1.4.1` — APK/OTA Hygiene, `-53.6%` Font Subsetting, Mirror Branding & Audit Hardening (`2027-01-02`, `GO ✅ 9.9/10`):**
  - **Comprehensive Pre-`v1.4.1` Audit (`mirror-auditor` `737ff42c`, `Gemini Neon High`):** `CONDITIONAL GO ⚠️ (8.8/10)` — تحقّق عملي من ملاحظات تقييم APK وكشف `P0-1` (`MIN_NATIVE_VERSION`), `P1-1..P1-5`, `P2-1..P2-3`, `P3-1`.
  - `c779a6e` (`Chunk 1`): Gradle `DebugProbesKt.bin`/`AL2.0`/`LGPL2.1` excludes، حذف `sw.js`/`manifest.webmanifest`/`rel="manifest"` من `out/` وOTA، تقليص الخطوط `-53.58%` (`28 ← 9` ملفات `.woff2`, `278.22 KB`) وحذف `noto-sans-arabic`، و`MIN_NATIVE_VERSION = '1.4.0'` + `APP_VERSION = '1.4.1'` (`188/188` Vitest).
  - `895a67e` (`Chunk 2`): `buildLocaleSwitchHref` لحفظ معاملات الاستعلام، `updateEmail` `429` (`rate_limited`) + `60s` cooldown، هوية «مرآة» الكاملة في أيقونات و`splash.xml` أندرويد (حذف 11 `splash.png` وشعار Capacitor الأزرق)، إلغاء ازدواج مزامنة `visibilitychange` على أندرويد + تجميد منتصف الليل بعد السحب، `setup-java@v5`، و`motion-safe:animate-spin` (`189/189` Vitest · `62/62` Playwright · `security:check 0/281`).
  - **Live Font & Web `ui-visual-qa` (`6260feb5`, `Gemini Helium High`):** **`PASS ✅`** (`9/9` خطوط `.woff2` بـ `200`, `0` Console/CSP errors, تأكيد حفظ `?date=2026-12-26` عند تبديل اللغة وعرض الإصدار `1.4.1`).
  - **Final Re-Audit (`mirror-auditor` `737ff42c`, `Gemini Neon High`):** **`GO ✅ — 9.9 / 10`** (`0 P0 / 0 P1 / 0 P2`) ← نُشرت حيًا (`30f1dbd`, `CI #53291703253 ✅`, `Android Release #53291710633 ✅`, `Vercel READY ✅`, `mirror-v1.4.1-release.apk 4.61 MB`, `mirror-ota-v1.4.1.zip 3.06 MB`, `SHA-256 match: True`).
- **Milestone v1.4.5 — Pure Free-Text Custom Units + `habits-11h` Interaction Craft (`ADR-22`, `2027-01-02`, `GO ✅ 9.86/10` LOCAL LAUNCH GATE):**
  - `b2396bb` + `bb5d405`: تثبيت `ADR-22` ومواصفة `docs/prompts/phase-6.5-v1.4.5-ux-and-free-units.md` (مع مواءمة `§3.5` لأسباب `action_exceptions` الأربعة).
  - `e2d4021` (`Chunk 1`): `SegmentedPills`, `DatePreviewHint`, إزالة رقائق الوحدات الجاهزة, `unitTouched`, تنبيه `duration` + زر `count`, عزل `<bdi>`, `free-custom-units.test.ts` و`10-v1.4.5-free-units-and-craft.spec.ts` (`191/191` Vitest · `42/42` E2E).
  - `78ba013` (`Chunk 2`): `--card3` والإضاءة العلوية الهادئة, التوسيع الموضعي في اليوم والأهداف والعادات, تجميع العادات, الشريط الزمني وتفاصيل الفترة (`servingActions`, `?periodId=`, `registerBackOverlay`), `APP_VERSION = '1.4.5'` مع `MIN_NATIVE_VERSION = '1.4.0'` (`192/192` Vitest · `65/65` Playwright · `build:capacitor WOFF2=9 / 0 PWA` · `ota dry-run 1.4.5/1.4.0`).
  - `4c0851d` (`Visual QA Polish`): إغلاق `1 P1` (تسميات فلاتر الأهداف الذاتية) + `5 P2` (منع كسر `Consistency` على `320px`, ترتيب BiDi الصريح, المثنى المجرور `منذ يومين`, منع تكرار شارة الهدف في العادات, توحيد `SegmentedPills` الأفقية في `goal-form` ومنع التفاف المعادلة اليتيم).
  - **Live Two-Track `ui-visual-qa` (`06c5e6eb`, `Gemini Helium High`):** **`PASS ✅`** (`0 P0 / 0 P1` · `UI Critic 9.1 / 10` · `0` أخطاء Console/CSP/404 · `0` `<select>` أصلي · `0` تجاوز أفقي حتى `320px`).
  - **Final Independent Audit (`mirror-auditor` `14351dd4`, `Gemini Neon High`):** **`GO ✅ — 9.86 / 10`** (`0 P0 / 0 P1`)، ثم:
  - `aef48f2` (`Native Android Boot Hotfix`): إنشاء `MirrorStaticWebViewClient.java` + `MirrorStaticWebViewClientTest.java`، ربطه في `MainActivity.java`، حذف `android:background` الخاطئ من `styles.xml`، تفعيل `./gradlew testDebugUnitTest assembleRelease` في `android-release.yml`، ورفع `MIN_NATIVE_VERSION = '1.4.5'` (`build.gradle 1.4.5 / 10405`, `ota dry-run 1.4.5 / 1.4.5`, `javac -Xlint:all 5/5 + 5/5`, `security:check 0/288`, `Vitest 192/192`).
  - **Post-Hotfix Independent Re-Audit (`mirror-auditor` `14351dd4`, `Gemini Neon High`):** **`GO ✅ — 9.86 / 10`** (`0 P0 / 0 P1 / 0 P2` · تحقق سطري كامل مقابل `WebViewLocalServer.java`, `JSInjector.java`, `Bridge.java`, `CapacitorUpdaterPlugin.java`, `minSdkVersion 23`, `proguard-rules.pro` · متوقف محليًا بانتظار إذن الدفع وإطلاق `v1.4.5`).
