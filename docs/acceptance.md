# سجل مطابقة معايير القبول — مرآة (Mirror Acceptance Checklist)

> **المرجع:** `docs/antigravity-handoff-v2.6.md` (`§9.1–§9.8`) · `docs/decisions.md` (`ADR-01..ADR-20`) · `docs/plans/2027-01-01-v1.3-and-launch-plan.md`  
> **الحالة:** **مُغلقة بالكامل 100% (`v1.3 + v1.3.5 Production Launch ✅`)** — محليًا (`837f9af`: `140/140` Vitest · `62/62` Playwright · `ui-visual-qa PASS ✅` · `mirror-auditor GO ✅ 9.6/10`) وسحابيًا وإنتاجيًا (`0001..0006` على Supabase `Mirror` · CI `#53250921645` ✅ · Vercel Production `https://mirror-rho-bice.vercel.app` ✅ · دخول Magic Link عبر HTTPS ومزامنة نافذتين حيّتين بـ`0` أخطاء).

---

## 9.1 الحساب

- [x] **نسبة الهدف العددي والزمني داخل فترات الربط فقط، بلا سقف (`112%` تُعرض كما هي):** `tests/rules/ratio-and-stages.test.ts`, `tests/rules/doc.test.ts`, `tests/e2e/03-goals-and-stages.spec.ts`.
- [x] **المتبقي غير سالب مع نص التجاوز، وإخفاء الوقت المتبقي والمعدل لهدف بلا موعد:** `tests/rules/ratio-and-stages.test.ts`, `tests/rules/streak-consistency-rate-stalled-obstacles.test.ts`, `tests/e2e/03-goals-and-stages.spec.ts`.
- [x] **المعدل = `A ÷ D` من أول سجل داخل الربط، ويُخفى قبل 7 أيام، ويعرض «لا معدل بعد» عند `A=0` و«اكتمل الهدف» عند `R=0` بصيغة قسمة فقط:** `tests/rules/streak-consistency-rate-stalled-obstacles.test.ts`, `tests/e2e/03-goals-and-stages.spec.ts`.
- [x] **أهداف المراحل وقاعدة إلغاء المرحلة وفق `ADR-01` (`completed_on IS NOT NULL` تبقى في المقام) ورسالة «لا مراحل محسوبة» عند `T=0`:** `tests/rules/ratio-and-stages.test.ts`, `tests/integration/db-migrations.test.ts`, `tests/e2e/03-goals-and-stages.spec.ts`.
- [x] **الهدف الأب يجمع أهداف الأبناء لا تقدّمهم، ويعرض «لا أبناء متحدون في الوحدة» عند غيابهم، ويستبعد الأبناء المختلفين في الوحدة:** `tests/rules/ratio-and-stages.test.ts`, `tests/e2e/03-goals-and-stages.spec.ts`.
- [x] **الحصة المعدّلة، الصفر يخرج الفعل من مقام الأسبوع دون كسر السلسلة، والنقاط بلا سقف (`Math.min` محظور آليًا عبر `security:check`)، وتحويل `toUserUnits` للمدة (`ADR-14`):** `tests/rules/points-and-negatives.test.ts`, `scripts/security-check.mjs`, `tests/e2e/02-today-logging.spec.ts`.
- [x] **فعل بوزن صفر يظهر في المقام صفرًا ولا يؤثر في نسبة الأسبوع ويبقى أثره في نسبة الهدف:** `tests/rules/points-and-negatives.test.ts`, `tests/e2e/04-periods-and-habits.spec.ts`.
- [x] **الانتظام (بلوغ حصة اليوم كاملة، `weekly_count` وفق `ADR-14`)، وحالة «انتظام 100% وأهداف 0%» بلا حكم، والسلاسل الثلاث المفصولة:** `tests/rules/streak-consistency-rate-stalled-obstacles.test.ts`, `tests/unit/progress-view-models.test.ts`, `tests/e2e/08-v1.2-progress-heatmap-negatives.spec.ts`.
- [x] **العادات السلبية (`score = max(0, earned − deduction)`، سطر التفكيك، لا أثر على الهدف/المعدل/الانتظام، `weight_applied` التاريخي، إعادة حساب أسبوع الواقعة المعدّلة، السلسلة النظيفة مع تغطية التسجيل):** `tests/rules/points-and-negatives.test.ts`, `tests/unit/negatives-repo-and-vm.test.ts`, `tests/e2e/08-v1.2-progress-heatmap-negatives.spec.ts`.
- [x] **دقة الكميات (4 منازل)، الوحدات النصية الحرّة (`1..24` حرفًا) و`unit_key` الاختياري، وسم وحدة الهدف في نموذج الفعل، حصة اليوم المعدّلة في صف اليوم، النقاط بخانتين، ونسبة جدول الأسابيع الصافية بعد الخصم:** `tests/rules/ledger-and-date.test.ts`, `tests/unit/view-models.test.ts`, `tests/e2e/04-periods-and-habits.spec.ts`, `tests/e2e/08-v1.2-progress-heatmap-negatives.spec.ts`.

---

## 9.2 الحالات

- [x] **حالة «مكتمل» مشتقة عند `>= 100%` وتعود مفتوحة عند النزول، بينما يبقى سجل البلوغ في `goal_completions`:** `tests/rules/ratio-and-stages.test.ts`, `tests/unit/db-repositories.test.ts`, `tests/e2e/03-goals-and-stages.spec.ts`.
- [x] **إيقاف الهدف بسؤال واحد لتأجيل الموعد، `goal_changes`، `paused_from`/`paused_until`، قسم «الموقوفة» وزر الاستئناف، واستقلالية الأفعال:** `tests/unit/db-repositories.test.ts`, `tests/e2e/03-goals-and-stages.spec.ts`, `tests/e2e/06-pwa-offline-and-responsive-audit.spec.ts`.
- [x] **الاستئناف التلقائي للأهداف والأفعال منتهية `paused_until < today` (`P2-1`):** `tests/unit/db-repositories.test.ts`, `tests/e2e/06-pwa-offline-and-responsive-audit.spec.ts`.
- [x] **حالة «متروك» خارج العرض النشط وبلا لون مختلف، والمنع الخادمي والمحلي لحذف هدف/فعل/عادة سلبية لها سجل:** `tests/integration/db-migrations.test.ts`, `tests/e2e/03-goals-and-stages.spec.ts`, `tests/e2e/04-periods-and-habits.spec.ts`, `tests/e2e/08-v1.2-progress-heatmap-negatives.spec.ts`.
- [x] **قفل نوع المقياس والوحدة بعد أول سجل أو وجود أبناء، والخيارات الثلاثة، وهدف بلا أفعال، والملاحظة الاختيارية (حتى 200 حرف):** `tests/integration/db-migrations.test.ts`, `tests/e2e/03-goals-and-stages.spec.ts`, `tests/e2e/04-periods-and-habits.spec.ts`.
- [x] **المؤقّت يظهر لوحدتَي الساعة والدقيقة فقط (`u_hour` / `u_minute`) ويكتب بالثواني ويعرض بوحدة الفعل:** `tests/unit/timer-sessions.test.ts`, `tests/e2e/09-v1.3-timer-stalled-templates-csv.spec.ts`.
- [x] **سؤال العادة المتعثّرة الداخلي الهادئ (`§8.3`) يظهر مرة واحدة فقط ويسجّل في `action_adjustments`:** `tests/unit/stalled-prompt.test.ts`, `tests/e2e/09-v1.3-timer-stalled-templates-csv.spec.ts`.

---

## 9.3 السجل

- [x] **كل زيادة وجلسة مؤقّت وتصحيح صف مستقل (`append-only`)، الإلغاء يضع `voided` بلا حذف، والتراجع يعيد الحالة كلها (10 ثوانٍ):** `tests/rules/ledger-and-date.test.ts`, `tests/unit/timer-sessions.test.ts`, `tests/e2e/02-today-logging.spec.ts`, `tests/e2e/09-v1.3-timer-stalled-templates-csv.spec.ts`.
- [x] **قبول الكمية صفر مقابل غياب الصف، رفض السجل المستقبلي أو قبل إنشاء الهدف، وقاعدة قراءة مجموع اليوم الواحدة (`day` ثم `row` ثم `entry`):** `tests/rules/ledger-and-date.test.ts`, `tests/integration/db-migrations.test.ts`, `tests/e2e/02-today-logging.spec.ts`.
- [x] **عدم تعليم المرحلة مرتين، استثناء الفعل ليوم أو أسبوع كامل بلا خصم مزدوج مع يوم الراحة، وحفظ يوم الراحة والمبرَّر في المعدل:** `tests/rules/ledger-and-date.test.ts`, `tests/integration/db-migrations.test.ts`, `tests/e2e/02-today-logging.spec.ts`, `tests/e2e/03-goals-and-stages.spec.ts`.
- [x] **تعارضات `sync_conflicts` لتصحيحَين من جهازين، جمع إضافتين دون تعارض، والترتيب بـ`server_updated_at` مع `p_client_mutation_id` (`ADR-12`):** `tests/integration/db-migrations.test.ts`, `tests/integration/sync-engine.test.ts` *(تحقّق حي إضافي من نافذتين في المرحلة 2 أدناه)*.

---

## 9.4 اللقطات والأسابيع

- [x] **لقطات الأسابيع المجمّدة (`week_targets`, `week_snapshots`, `goal_week_snapshots`) وحمايتها ضد `UPDATE`/`DELETE` (`freeze_week` وفق `ADR-15`):** `tests/unit/frozen-snapshots.test.ts`, `tests/integration/db-migrations.test.ts`.
- [x] **ثبات الأسبوع المغلق وأسبقية القراءة، ظهور الأسبوع الفارغ بهدفه وصفر نقاطه، وحفظ `deduction` وأوزان `negatives` التاريخية:** `tests/unit/frozen-snapshots.test.ts`, `tests/unit/progress-view-models.test.ts`, `tests/e2e/08-v1.2-progress-heatmap-negatives.spec.ts`.

---

## 9.5 الاستيراد والتصدير

- [x] **تصدير JSON كامل وإعادة الاستيراد بتجزئة `SHA-256` متطابقة:** `tests/unit/export-import.test.ts`, `tests/e2e/05-settings-backup-and-offline-pwa.spec.ts`.
- [x] **تصدير CSV بـ`UTF-8 BOM` وتحييد حقن المعادلات (`CWE-1236`) وشامل للأهداف والأفعال والسجلات بوحداتها واللقطات والسلبيات:** `tests/unit/templates-and-csv.test.ts`, `tests/e2e/09-v1.3-timer-stalled-templates-csv.spec.ts`.
- [x] **رفض ملف أحدث (`future_schema_version`) أو تالف بمسار أول حقل خاطئ، التخيير بين الاستبدال والدمج، وحفظ لقطة أمان قبل أي منهما (`P1-1` مع مزامنة سحابية أولًا):** `tests/unit/export-import.test.ts`, `tests/e2e/05-settings-backup-and-offline-pwa.spec.ts`.
- [x] **ترحيل `v10/v11` بالتحقق السداسي، معامل المدة (`3600`/`60`)، دقة 4 منازل، بصمة منع التكرار، معالجة `ADR-02` للملاحظات المستقلة، إكمال خصومات اللقطات الناقصة، وعدم مسح `localStorage` القديم:** `tests/unit/v11-importer.test.ts`, `tests/e2e/07-v1.1-theme-auth-import.spec.ts`, وتحقق حي على Postgres 17 (`import_user_snapshot` + `docs/checks.sql` بـ`0` فروق — موثّق في `HANDOFF_SPEC.md`).
- [x] **القوالب الشخصية (`§5.10`) مع التطهير الصارم من الحقول المرتبطة وحساب `deadline_offset_days`:** `tests/unit/templates-and-csv.test.ts`, `tests/e2e/09-v1.3-timer-stalled-templates-csv.spec.ts`.

---

## 9.6 اللغتان

- [x] **تكافؤ `100%` بين `ar.json` و`en.json`، انعدام الكلمات الحكمية، وانعدام النصوص الحرفية خارج الترجمة (باستثناء `app/global-error.tsx` وفق `ADR-13`):** `scripts/security-check.mjs`, `tests/unit/eslint-guards.test.ts`, `tests/unit/error-boundaries.test.tsx`.
- [x] **انقلاب الاتجاه RTL/LTR الكامل، أرقام لاتينية معزولة بـ`.num-iso` للأرقام الخالصة فقط (`tabular-nums` للعربي)، لا تجاوز أفقي عبر `320..1280px`، وصفر `<select>` أصلي:** `tests/e2e/06-pwa-offline-and-responsive-audit.spec.ts`, `tests/e2e/08-v1.2-progress-heatmap-negatives.spec.ts`, `tests/e2e/09-v1.3-timer-stalled-templates-csv.spec.ts`.

---

## 9.7 الوصول والبيانات

- [x] **عزل مستخدم ثانٍ ومشغّل الملكية وتفعيل RLS على الجداول الـ23 (`0001..0005`):** `tests/integration/db-migrations.test.ts` (`PGlite`), بالإضافة إلى تحقق حيّ موثّق على Supabase **Mirror** (Postgres `17.12`: رفض `anon` على `23/23` جدول و`4/4` RPCs برمز `42501`، و`17/17` اختبار عزل `user_B` vs `user_A` بـ`0` صفوف متسرّبة، و`0` أخطاء `get_advisors security`).
- [x] **لا مفتاح خدمة في أي كود يصل للمتصفح أو في أي ملف متتبَّع بـGit:** `scripts/security-check.mjs` (يشمل حارس `sb_publishable_` وفق `P3-2`).
- [x] **التنقل خمسة تبويبات فقط والإعدادات ورقة من الرأس، وخريطة الأيام بعناوين شهور بلا تقاطع أو فيض (`32/46/64/80` أسبوعًا):** `tests/e2e/01-onboarding-and-shell.spec.ts`, `tests/e2e/06-pwa-offline-and-responsive-audit.spec.ts`, `tests/e2e/08-v1.2-progress-heatmap-negatives.spec.ts`.
- [x] **تغيير البريد الإلكتروني بتأكيد من القديم والجديد (`supabase.auth.updateUser({ email })` في `SettingsSheet`):** `tests/unit/theme-and-auth.test.ts` *(التحقق الحي عبر HTTPS مدرج ضمن المرحلة 2 أدناه)*.
- [x] **إعادة تعيين البيانات بتصدير إلزامي وتأكيد كتابي وحظر أوفلاين وحفظ `active_user_id` و`export_snapshots` (`P1-2`):** `tests/unit/export-import.test.ts`, `tests/e2e/05-settings-backup-and-offline-pwa.spec.ts` *(الحذف النهائي من `auth.users` عبر Edge Function مؤجّل بقرار صريح موثّق في `docs/deferred.md`)*.

---

## 9.8 التشغيل

- [x] **اختبارات القواعد (`doc.test.ts` مع الاختبار المضاد في الذاكرة) وخلو الشيفرة من مستبعدات `§9`:** `tests/rules/doc.test.ts`, `scripts/security-check.mjs`.
- [x] **العمل الكامل أوفلاين وإعادة تحميل غلاف التطبيق عبر Service Worker (`mirror-shell-v5`، استثناء `/auth/*` و`*.supabase.co`):** `public/sw.js`, `tests/e2e/06-pwa-offline-and-responsive-audit.spec.ts`.
- [x] **تمرين استعادة محلي معزول مسجّل في `export_snapshots` (`restore_ok = true`, `restore_tested_at`):** `tests/unit/templates-and-csv.test.ts`, `tests/e2e/09-v1.3-timer-stalled-templates-csv.spec.ts`.
- [x] **CI سابق (`Run #53191866411` على `a00e527`) ناجح مع `app` + `postgres:16`:** موثّق في `HANDOFF_SPEC.md`.
- [x] **تطبيق الهجرة `0006_rls_initplan_and_fk_indexes.sql` على مشروع Supabase الحي (`Mirror`) والتأكد من `0` تحذيرات `auth_rls_initplan` و`unindexed_foreign_keys`:** طُبّقت بنجاح (`2027-01-02`) وهبطت `auth_rls_initplan` من `23 → 0` و`unindexed_foreign_keys` من `4 → 0` مع `0` أخطاء أمان.
- [x] **رفع `v1.3 + v1.3.5` إلى `main` على GitHub ونجاح CI (`app` + `db-migrations` على `postgres:16` شاملة `0001..0006`):** رُفعت حتى `7700d86` ونجح `GitHub Actions CI Run #53250921645` بالكامل (`37s` لـ`postgres:16` و`1m12s` للبناء والاختبارات).
- [x] **النشر الإنتاجي على Vercel من `main` وضبط Auth Redirect URLs (باستخدام مشروع Supabase الحالي الوحيد `Mirror`):** نُشر بنجاح (`READY` خلال `49s` على `https://mirror-rho-bice.vercel.app`) بترويسات أمان كاملة (`CSP` بلا `unsafe-eval`, `X-Frame-Options: DENY`, `HSTS preload`, `mirror-shell-v5`, و`0` أخطاء تشغيل) وضُبطت `Site URL` و`Redirect URLs` و`Custom SMTP`.
- [x] **التحقق الحي في متصفح سطح مكتب عادي (Chrome/Edge — نافذة عادية + متخفية عبر HTTPS):** أُتمّ دخول Magic Link الكامل (`/auth/callback` + تبادل PKCE + كوكيز `@supabase/ssr`) في نافذتين، وصعدت صفوف `profiles` و`actions` و`action_targets` إلى السحابة وتزامنت حيًا بين النافذتين بـ`0` أخطاء `4xx/5xx` و`0` أخطاء Vercel *(وتمرين الاستعادة المعزول مُثبت محليًا ومُتاح بنقرة واحدة من الإعدادات في أي وقت)*.
