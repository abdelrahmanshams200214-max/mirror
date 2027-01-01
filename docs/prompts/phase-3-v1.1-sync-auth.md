# البرومبت التقني التنفيذي — Milestone v1.1: Auth, `sync_seq` Sync Engine, Atomic `v10/v11` Migration & Calm Light Theme (المرحلة 3 — البرومبت #3)

> **الإصدار:** v1.1-LOCKED | **المسار:** `i:\Mirror` | **الحالة:** جاهز للتنفيذ المباشر بواسطة `mirror-executor`، يليه تدقيق إلزامي بواسطة `mirror-auditor`
> **المراجع الملزمة (بالأسبقية — ADR-17):**
> 1. `docs/decisions.md` (`ADR-01` حتى `ADR-18`)
> 2. `docs/spec-ar-v1.15.md` (`§5.5`, `§6 Step 5`, `§8.1`, `§11.2–§11.5`)
> 3. `docs/antigravity-handoff-v2.6.md` (`§4.1–§4.7` لخريطة ترحيل `v10/v11` والتحقق السداسي)
> 4. `HANDOFF_SPEC.md` و`AGENTS.md`

---

## الملخص المعماري السريع

- **الهدف:** ترقية الإصدار المحلي `v1.0` (`GO ✅`) إلى **إصدار `v1.1` السحابي المتعدد الأجهزة والجاهز للاستخدام اليومي الحقيقي** عبر 4 ركائز متكاملة:
  1. **الثيم الفاتح الهادئ (`ADR-18`):** وضعان هادئان (`داكن / فاتح / حسب الجهاز`) بتباين `WCAG 2.2 AA ≥ 4.5:1` وصفر ألوان حمراء ومنع وميض قبل الرسم عبر `public/theme-init.js` (بلا `dangerouslySetInnerHTML`).
  2. **المصادقة الاختيارية برابط البريد (`Magic Link` — `§6 Step 5`, `§11.3`):** بلا كلمة مرور، مع بطاقة لطيفة غير معترضة بعد أول تسجيل، ومدير جلسة (`Single-Flight Refresh` + منع طرد المستخدم أوفلاين + منع `Zombie Session`) وحماية `/auth/callback` ضد `Open Redirect`.
  3. **الرفع الأولي الذرّي ومحرك المزامنة (`lib/db/cloud-upload.ts`, `lib/db/sync.ts` — `ADR-04/06/12/16`):** تفريغ طابور `outbox` بترتيب `++seq` السببي + استدعاء `rpc('log_correction')` للتصحيحات حصرًا + سحب الفروقات عبر `sync_seq > cursor LIMIT 500` بلا ضياع عند تساوي التوقيت + عرض تعارضات `sync_conflicts` بهدوء في الإعدادات.
  4. **مستورد `v10 / v11` الذرّي وتقرير التحقق السداسي (`lib/import/`, `/[locale]/import`, `docs/checks.sql` — `§11.5`, `ADR-02`):** تحويل شرطي للمدة (`u_hour × 3600`, `u_minute × 60`، ورفض الوحدة المجهولة مع `duration`)، وبوابة فرق الصفر الخام، وحفظ الملاحظات اليتيمة (`ADR-02`)، وبصمة منع الازدواج.
- **بوابة التوقف الإلزامي (`HARD STOP`):** جميع الأعمال والالتزامات محلية فقط على فرع `main` داخل `i:\Mirror`. **ممنوع تمامًا** تنفيذ `git push` أو لمس أي مشروع Supabase حي أو تعديل هجرات `0001..0005`.

---

## المحور 1: نطاق المنتج، الأدوار، وتدفقات المستخدم (`Product Scope, Roles & User Journeys`)

### 1.1 الثيم الفاتح الهادئ (`ADR-18`)
1. **لوحة الألوان (`app/globals.css`):**
   - الإبقاء على توكنات الوضع الداكن كما هي افتراضيًا وداخل `html[data-theme="dark"]` (`color-scheme: dark`).
   - إضافة `html[data-theme="light"]` (`color-scheme: light`) بالقيم الدقيقة المقفلة في `ADR-18`:
     - `--bg: #f5f7fa;`
     - `--card: #ffffff;`
     - `--card2: #edf1f6;`
     - `--line: #d4dce6;`
     - `--txt: #111827;`
     - `--mut: #475467;`
     - `--dim: #526071;`
     - `--acc: #18794e;`
     - `--acc-fg: #ffffff;`
     - `--amber: #8a5a00;`
     - `--amber-fg: #ffffff;`
   - فحص أي ظل أو خلفية غامقة ثابتة (`bg-black/70` في خلفيات الأوراق تبقى ملائمة للـbackdrop، أما الأزرار والبطاقات والحدود فتستخدم حصريًا متغيرات `var(--*)` لتعمل بسلاسة في كلا الوضعين!).
2. **منع وميض المظهر قبل الرسم (`public/theme-init.js`):**
   - سكربت ساكن صغير (`≤ 25` سطرًا) يقرأ `localStorage.getItem('mirror-theme')` (`'dark' | 'light' | 'system'`، افتراضي `'dark'`)، يحسم المظهر الفعلي (`'dark'` أو `'light'`)، يضبط `document.documentElement.dataset.theme = resolved` و`document.documentElement.style.colorScheme = resolved`، ويحدّث `<meta name="theme-color">` (`#0a0d11` أو `#f5f7fa`).
   - يُحمّل في `app/[locale]/layout.tsx` عبر `<script src="/theme-init.js" />` في `<head>` مع `suppressHydrationWarning` على `<html>` — **ممنوع `dangerouslySetInnerHTML`**!
   - يُضاف `'/theme-init.js'` إلى `CORE_SHELL_URLS` داخل `public/sw.js` مع ترقية `CACHE_NAME` إلى `'mirror-shell-v2'` ليُحذف الكاش القديم تلقائيًا عند التفعيل.
3. **التحكم في المظهر (`ThemeProvider` + `AppShell` + `SettingsSheet`):**
   - زر تبديل سريع في الرأس (`data-testid="header-theme-toggle"`, `≥ 48×48px`) بأيقونة شمس/قمر واضحة يبدّل بين `dark` و`light` فورًا.
   - اختيار ثلاثي داخل `SettingsSheet` (`داكن / فاتح / حسب الجهاز` — `data-testid="settings-theme-select"` أو 3 أزرار متاحة).
   - حفظ التفضيل في `localStorage` (`mirror-theme`) وفي `db.meta` (`theme_preference`) والاستماع لـ`matchMedia('(prefers-color-scheme: dark)')` عند اختيار `'system'` مع تنظيف المستمع عند المغادرة.

### 1.2 المصادقة الاختيارية برابط البريد (`Magic Link` — `§6 Step 5`, `§11.3`)
1. **تحديث `proxy.ts`:**
   - تعديل `config.matcher` ليستثني `auth` صراحةً: `'/((?!api|auth|_next|_vercel|.*\\..*).*)'` حتى لا يُعيد `next-intl` توجيه `/auth/callback`.
   - تحديث كوكيز جلسة Supabase SSR بأمان داخل `proxy.ts` فقط عند توفر `NEXT_PUBLIC_SUPABASE_URL` و`NEXT_PUBLIC_SUPABASE_ANON_KEY` (وتجاهل هادئ بلا خطأ عند غيابهما أو انقطاع الشبكة).
2. **معالج عودة الرابط (`app/auth/callback/route.ts`):**
   - يقرأ `code` و`next` من `request.nextUrl.searchParams`.
   - **حماية صارمة ضد `Open Redirect` (`lib/auth/redirect.ts`):** دالة نقية `sanitizeAuthRedirect(next: string | null): string` تقبل فقط مسارًا نسبيًا يبدأ بـ`/ar` أو `/en` (لا يبدأ بـ`//`، ولا يحتوي على `\` أو `:` أو محارف تحكم) وتعود افتراضيًا إلى `'/ar/today'`.
   - إذا توفر عميل Supabase الخادمي و`code` صالح، ينفّذ `supabase.auth.exchangeCodeForSession(code)` ثم يوجّه إلى المسار المُعقّم؛ وعند غياب `code` أو خطأ التبادل يوجّه إلى `/${locale}/auth?status=invalid_link` دون كشف تفاصيل تقنية أو خطأ `500`.
3. **صفحة الحساب والدخول (`app/[locale]/auth/page.tsx` + `components/auth/auth-view.tsx`):**
   - صفحة كاملة هادئة (`§5.7`) بلا كلمة مرور: حقل بريد إلكتروني متحقق منه بـ`Zod`، زر «إرسال رابط الدخول»، عدّاد انتظار `60` ثانية قبل السماح بإعادة الإرسال (`Rate-Limit Guard`)، ورسالة هادئة واضحة عند الإرسال («أرسلنا رابط دخول إلى بريدك؛ افتحه من هذا الجهاز» — بلا كلمة «فشل» أو أي كلمة محظورة).
   - إذا لم تكن متغيرات Supabase مُعدّة في البيئة (وضع محلي صرف)، تعرض بطاقة هادئة تشرح أن المزامنة السحابية غير مُعدّة بعد وأن التطبيق يعمل بالكامل محليًا، مع رابط العودة لـ`/today`.
   - إذا كان المستخدم مسجّلًا بالفعل، تعرض بريده وحالة المزامنة وزر العودة لـ`/today`.
4. **بطاقة الحساب اللطيفة بعد أول تسجيل (`§6 Step 5`):**
   - في `components/today/today-view.tsx` (أسفل الأفعال، غير معترضة): تظهر فقط عندما:
     - المستخدم غير مسجّل الدخول (`!auth.user`)،
     - ولديه سجل واحد حيّ على الأقل،
     - ولم تُؤجّل وفق قاعدة `§6 الخطوة 5` (دالة نقية `shouldShowAccountPrompt()` في `lib/auth/account-prompt.ts`):
       - **التأجيل الأول («لاحقًا»):** تُخفى بقية الجلسة الحالية (`sessionStorage`) وتعود في الفتحة التالية (`snoozeCount === 1`).
       - **التأجيل الثاني فما فوق:** تسكت لمدة **7 أيام** (`snoozeUntil = addDays(today, 7)` في `db.meta`)، ثم تعود مرة كل أسبوع بلا إلحاح.
   - تحتوي زرين فقط: «أنشئ حسابًا» (يفتح `/[locale]/auth`) و«لاحقًا» (يسجّل التأجيل). لا تحجب أي وظيفة!
5. **مدير الجلسة (`lib/auth/session-manager.ts`):**
   - يراقب `supabase.auth.onAuthStateChange` ويجدّد التوكن بـ**طلب وحيد (`Single-Flight Refresh`)** حتى لا تتضارب طلبات متعددة.
   - **حماية الأوفلاين والـ`Zombie Session`:**
     - عند خطأ شبكة أو انقطاع الإنترنت (`!navigator.onLine` / `TypeError: Failed to fetch` / `AbortError`): **يُبقي الجلسة المحلية ولا يطرد المستخدم**.
     - عند رفض خادمي صريح (`401` / `403` / `refresh_token_not_found` / `invalid_grant`): ينهي الجلسة السحابية بنظافة دون مسح `IndexedDB` ويعرض سطرًا هادئًا في الإعدادات لإعادة الدخول (صفر `Zombie Session`).
6. **قسم الحساب والمزامنة والترحيل في `SettingsSheet`:**
   - عرض حالة الحساب (محلي فقط / مسجّل بالبريد).
   - مؤشر حالة المزامنة (`§11.4`): «متزامن» · «بانتظار الاتصال، N تغييرات» · «جارٍ المزامنة...» · «تعارض حُلّ في ...» (مع عرض تفاصيل التعارضين من `sync_conflicts.payload` بسطر هادئ وزر إخفاء/اطّلاع).
   - أزرار: «زامن الآن» · «تحميل البيانات من الخادم» · «استيراد من النسخة السابقة (`v10/v11`)» → `/[locale]/import` · «تسجيل الخروج» (مع تنبيه هادئ إن كان في `outbox` تغييرات غير مرفوعة، وممنوع مسح السجل المحلي بصمت دون اختيار المستخدم).
   - في «إعادة تعيين البيانات»: إذا كان المستخدم مسجّلًا ومتصلًا، يستدعي `rpc('reset_user_data', { p_confirm, p_export_snapshot_id })` بعد رفع/تأكيد صف `export_snapshots` أولًا ثم يفرّغ المحلي.

### 1.3 الرفع الأولي الذرّي (`lib/db/cloud-upload.ts` — `ADR-06`, `ADR-12`, `ADR-16 #3`)
- دالة `buildSnapshotRpcPayload(db, userId)` تُعدّ كائن `p_payload` مطابقًا تمامًا لعقد `0005_atomic_sync_and_import_rpcs.sql`:
  - حقل `profile` (كائن مفرد، وليس مصفوفة) لإعدادات `profiles`.
  - مصفوفات الجداول الـ22 الأخرى بأسمائها الدقيقة (`periods`, `goals`, `stage_items`, `actions`, `action_goal_links`, `action_targets`, `logs`, `week_targets`, `week_snapshots`, `goal_week_snapshots`, `goal_completions`, `day_marks`, `action_exceptions`, `goal_links`, `negative_habits`, `negative_occurrences`, `templates`, `timer_sessions`, `goal_changes`, `action_adjustments`, `export_snapshots`, `sync_conflicts`)، مع فرز `logs` (`entry` قبل `correction` بترتيب `seq, logged_at`) وإزالة `sync_seq`/`server_updated_at`.
- دالة `uploadLocalDataToCloud(db, transport, authUserId, onProgress)`:
  1. إذا لم توجد بيانات تحت `LOCAL_USER_ID` (سوى ملف فارغ بلا أهداف/أفعال/سجلات)، يحدّث `active_user_id = authUserId` ويسحب من السحابة مباشرة.
  2. إذا وُجدت بيانات محلية تحت `LOCAL_USER_ID`:
     - يستدعي `transport.uploadLocalSnapshot(payload)` (التي تستدعي `rpc('upload_local_snapshot', { p_payload })` في الإنتاج).
     - **فقط بعد نجاح الـRPC:** يعيد كتابة ملكية صفوف `LOCAL_USER_ID` في Dexie إلى `authUserId` داخل معاملة واحدة، يفرّغ `outbox` السابق (`clearLocalOutbox(db)` وفق `ADR-16 #3`)، يحفظ `active_user_id = authUserId` في `db.meta`، ثم يُشغّل `syncNow()` لسحب الطوابع الخادمية `sync_seq` ودمج أي بيانات سابقة على الحساب من جهاز آخر!
     - عند الفشل: لا يُعدّل `LOCAL_USER_ID` ولا يمسح أي صف محلي، ويُعيد حالة خطأ هادئة قابلة لإعادة المحاولة.
- **تحديث `loadAppState` و`MirrorDataProvider` وجميع المستودعات:** استخدام `activeUserId` الديناميكي (`getActiveUserId(db)` من `db.meta` ببديل `LOCAL_USER_ID`) في القراءة والكتابة بحيث يستمر عمل التطبيق بسلاسة تامة قبل وبعد تسجيل الدخول!

### 1.4 محرك المزامنة الأوفلاين (`lib/db/sync.ts` — `§11.4`, `ADR-04`, `ADR-12`, `ADR-16`)
1. **تجريد النقل (`SyncTransport` في `lib/db/sync-transport.ts`):**
   - واجهة نظيفة تفصل منطق المزامنة عن Supabase لتمكين اختبارات تكامل حقيقية لجهازين (`tests/integration/sync-engine.test.ts`):
     - `upsertRow(table, row)`
     - `softDeleteRow(table, rowId, deletedAt, updatedAt)`
     - `rpcLogCorrection(params)` (يطابق معاملات `public.log_correction` الـ10 في `0002_guards.sql`: `p_action_id`, `p_log_date`, `p_quantity`, `p_scope`, `p_supersedes`, `p_device_id`, `p_note`, `p_id`, `p_logged_at`, `p_client_mutation_id`)
     - `pullPage(table, afterSyncSeq, limit)` → يرجع الصفوف مرتّبة بـ `sync_seq ASC` بحد `500`
     - `uploadLocalSnapshot(payload)`
     - `importUserSnapshot(payload, mode)`
     - `resetUserData(confirmWord, exportSnapshotId)`
   - تنفيذ الإنتاج (`createSupabaseSyncTransport(supabase, userId)`): يستخدم العميل المتصفحي بمهلة `8s` ويطبّق `gt('sync_seq', afterSyncSeq).order('sync_seq', { ascending: true }).limit(limit)`.
2. **خوارزمية المزامنة (`MirrorSyncEngine` في `lib/db/sync.ts`):**
   - **قفل التشغيل الأحادي (`Single-Flight Mutex`):** يمنع تشغيل دورتَي مزامنة بالتوازي؛ إن طُلبت مزامنة أثناء جريان أخرى يُجدول تشغيلًا واحدًا بعدها.
   - **الخطوة 1 — دفع الطابور (`pushOutbox` بترتيب `++seq` السببي):**
     - يُعيد أي صف عالق في حالة `inflight` إلى `pending` عند بداية الدورة (حماية ضد إغلاق المتصفح وسط الدفع).
     - يقرأ `pending` و`failed` القابلة لإعادة المحاولة (`attempts < 5`) بالترتيب التصاعدي `seq`.
     - **قاعدة إلزامية:** `op === 'rpc_log_correction'` يستدعي `transport.rpcLogCorrection(...)` دائمًا (ولا يستخدم `upsertRow` أبدًا)؛ `op === 'soft_delete'` يستدعي `transport.softDeleteRow(...)`؛ `op === 'upsert'` يستدعي `transport.upsertRow(...)` بعد حذف `sync_seq` و`server_updated_at` من الحمولة حتى يضبطهما الخادم.
     - عند نجاح الدفع: يحذف الصف من `outbox` (`acknowledgeOutboxMutation`) ويحدّث الصف المحلي بالطوابع العائدة من الخادم إن توفرت.
     - عند خطأ شبكة: يوقف الدفع فورًا ويُبقي الصفوف بحالة `pending` (لا يحرق `attempts` بسبب انقطاع الإنترنت!).
     - عند خطأ خادمي غير شبكي (مثل تجميد أسبوع غير متطابق): يعلّمه `failed` مع زيادة `attempts` وحفظ `last_error` دون إيقاف المزامنة عن بقية الجداول المستقلة.
   - **الخطوة 2 — سحب الفروقات (`pullDelta` بصفحات `500` عبر `sync_seq`):**
     - ترتيب سحب الجداول يحترم التبعيات (`profiles` ← `periods` ← `goals` ← `stage_items` ← `actions` ← `action_targets` ← `action_goal_links` ← `logs` ← اللقطات ← الباقي ← `sync_conflicts`).
     - لكل جدول: يقرأ المؤشر `sync_cursor:<tableName>` من `db.meta` (افتراضي `0`)، ويكرر `pullPage(table, cursor, 500)` حتى يعود `< 500` صفًا.
     - يكتب كل صفحة في Dexie داخل معاملة واحدة مع تحديث `sync_cursor:<tableName>` إلى أعلى `sync_seq` في الصفحة (مع تجاهل أي صف له تعديل `pending` حاليًا في `outbox` منعًا للكتابة فوق عمل محلي لم يُدفع بعد).
     - يحفظ وقت آخر مزامنة ناجحة في `db.meta` (`last_sync_at`).
   - **سحب كامل لجهاز جديد (`pullFullFromCloud`):** يصفّر مؤشرات `sync_cursor:*` ويُشغّل `pullDelta` لجلب كامل الحساب بأمان.
3. **المحفّزات داخل `MirrorDataProvider` (`§11.4 #5`):**
   - عند الفتح (بعد تحميل الجلسة النشطة)، عند `visibilitychange` (عودة التبويب مرئيًا)، عند `online`، بـ`debounce` ثانيتين بعد أي كتابة تزيد `outbox`، وكل 5 دقائق أثناء بقاء التبويب مرئيًا (مع تنظيف كامل في `cleanup`).

### 1.5 مستورد `v10 / v11` الذرّي وتقرير التحقق السداسي (`§11.5`, `handoff §4`, `ADR-02`, `ADR-05 #5`, `ADR-06`)
1. **وحدة التحويل (`lib/import/v11-parser.ts`):**
   - التحقق الأولي: سقف `10MB` و`50,000` صف، فحص `FORBIDDEN_PROTO_KEYS` (`__proto__`, `constructor`, `prototype`)، التحقق من `v === 10 || v === 11`، ومن أن `goals` و`actions` مصفوفتان، وتفرّد المعرّفات، وصلاحية كل `actionId` في `rows` — مع تسمية **المسار الدقيق لأول حقل خطأ** عند الفشل.
   - خريطة المعرّفات (`oldId → uuid`): الحفاظ على أي UUID صالح كما هو، وتوليد UUID حتمي أو جديد لغيرها مع تمرير دالة توليد اختيارية للتحقق من الحتمية (المستوى 6)، وإعادة ربط كل المراجع (`periodId`, `parentId`, `goalId`, `mainGoalId`, `actionId`, `stage_id`, `supersedes[]`, `weekSnaps`, `exc`, `neg`, `timers`, `templates`).
   - **قاعدة تحويل المدة (`§11.5`, `§4.4 #1`):**
     - اشتقاق `unitKey = deriveUnitKey(unit)` دائمًا من نص `unit` (مع قبول `unitKey` الموجود فقط إذا وافق النص).
     - للكيانات التي مقياسها `duration`: `u_hour → ×3600`، `u_minute → ×60`، وأي وحدة أخرى مجهولة (`unitKey !== 'u_hour' && unitKey !== 'u_minute'`) **تُرفض** وتُدرج في التقرير قبل أي كتابة!
     - تطبيق المعامل على: `goals[].total`, `actions[].weekly`, `targetHist[].weekly`, `rows[].qty`, `weekSnaps.actions[].quota`, `actions[].step`, `templates[].total`, `templates[].actions[].weekly`, `templates[].actions[].step`.
     - عدم ضرب `points_weight`, `negative.weight`, `stages`, أو `count`.
     - معالجة المؤقّت العالق على وحدة غير الساعة/الدقيقة بعرضه في تحذيرات التقرير وتحويله بمعامل الساعة (`3600`) وفق `§4.3`.
   - **الوحدات الفارغة (`ADR-05 #5`):** هدف المراحل ذو الوحدة الفارغة يصبح `"مرحلة"` (`ar`) أو `"stage"` (`en`)؛ وغيرها `"مرة"` / `"time"`.
   - **ملاحظات الأيام والسبب `other` (`ADR-02`):**
     - `reason = 'other'` بلا ملاحظة مقبول تمامًا.
     - إذا وُجد تاريخ في `notes[date]` بلا مقابل في `reasons[date]` أو `rest[date]`: يُنشأ تلقائيًا صف `day_marks(kind='justified', reason='none', note=...)` وتُدرج كل تواريخه في مصفوفة `orphanedNotesPromoted` داخل تقرير الترحيل!
     - إذا وُجد تاريخ في `rest` و`reasons` معًا، يُقدَّم `justified` (`reasons`) لأنه يحمل السبب.
   - **لقطات الأسابيع الناقصة (`§7.6`, `§4.3 هـ`):**
     - التحقق أن كل مفتاح في `weekSnaps` يوافق `dayOfWeek(ws) === weekStart`؛ وإن خالف يُرفض ويُسمّى التاريخ ويُوقف الاستيراد.
     - إذا غاب `deduction` أو `negatives` في لقطة أسبوع، يُحسب `deduction` تلقائيًا من `negative_occurrences` ذلك الأسبوع وتُكمّل `negatives` بأوزان العادات السلبية الحيّة ويُذكر الأسبوع في `computedSnapshotDeductions` بالتقرير.
   - **الفترات، الروابط، السلبيات، والحقول المهملة:**
     - فحص عدم تداخل الفترات النشطة (`daterange '[]'`) ورفض الملف عند التداخل مع ذكر أسماء الفترتين.
     - تحويل `neg[date][id].r === 'tired'` إلى `'fatigue'`.
     - تخطي روابط `goal_links` التي لا تبدأ بـ`http://` أو `https://` وذكرها في `skippedItems`، وذكر أعلام `actions[].carried` و`meta.lastTab/lastDay/corrupt` في التقرير.
     - حساب **بصمة الاستيراد (`fingerprint`)**: `v11-import:v${v}:actions=${actions.length}:lastLog=${lastLogDate ?? 'none'}:${sha256.slice(0, 16)}` ومقارنتها بـ`export_snapshots.note` لرفض التكرار نفسه برسالة واضحة (مع السماح بالانتقال من `v10` إلى `v11` لأن `v` يتغيّر!).
2. **محرك التحقق السداسي (`lib/import/v11-verify.ts`):**
   - ينفّذ المستويات الستة كاملة قبل وأثناء الإتمام:
     1. **المستوى 1 (الأعداد):** مقارنة عدد كل جدول بين المصدر والمحوَّل بصفر فرق.
     2. **المستوى 2 (بوابة المجاميع الخام — حاجز إيقاف إلزامي):** لكل فعل، حساب مجموع `dayTotal` في المصدر (`× معامل المدة`) مقابل مجموع `dayTotal` في صفوف `logs` المحوَّلة؛ أي فرق `> 0` (بعد `r4`) يُوقف الاستيراد فورًا ويُسمّي الفعل والفرق!
     3. **المستوى 3 (عيّنة التدقيق لـ 10 أيام):** استخراج جدول يصل إلى 10 أيام مسجّلة (`date`, `actionName`, `sourceQty`, `canonicalQty`, `unit`, `source`) لمقارنته بورقة CSV البشرية.
     4. **المستوى 4 (الاشتقاق عبر `lib/calc`):** تشغيل `Calc.ratio.goal` و`Calc.points.score` على البيانات المحوّلة للتأكد من خلوها من `NaN` وسلامة النسب.
     5. **المستوى 5 (الفروق المتوقعة الموثّقة):** جدول الفروق المعلومة (تحويل الثواني، `goal_week_snapshots`، اللقطات المكملة، ملاحظات `ADR-02` اليتيمة، الروابط/الأعلام المتخطّاة).
     6. **المستوى 6 (الحتمية):** مُثبت باختبار وحدة يعيد التحويل مرتين بخريطة معرّفات ثابتة ويقارن الصفوف صفًّا بصف.
3. **شاشة الاستيراد (`app/[locale]/(app)/import/page.tsx` + `components/import/v11-import-view.tsx`) و`docs/checks.sql`:**
   - واجهة هادئة متكاملة (رفع ملف `.json` ← معاينة الأعداد والتواريخ والتحذيرات/الأخطاء + بصمة التكرار ← اختيار وضع `replace` أو `merge` وتأكيد صريح ← تنفيذ ذرّي محليًا في Dexie أو سحابيًا عبر `import_user_snapshot` عند تسجيل الدخول مع حفظ نسخة أمان قبل الاستيراد ← عرض وتنزيل تقرير الترحيل السداسي كاملًا).
   - إنشاء `docs/checks.sql` كاملًا ومطابقًا لاستعلامات التحقق في `handoff §4.6` (بدون أي أسرار أو معرّفات مشاريع!).

---

## المحور 2–11: الضوابط الملزمة (ملخّص تنفيذي)
- **حرّاس ESLint و`security:check` (صفر أخطاء، صفر تحذيرات، صفر `eslint-disable`):**
  - صفر `/`, `*`, `%`, `**`, `Math.*` داخل `app/` و`components/` (كل حساب أو تحويل في `lib/`).
  - صفر نصوص عربية/إنجليزية حرفية داخل JSX أو خصائص الوصول (كلها في `lib/i18n/{ar,en}.json` بتطابق `100%`).
  - صفر كلمات حكمية في `ar.json`/`en.json` (**تذكّر:** ممنوع `فشل` / `failed` / `failure` / `late` / `behind` — استخدم «تعذّر» / `Could not` / `Unable to`!).
  - صفر ألوان حمراء (`text-red-*`, `bg-red-*`, `border-red-*`, `#ef4444`, `#dc2626`) في الوضعين الداكن والفاتح.
  - صفر `dangerouslySetInnerHTML`, `eval`, `new Function`, `SUPABASE_SERVICE_ROLE_KEY`, أو `toISOString().slice(0,10)`.
  - صفر تسريب أسرار أو روابط Supabase حقيقية في أي ملف (بما فيها `docs/checks.sql`).
- **الأداء والذاكرة وإتاحة الوصول:**
  - أهداف لمس `≥ 48×48px`، دعم `RTL`/`LTR`، استخدام `tabular-nums` على الجمل المختلطة و`num-iso` على الأرقام الصرفة والتواريخ ISO فقط، وتنظيف كل مستمعي `matchMedia`, `visibilitychange`, `online`, و`setInterval` عند المغادرة.
- **ممنوع إظهار تبويب `التقدّم`** أو أي رابط ميت في `AppShell` (يبقى 4 تبويبات مكتملة حتى `v1.2`).
- **ممنوع تعديل أي ملف محمي** في `docs/` (ما عدا إضافة ملف جديد `docs/checks.sql` وتحديث `HANDOFF_SPEC.md` القسم 7) أو أي ملف في `supabase/migrations/0001..0005`.

---

## المحور 12: خطة الالتزامات وبوابة التحقق الإلزامي (`Hard Verification Gate`)

### 12.1 خطة الالتزامات المحلية المقترحة على `main`
1. `feat(v1.1-theme): calm light theme tokens, zero-flash theme-init.js & toggle (ADR-18)`
2. `feat(v1.1-auth): magic link auth flow, safe callback, session manager & post-first-log card`
3. `feat(v1.1-sync): atomic cloud upload, sync_seq delta engine, outbox RPCs & conflict UI`
4. `feat(v1.1-import): atomic v10/v11 JSON importer, 6-level verifier, UI & docs/checks.sql`
5. `test(v1.1): sync-engine multi-device, v11 importer, theme/auth & production e2e suites`
6. `docs(v1.1): update executor handoff status in HANDOFF_SPEC.md`

### 12.2 بوابة التحقق الآلي (يجب نجاح كل بند بـ 0 أخطاء قبل التوقف)
1. `npm run typecheck` (`0` أخطاء).
2. `npm run lint` (`0` أخطاء، `0` تحذيرات، `0` `eslint-disable`).
3. `npm run security:check` (`0` مخالفات، تطابق `i18n` `100%` شاملًا `docs/checks.sql` و`public/theme-init.js` و`public/sw.js`).
4. `npm test` (`100%` نجاح يشمل كل اختبارات `v1.0` الـ73 + 3 ملفات اختبار جديدة قوية):
   - `tests/integration/sync-engine.test.ts` (عميلان مستقلان، 10 كتابات أوفلاين → مزامنة، سحب `650` صفًا متساوي التوقيت على صفحتين `500 + 150` بلا فقد، تومبستون، تصحيحان متزامنان يسجّلان `sync_conflicts` مع عدم تكرار `p_client_mutation_id`، واختبار فشل الرفع الأولي بلا ضياع بيانات محلية).
   - `tests/unit/v11-importer.test.ts` (تحويل `u_hour × 3600` و`u_minute × 60`، رفض وحدة مجهولة مع `duration`، ملاحظات `ADR-02` اليتيمة، `other` بلا ملاحظة، `tired → fatigue`، إكمال لقطة أسبوع ناقصة، رفض لقطة بتاريخ غير بداية أسبوع، بوابة فرق الصفر الخام، بصمة منع الازدواج ونجاح `v10 → v11`، وإثبات الحتمية المستوى 6).
   - `tests/unit/theme-and-auth.test.ts` (قواعد `sanitizeAuthRedirect` ضد `//evil.com` و`https://evil.com` و`/\evil`، منطق `shouldShowAccountPrompt` لدورة التأجيل، منطق `session-manager` أوفلاين مقابل `401/403`، وتفضيلات `dark/light/system`).
5. `npm run build` (`0` تحذيرات).
6. `npm run test:e2e` (اجتياز كل اختبارات `v1.0` الـ46 + اختبارات `v1.1` الإنتاجية الجديدة في `tests/e2e/07-v1.1-theme-auth-import.spec.ts`):
   - تبديل المظهر `داكن ← فاتح ← حسب الجهاز`، ثباته بعد Reload، وفحص `0` أخطاء Console و`0` تمرير أفقي و`0` مخالفات CSP في **الوضع الفاتح والداكن** على `390×844` و`1280×800` باللغتين `AR` و`EN`.
   - صفحة `/ar/auth` و`/en/auth` (تحقق البريد والعودة الهادئة) وحماية `/auth/callback?next=//evil.com` (توجيه آمن إلى `/ar/auth?status=invalid_link` أو `/ar/today` وليس موقعًا خارجيًا أبدًا).
   - مسار `/ar/import` كاملًا بملف `v11` حقيقي (يحوي `duration` بساعة ودقيقة + `count` + `stages` + `notes` يتيمة `ADR-02` + `neg` بـ`tired` + `weekSnaps` ناقصة): معاينة ← استيراد ← تقرير التحقق السداسي (فرق صفر) ← ظهور البيانات في اليوم والأهداف ← رفض إعادة الاستيراد المكرر ← رفض ملف تالف مع ذكر المسار الأول!
   - نجاح اختبار `PWA Offline Reload` بعد تحديث الكاش إلى `mirror-shell-v2` وتضمين `theme-init.js`.

### 12.3 التوقف المحلي (`HARD STOP`)
- حدّث سطر `المنفّذ (mirror-executor)` في القسم 7 من `HANDOFF_SPEC.md` بنتائج الالتزامات وأرقام الاختبارات الفعلية.
- تحقّق أن `git status --short` فارغ وأن جميع الملفات المحمية لم تُمس.
- **توقّف محليًا فورًا** وأعد تقرير التحقق الكامل للمنسّق لتشغيل جولة التدقيق الأمني والمنطقي بواسطة `mirror-auditor`.
