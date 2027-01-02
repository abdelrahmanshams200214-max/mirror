# برومبت التنفيذ التقني — Milestone v1.4: تطبيق أندرويد الأصيل والتحديث الهوائي الذاتي (`Capacitor 7 Android APK + Native Mobile UX Hardening + Self-Hosted OTA` — `ADR-21`)

> **حالة الوثيقة:** **معتمدة للتنفيذ (`2027-01-02`)** — معرّف التطبيق المعتمد: `com.mirror.app` (`mirror://auth/callback`)، مع إدراج رسالة `429` الواضحة في `AuthView` ضمن `Chunk 1`.  
> **الإصدار المستهدف:** `Milestone v1.4` (`APP_VERSION = '1.4.0'` · `androidVersionCode` متزايد حتميًا · `com.mirror.app`) فوق إطلاق الويب الإنتاجي المكتمل **`v1.3.5`** (`https://mirror-rho-bice.vercel.app` · `3291cd6`).  
> **المنفّذ المعتمد:** `mirror-executor` على **`Gemini Helium (XHigh)`** عبر **4 دفعات صغيرة متسلسلة (`Chunks 1 → 4`)**.  
> **التدقيق المستقل المعتمد بعدها:** `mirror-auditor` على **`Gemini Neon (High)`** (`STRICT READ-ONLY MODE`) + فحص بصري حي على نسخة الويب `ui-visual-qa` (`Gemini Helium High`) لتأكيد عدم حدوث أي تراجع على الويب/PWA.  
> **المراجع الحاكمة بالأسبقية (`ADR-17`):** `docs/decisions.md` (`ADR-01..ADR-21`) ← `docs/spec-ar-v1.15.md` ← `HANDOFF_SPEC.md` ← `AGENTS.md`.

---

## الهدف والمعمارية (`Goal & Architecture`)

**الهدف:** تغليف «مرآة – Mirror» كتطبيق أندرويد أصيل موقّع (`Release APK`) بـ**`Capacitor 7`** مع تجربة هاتف أصيلة (حواف Android 15، شريط الحالة والتنقل الديناميكي، مكدّس زر الرجوع الخماسي، هندسة لوحة المفاتيح، مشاركة الملفات الآمنة، دورة الحياة واللمس الخفيف) وتحديثات هوائية مجانية ذاتية الاستضافة (`Self-Hosted OTA` عبر `GitHub Releases`) — **من نفس قاعدة الكود دون كسر بناء الويب `Vercel / PWA` أو أي اختبار قائم (`140/140` Vitest · `62/62` Playwright).**

**المعمارية:** بناء مزدوج تحكمه متغيرات البيئة (`NEXT_BUILD_TARGET=capacitor` + `NEXT_PUBLIC_BUILD_TARGET=capacitor`):
- **وضع الويب الافتراضي (Vercel / PWA):** يبقى كما هو 100% (`proxy.ts` + `headers()` + `app/auth/callback/route.ts` + `public/sw.js` + المسارات الديناميكية الأصلية).
- **وضع أندرويد (`Capacitor 7 Static Export`):** يخرج حزمة ساكنة نظيفة في `out/` عبر سكربت حارس (`scripts/build-capacitor.mjs`)، يستخدم مسارات `query-param` الساكنة للمسارات الديناميكية الخمسة، يستبدل `sw.js` بطبقة أصول Capacitor المحلية، يعالج Magic Link عبر `mirror://auth/callback` (`Deep Link` + `PKCE`)، ويدير التحديثات عبر `@capgo/capacitor-updater` بوضع ذاتي (`autoUpdate: false`) مع `CapacitorHttp` لتجاوز قيود CORS لـ GitHub Releases.

**التقنيات والمكتبات المستهدفة (`Capacitor 7` متوافق مع `Node 22` / `Android SDK 35`):**
- `@capacitor/core@^7`, `@capacitor/cli@^7`, `@capacitor/android@^7`
- `@capacitor/app@^7`, `@capacitor/browser@^7`, `@capacitor/status-bar@^7`, `@capacitor/splash-screen@^7`, `@capacitor/keyboard@^7`, `@capacitor/filesystem@^7`, `@capacitor/share@^7`, `@capacitor/haptics@^7`
- `@capawesome/capacitor-android-edge-to-edge-support@^7` *(أو معالجة `WindowInsetsCompat.Type.systemBars()` الصريحة في `MainActivity.java` + حقن `--safe-top` / `--safe-bottom`)*
- `@capgo/capacitor-updater@^7` (Self-Hosted `autoUpdate: false`)

---

## الثوابت والقيود الشاملة (`Global Constraints`)
1. **دستور مرآة (`AGENTS.md` + `§9`):** صفر إشعارات (`POST_NOTIFICATIONS` محظور!)، صفر تتبّع سلوكي/تحليلات، صفر لون أحمر تحذيري، صفر كلمات حكمية، صفر حسابات في `app/` أو `components/`، صفر `Math.min` في النقاط/النسبة، صفر `eslint-disable`، صفر `<select>` أصلي أو `<svg>` يدوية، تطابق `ar.json`/`en.json` `100%`، وبقاء التبويبات الخمسة فقط.
2. **مبدأ أقل صلاحيات (`Zero Bloat Permissions`):** يضم `android/app/src/main/AndroidManifest.xml` فقط:
   - `android.permission.INTERNET`
   - `android.permission.ACCESS_NETWORK_STATE`
   - **محظور قطعيًا (يُحرس آليًا في `scripts/security-check.mjs`):** `CAMERA`, `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `WRITE_EXTERNAL_STORAGE`, `READ_EXTERNAL_STORAGE`, `POST_NOTIFICATIONS`, `RECORD_AUDIO`, `READ_MEDIA_*`.
3. **حماية الويب والاختبارات:** لا كسر لأي مسار ويب قائم، ولا لأي `data-testid`، ويبقى `npm run build` و`npm test` و`npm run test:e2e` (`62/62`) خضراء 100%.
4. **أمن الأسرار والتوقيع (`security:check = 0`):**
   - حظر `*.jks`, `*.keystore`, `keystore.properties`, `android/app/build/`, `android/.gradle/`, `.capacitor-build-stash/` في `.gitignore` و`scripts/security-check.mjs`.
   - قراءة بيانات التوقيع حصريًا من متغيرات البيئة (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) داخل `GitHub Actions Secrets`.
   - عدم تعديل `lib/calc/*`, `supabase/migrations/*`, `docs/spec-ar-v1.15.md`, `docs/antigravity-handoff-v2.6.md`, `docs/legacy-mvp/habits-11h.html`.

---

## بؤر المراجعة الوقائية (`Review Focus — Top 5 Real-World Failure Modes`)
1. **تعطّل `output: 'export'` بسبب ملفات الخادم أو `searchParams` أو المسار الجذري `/`:**
   - رصد الفحص المسبق 3 مخاطر حقيقية في Next.js 16: `app/auth/callback/route.ts` (`force-dynamic`), `proxy.ts`, و`await searchParams` في `app/[locale]/auth/page.tsx`، بالإضافة إلى غياب `out/index.html` عند غياب `proxy.ts`.
   - *التغطية الإلزامية في Chunk 1:* تحويل قراءة `?status=` في `AuthView` إلى `useSearchParams()` داخل `<Suspense>`، وتأمين `scripts/build-capacitor.mjs` بكتلة `try/finally` مع توليد `out/index.html` وبناء فعلي متحقق منه على القرص + اختبار وحدة لمسارات التنقل المزدوجة.
2. **فشل CORS عند جلب `ota-manifest.json` من `GitHub Releases` داخل WebView (`https://localhost`):**
   - خوادم GitHub Releases لا تعيد `Access-Control-Allow-Origin: https://localhost`، فاستدعاء `fetch()` مباشرةً من WebView سيفشل بصمت.
   - *التغطية الإلزامية في Chunk 3:* استخدام `CapacitorHttp.get` الأصيل (مع مهلة `8000ms` وطبقة حقن نقل قابلة للاختبار في Vitest) وتجنّب إضعاف `Content-Security-Policy` على الويب.
3. **إغلاق فجائي للتطبيق أو نافذة عالقة عند ضغط زر الرجوع في أندرويد:**
   - تعدد الطبقات في مرآة (قائمة `<Select>` ← `ConfirmDialog`/`TimerReviewDialog` ← `SettingsSheet`/`DayMarkSheet`/`GoalPauseSheet`/`LinkActionSheet` ← شاشة فرعية ← تبويب غير «اليوم» ← «اليوم»).
   - *التغطية الإلزامية في Chunk 2:* سجل مكدّس أولويات مركزي `back-handler.ts` مع اختبار وحدة حتمي يثبت الترتيب الخماسي كاملًا (1 → 2 → 3 → 4 → 5 وضغطتين خلال `2000ms`).
4. **إعادة تحميل OTA أثناء عمل مؤقّت المدة (`§8.2`) أو الاستيراد أو المزامنة الجارية:**
   - تطبيق التحديث الهوائي فجأةً قد يقطع جلسة استيراد أو يزعج مستخدمًا أثناء مؤقّت نشط.
   - *التغطية الإلزامية في Chunk 3:* حارس `canApplyOtaNow()` + تأجيل التطبيق إلى الإقلاع القادم أو زر هادئ، مغطّى باختبار وحدة صريح لكل حالة منع.
5. **نسيان مسار ديناميكي خامس (`/periods/[id]/edit`) أو رابط خارجي/تنزيل مكسور في WebView:**
   - رصد الفحص 5 مسارات ديناميكية (`goals/[id]`, `goals/[id]/edit`, `habits/[id]/edit`, `periods/[id]/edit`, `progress/week/[start]`) و3 مواضع تنزيل (`settings-sheet.tsx` JSON/CSV و`v11-import-view.tsx` تقرير `.md`).
   - *التغطية الإلزامية في Chunk 1 & Chunk 2:* توحيد كل المسارات الـ5 في `lib/platform/routes.ts` وكل التنزيلات الـ3 في `lib/platform/file-io.ts`.

---

## خريطة الملفات الجديدة والمعدّلة (`File Map`)

| الملف | المسؤولية الوحيدة | الدفعة |
| :--- | :--- | :---: |
| `lib/platform/runtime.ts` | كشف المنصة (`isNativeAndroid`, `getPlatform`, `isCapacitorExportBuild`) | Chunk 1 |
| `lib/platform/routes.ts` | مولّد الروابط المزدوج للمسارات الخمسة (`goalDetailHref`, `goalEditHref`, `habitEditHref`, `periodEditHref`, `weekDetailHref`) + `resolveParentFallbackRoute` | Chunk 1 |
| `scripts/build-capacitor.mjs` | بناء Static Export آمن بـ`try/finally` (عزل `route.ts` و`proxy.ts` مؤقتًا + توليد `out/index.html`) | Chunk 1 |
| `app/[locale]/(app)/goals/detail/page.tsx` + `goals/edit/page.tsx` + `habits/edit/page.tsx` + `periods/edit/page.tsx` + `progress/week/page.tsx` | 5 مسارات ساكنة `query-param` متوافقة مع `output: 'export'` | Chunk 1 |
| `app/[locale]/auth/callback/page.tsx` | صفحة عميل لاستقبال `code` من `mirror://auth/callback` والتحقق بـ`sanitizeAuthRedirect` وتبادل PKCE | Chunk 1 |
| `lib/platform/deep-link.ts` | تحليل والتحقق الأمني من `mirror://auth/callback` (بلا Open Redirect) + ربط `appUrlOpen` وإغلاق `@capacitor/browser` | Chunk 1 |
| `lib/platform/system-bars.ts` | قراءة `--bg`/`--card` حيًا ومزامنة `StatusBar` + `NavigationBar` مع أي ثيم + حقن `--safe-top`/`--safe-bottom` | Chunk 2 |
| `lib/platform/back-handler.ts` | مكدّس زر الرجوع الخماسي الحتمي (`registerBackOverlay`, `handleHardwareBack`) | Chunk 2 |
| `lib/platform/keyboard.ts` | إدارة `keyboardWillShow` / `keyboardWillHide` (إخفاء الشريط السفلي + `scrollIntoView`) | Chunk 2 |
| `lib/platform/file-io.ts` | طبقة تصدير/مشاركة موحّدة (Web `Blob` ← Android `Filesystem.Cache` + `Share`) | Chunk 2 |
| `lib/platform/haptics.ts` | لمس خفيف اختياري (`ImpactStyle.Light/Medium`) يحترم إعداد المستخدم و`prefers-reduced-motion` | Chunk 2 |
| `components/providers/native-bridge-provider.tsx` | مكوّن عميل موحّد يربط `DeepLink`, `SystemBars`, `BackHandler`, `Keyboard`, `AppLifecycle`, `OTA` فقط عند `isNativeAndroid()` | Chunk 2 & 3 |
| `capacitor.config.ts` + `android/` | تهيئة Capacitor 7 الرسمية (`com.mirror.app`, `webDir: 'out'`, `androidScheme: 'https'`, `Manifest`, `MainActivity`, `build.gradle`, `proguard-rules.pro`) | Chunk 2 & 4 |
| `lib/native/ota-updater.ts` | محرّك `Self-Hosted OTA` (`notifyAppReady`, `checkAndDownloadOta`, `applyPendingOta`, `minNativeVersion`, `SHA-256`, `Active-Task Guard`) | Chunk 3 |
| `scripts/generate-ota-manifest.mjs` | ضغط `out/` ← `mirror-ota-vX.Y.Z.zip` + حساب `SHA-256` + توليد `ota-manifest.json` | Chunk 4 |
| `.github/workflows/android-release.yml` | خط بناء وتوقيع APK + OTA bundle ورفعهما تلقائيًا إلى `GitHub Releases` عند Tag `v*` أو `workflow_dispatch` | Chunk 4 |

---

## تفاصيل الدفعات الأربع (`Chunks 1 → 4` لـ `mirror-executor` على `Gemini Helium XHigh`)

### الدفعة 1 (`Chunk 1`): البناء المزدوج `Next.js 16 Static Export` + المسارات الخمسة + `Deep Link` + تعطيل `sw.js` داخل WebView

**الملفات:**
- Create: `lib/platform/runtime.ts`, `lib/platform/routes.ts`, `lib/platform/deep-link.ts`, `scripts/build-capacitor.mjs`
- Create: `app/[locale]/(app)/goals/detail/page.tsx`, `app/[locale]/(app)/goals/edit/page.tsx`, `app/[locale]/(app)/habits/edit/page.tsx`, `app/[locale]/(app)/periods/edit/page.tsx`, `app/[locale]/(app)/progress/week/page.tsx`, `app/[locale]/auth/callback/page.tsx`
- Modify: `next.config.ts`, `package.json` (إضافة سكربت `build:capacitor` + `.gitignore` لـ`.capacitor-build-stash/`), `app/manifest.ts` (`force-static` + `#080c10`), `app/[locale]/auth/page.tsx` + `components/auth/auth-view.tsx` (قراءة `?status=` عبر `useSearchParams` في العميل + توجيه `emailRedirectTo` إلى `mirror://auth/callback?next=...` عندما `isNativeAndroid()` مع رسالة `429` الواضحة إن وجدت)، `components/pwa/service-worker-register.tsx` (تخطي التسجيل وإلغاء أي SW عالق عندما `isNativeAndroid()`).
- Modify: المسارات الديناميكية الخمسة (`goals/[id]/page.tsx`, `goals/[id]/edit/page.tsx`, `habits/[id]/edit/page.tsx`, `periods/[id]/edit/page.tsx`, `progress/week/[start]/page.tsx`) بإضافة `generateStaticParams` المرن للـStatic Export فقط، وتحديث روابط التنقل في `goal-card.tsx`, `goal-detail-view.tsx`, `goals-list-view.tsx`, `habits-list-view.tsx`, `periods-view.tsx`, `progress-view.tsx` لاستخدام `lib/platform/routes.ts`.
- Tests: `tests/unit/platform-routes-and-deeplink.test.ts`

**الواجهات المقفلة (`Interfaces`):**
- `lib/platform/runtime.ts`:
  - `export type MirrorPlatform = 'web' | 'android' | 'ios';`
  - `export function getPlatform(): MirrorPlatform`
  - `export function isNativeAndroid(): boolean`
  - `export function isCapacitorExportBuild(): boolean`
- `lib/platform/routes.ts`:
  - `export function goalDetailHref(locale: AppLocale, id: string): string`
  - `export function goalEditHref(locale: AppLocale, id: string): string`
  - `export function habitEditHref(locale: AppLocale, id: string): string`
  - `export function periodEditHref(locale: AppLocale, id: string): string`
  - `export function weekDetailHref(locale: AppLocale, weekStart: string): string`
  - `export function resolveParentFallbackRoute(pathname: string, locale: AppLocale): string`
- `lib/platform/deep-link.ts`:
  - `export interface ParsedAuthDeepLink { valid: boolean; code: string | null; safeNext: string; locale: AppLocale; }`
  - `export function parseMirrorAuthDeepLink(rawUrl: string, fallbackLocale?: AppLocale): ParsedAuthDeepLink` (يرفض أي scheme غير `mirror:` أو host غير `auth` أو مسار غير `/callback`، ويُطهّر `next` بـ`sanitizeAuthRedirect` لمنع Open Redirect).

**بوابة تحقق Chunk 1:**
- `npm run typecheck` (`0`) · `npm run lint` (`0/0`) · `npm run security:check` (`0`) · `npm test` (`100%` شاملة اختبارات `routes` و`deep-link` و`SW skip`) · `npm run build` (Web القياسي) · **`npm run build:capacitor`** (إثبات خروج `out/index.html` و`out/ar/today/index.html` و`out/ar/goals/detail/index.html` و`out/ar/auth/callback/index.html` واستعادة `proxy.ts` و`app/auth/callback/route.ts` حتميًا مع `git status` نظيف).
- التزام محلي: `feat(v1.4): chunk 1 — dual next.js capacitor export, static routes, auth deep-link & sw guard`.

---

### الدفعة 2 (`Chunk 2`): طبقة `Capacitor 7 Android` + حواف Android 15 + مكدّس الرجوع الخماسي + `IME` + `Share` + `Lifecycle` + `Haptics`

**الملفات:**
- Install packages (عبر `npm install` مع `package-lock.json` نظيف بلا `--legacy-peer-deps`): `@capacitor/core@^7`, `@capacitor/cli@^7`, `@capacitor/android@^7`, `@capacitor/app@^7`, `@capacitor/browser@^7`, `@capacitor/status-bar@^7`, `@capacitor/splash-screen@^7`, `@capacitor/keyboard@^7`, `@capacitor/filesystem@^7`, `@capacitor/share@^7`, `@capacitor/haptics@^7`, `@capawesome/capacitor-android-edge-to-edge-support@^7`.
- Create: `capacitor.config.ts`, `android/` (عبر `npx cap add android` + تخصيص `AndroidManifest.xml`, `MainActivity.java`, `styles.xml` و`colors.xml` لشاشة الإقلاع `#080c10` وأيقونات التطبيق).
- Create: `lib/platform/system-bars.ts`, `lib/platform/back-handler.ts`, `lib/platform/keyboard.ts`, `lib/platform/file-io.ts`, `lib/platform/haptics.ts`, `components/providers/native-bridge-provider.tsx`.
- Modify: `app/globals.css` (`--safe-top`, `--safe-bottom`, `-webkit-tap-highlight-color: transparent`, `overscroll-behavior-y: none`, `select-none` للأزرار/التنقل فقط، وإخفاء الشريط السفلي عند `data-keyboard-open="true"`), `components/layout/app-shell.tsx` (تطبيق `var(--safe-top)` على الرأس و`max(var(--safe-bottom), 8px)` على الشريط السفلي + عرض شريط تنبيه الخروج الهادئ لمدة `2000ms`), `components/providers/theme-provider.tsx` (استدعاء `syncSystemBarsFromCss()` عند كل تغيير ثيم)، `components/providers/mirror-data-provider.tsx` (تصدير خطاف `onAppResume` لفحص عبور منتصف الليل + `AuthSessionManager` + `syncAll()` + إعادة فحص مؤقّت المدة الحي من `started_at`).
- Modify Overlays (تسجيل في `back-handler.ts` فقط — صفر تغيير سلوكي على الويب): `components/ui/select.tsx` (P1)، `components/ui/confirm-dialog.tsx` (P1)، `components/today/timer-review-dialog.tsx` (P1)، `components/layout/settings-sheet.tsx` (P2 + تبديل `file-io.ts` + مفتاح اختياري للـ`Haptics`)، `components/today/day-mark-sheet.tsx` (P2)، `components/goals/goal-pause-sheet.tsx` (P2)، `components/goals/link-action-sheet.tsx` (P2)، `components/import/v11-import-view.tsx` (استخدام `file-io.ts` لتصدير `.md` + `accept="application/json,.json"`).
- Modify: `lib/i18n/ar.json`, `lib/i18n/en.json` (مفاتيح: `pressBackAgainToExit`, `hapticsToggleLabel`, `hapticsToggleHint`, ومفاتيح OTA للدفعة 3 إن رغبت أو في Chunk 3 — بتطابق `100%` وصفر كلمات حكمية).
- Tests: `tests/unit/back-handler-and-native-ux.test.ts`

**الواجهات المقفلة (`Interfaces`):**
- `lib/platform/back-handler.ts`:
  - `export type BackOverlayPriority = 1 | 2;` (`1` = Dialog/Select، `2` = Bottom/Side Sheet)
  - `export function registerBackOverlay(id: string, priority: BackOverlayPriority, onClose: () => void): () => void`
  - `export function resolveHardwareBackAction(input: { pathname: string; locale: AppLocale; nowMs: number; lastExitPressMs: number | null; canGoBack: boolean; }): BackActionResult` (`close_overlay` | `navigate_back` | `navigate_today` | `prompt_exit` | `exit_app`)
- `lib/platform/file-io.ts`:
  - `export async function exportTextFile(params: { filename: string; content: string; mimeType: string; shareTitle?: string; }): Promise<{ ok: boolean; mode: 'web_download' | 'native_share' }>`
- `lib/platform/system-bars.ts`:
  - `export async function syncSystemBarsFromCss(theme: 'dark' | 'light'): Promise<void>`
- `lib/platform/haptics.ts`:
  - `export async function triggerLightHaptic(): Promise<void>` / `triggerMediumHaptic(): Promise<void>` (يحترم `mirror_haptics_enabled` و`prefers-reduced-motion` ويعمل فقط على Native Android).

**ضوابط `AndroidManifest.xml` المقفلة:**
- `android:launchMode="singleTask"` و`android:windowSoftInputMode="adjustResize"` على `MainActivity`.
- `intent-filter` مخصّص لـ`mirror://auth/callback`.
- `<queries>` صريح لـ`https` و`mailto` (Android 11+).
- الصلاحيات الوحيدة: `INTERNET` و`ACCESS_NETWORK_STATE` فقط!

**بوابة تحقق Chunk 2:**
- `npm run typecheck` · `npm run lint` · `npm run security:check` · `npm test` (شاملة اختبارات مكدّس الرجوع الخماسي و`file-io` و`haptics` و`system-bars`) · `npm run build` · `npm run build:capacitor` · `npx cap sync android`.
- التزام محلي: `feat(v1.4): chunk 2 — capacitor 7 android shell, edge-to-edge, 5-level back stack, ime & native share`.

---

### الدفعة 3 (`Chunk 3`): محرّك التحديث الهوائي الذاتي (`Self-Hosted OTA` عبر `@capgo/capacitor-updater` + `GitHub Releases`)

**الملفات:**
- Install: `@capgo/capacitor-updater@^7`
- Create: `lib/native/ota-updater.ts`, `lib/native/ota-types.ts`
- Modify: `capacitor.config.ts` (`plugins.CapacitorUpdater = { autoUpdate: false, resetWhenUpdate: false }`), `components/providers/native-bridge-provider.tsx` (استدعاء `notifyAppReady()` فور الإقلاع + فحص OTA غير معطّل بالخلفية عند الإقلاع والعودة من الخلفية بحد أقصى مرة كل 6 ساعات)، `components/layout/settings-sheet.tsx` (عرض شريط هادئ داخل «عن التطبيق» على أندرويد فقط عند جاهزية تحديث OTA: «تحديث جاهز (vX.Y.Z) — تطبيق الآن»، أو رابط APK عند تجاوز `minNativeVersion`)، `lib/i18n/ar.json`, `lib/i18n/en.json`.
- Tests: `tests/unit/ota-updater.test.ts`

**عقد ملف `ota-manifest.json` المقفل:**
```json
{
  "version": "1.4.0",
  "minNativeVersion": "1.4.0",
  "bundleUrl": "https://github.com/abdelrahmanshams200214-max/mirror/releases/download/v1.4.0/mirror-ota-v1.4.0.zip",
  "sha256": "<64-hex-sha256>",
  "apkUrl": "https://github.com/abdelrahmanshams200214-max/mirror/releases/download/v1.4.0/mirror-v1.4.0-release.apk",
  "publishedAt": "2027-01-02T00:00:00Z"
}
```

**قواعد الأمان والاستقرار في `lib/native/ota-updater.ts`:**
1. **`notifyAppReady()` الفوري:** يُستدعى مباشرةً عند إقلاع التطبيق السليم حتى يفعّل `@capgo/capacitor-updater` آلية **`Auto-Rollback`** تلقائيًا إذا تعطل أي تحديث جديد قبل الإقلاع.
2. **فحص Non-Blocking بمهلة `8000ms` وتخطٍ أوفلاين:** يُتخطّى فورًا إذا `!isNativeAndroid()` أو `!navigator.onLine`، ويستخدم `CapacitorHttp.get` (بمهلة `8000ms`) لتجاوز CORS في GitHub Releases.
3. **مقارنة SemVer حتمية + حارس `minNativeVersion`:**
   - إذا `compareSemver(currentNativeVersion, manifest.minNativeVersion) < 0` ← لا يُنزّل الـzip أبدًا، ويعيد حالة `native_apk_required` مع `manifest.apkUrl` (مُتحقَّق منه أنه `https://github.com/abdelrahmanshams200214-max/mirror/...` فقط!).
   - التحقق التشفيري من `sha256` (64 محرف hex صالح + تمريره كـ`checksum` إلى `CapacitorUpdater.download`).
4. **حارس المهام الجارية (`Active-Task Guard`):**
   - `canApplyOtaNow({ hasActiveTimer, isSyncing, isImporting, isRunningRestoreDrill })`: يمنع أي `reload` أو تطبيق فوري أثناء عمل مؤقّت أو مزامنة أو استيراد أو تمرين استعادة؛ يُكتفى بتنزيله في الخلفية وحفظه ليُطبّق في الإقلاع القادم أو بنقرة المستخدم على «تطبيق الآن».

**بوابة تحقق Chunk 3:**
- `npm run typecheck` · `npm run lint` · `npm run security:check` · `npm test` (اختبارات `ota-updater.test.ts`: `notifyAppReady`، تجاوز أوفلاين، مهلة `8s`، `minNativeVersion` gate، رفض رابط خارجي غير موثوق، رفض `sha256` تالف، `Active-Task Guard` مع مؤقّت/مزامنة، وتطبيق نظيف).
- التزام محلي: `feat(v1.4): chunk 3 — self-hosted github releases ota updater with sha256 & active-task guard`.

---

### الدفعة 4 (`Chunk 4`): توقيع `Release APK` و`R8/ProGuard` + خط `android-release.yml` + حارس الأذونات في `security:check` + التوثيق والبوابة الكاملة

**الملفات:**
- Create: `scripts/generate-ota-manifest.mjs`, `.github/workflows/android-release.yml`
- Modify: `android/app/build.gradle` (`signingConfigs.release` من متغيرات البيئة فقط + `minifyEnabled true` + `shrinkResources true` + `versionCode` الحتمي + `versionName` مطابق لـ`APP_VERSION`)، `android/app/proguard-rules.pro` (قواعد حفظ Capacitor/WebView/Capgo)، `.gitignore` (`*.jks`, `*.keystore`, `keystore.properties`, `android/app/build/`, `android/.gradle/`, `.capacitor-build-stash/`)، `scripts/security-check.mjs` (حارس الأذونات المحظورة في `AndroidManifest.xml` وحارس ملفات الـKeystore وحماية `android/` من تسريب الأسرار)، `lib/data/constants.ts` (ترقية `APP_VERSION` إلى `'1.4.0'` وتحديث اختبار النسخة)، `docs/DEPLOY.md` (توثيق خطوات توليد `Keystore` والأسرار الـ4 في GitHub Secrets، وإضافة `mirror://auth/callback` في Supabase، وإطلاق Tag `v1.4.0`).
- Tests: `tests/unit/ota-manifest-generator.test.ts` + اختبار `security-check` على الأذونات.

**تفاصيل `.github/workflows/android-release.yml`:**
- المشغّلات: `push.tags: ['v*']` + `workflow_dispatch` (مع مُدخل اختياري `version` للاختبار الجاف دون نشر).
- الخطوات: `checkout` ← `Node 22` + `npm ci` ← `typecheck` + `lint` + `security:check` + `Vitest` ← `npm run build:capacitor` (بمتغيرَي Supabase العامَّين من Secrets/Vars) ← `node scripts/generate-ota-manifest.mjs` (`mirror-ota-vX.Y.Z.zip` + `ota-manifest.json` بـ`SHA-256`) ← `npx cap sync android` ← `Java 21` + فك تشفير `ANDROID_KEYSTORE_BASE64` إلى ملف مؤقت يُمسح في `always()` ← `./gradlew assembleRelease` ← رفع `mirror-vX.Y.Z-release.apk` و`mirror-ota-vX.Y.Z.zip` و`ota-manifest.json` إلى `GitHub Release`!

**البوابة السداسية + إثبات التوافق المزدوج والتوقف المحلي (`HARD STOP`):**
1. `npm run typecheck` (`0`)
2. `npm run lint` (`0 / 0`)
3. `npm run security:check` (`0` مخالفات شاملة فحص `AndroidManifest.xml` و`android-release.yml` و`docs/`)
4. `npm test` (`100%`)
5. بناء الويب النظيف (`Remove-Item .next; npm run build`) + **`npm run test:e2e`** (`62/62` Playwright أخضر 100% — إثبات صفر كسر للويب!)
6. بناء أندرويد الساكن النظيف (`npm run build:capacitor` + `npx cap sync android` + `node scripts/generate-ota-manifest.mjs --dry-run`) مع إثبات `git status --short` نظيف تمامًا.
- التزام محلي فقط: `feat(v1.4): chunk 4 — signed release gradle, r8 proguard, android-release workflow & docs`.
- **توقف محلي (`HARD STOP`):** صفر `git push` وصفر دفع Tag `v1.4.0` قبل مراجعة `ui-visual-qa` على الويب (لإثبات صفر تراجع بصري) ثم تدقيق `mirror-auditor` (`Gemini Neon High`) حتى حكم **`GO ✅`**.
