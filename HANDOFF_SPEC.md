# وثيقة الربط الموحّدة — HANDOFF_SPEC.md

> آخر تحديث: 2026-12-27 | الإصدار المستهدف: **Phase 1 (الأساس قبل v1.0)** | حالة الإصدار: **CONDITIONAL GO ⚠️ (0 P0 · 3 P1 مفتوحة للإغلاق السريع بواسطة شات 2)**

## 0. خريطة التنسيق بين الشاتات الثلاثة (Multi-Chat Coordination)

| الدور | معرّف المحادثة (`Conversation ID`) | المسؤولية الحصرية |
| :--- | :--- | :--- |
| **شات 1 — المفكّر والمخطّط** | `91ed77e4-d963-4013-88c8-319c1b3e6c41` | المعمارية، حسم القرارات (`docs/decisions.md`)، كتابة الخطط (`docs/plans/`) وبرومبتات المراحل (`docs/prompts/`)، وتحديث نطاق `HANDOFF_SPEC.md`. لا يكتب كود منتج. |
| **شات 2 — المنفّذ** | `e3228a37-a1bc-4e4f-b20d-a90d435ebec5` | تنفيذ النطاق المعتمد في `HANDOFF_SPEC.md` و`docs/prompts/phase-1-foundation.md` محليًا داخل `i:\Mirror`، تشغيل بوابة التحقق، تحديث سطره في القسم 7، والتوقف محليًا قبل أي `push`/نشر. |
| **شات 3 — المشرف المدقّق** | `c3af9554-8a51-4ed0-b8ab-2d1813cc504a` | **وضع القراءة والتدقيق فقط (Read-Only):** فحص الكود والـSQL والاختبارات والـ`git diff` والأمان والواجهة ضد هذه الوثيقة و`spec-ar-v1.15.md`، إصدار حكم `GO / CONDITIONAL GO / NO-GO` وتقرير `P0/P1`، وتحديث سطره في القسم 7 (أو تسليم الملخص لتحديثه). |

**الوثائق المرجعية الملزمة داخل `i:\Mirror` (مرتّبة بالأسبقية — ADR-17):**
1. سجل القرارات المعمارية (`docs/decisions.md` — `ADR-01` إلى `ADR-17`): له الأسبقية الحاسمة في **البنود المحسومة فيه صراحةً** كتصحيح معتمد للتعارضات والثغرات.
2. المواصفة المرجعية (`docs/spec-ar-v1.15.md`): المرجع الأعلى في كل قاعدة سلوكية وحسابية عدا ما صحّحته `decisions.md`.
3. البرومبت التقني التنفيذي المقفل للمرحلة الحالية: `docs/prompts/phase-1-foundation.md` (الإصدار النهائي المقفل v2.0).
4. خطة التنفيذ الشاملة (المنهجية أ — `v1.0 → v1.3`): `docs/plans/2026-12-27-mirror-master-plan.md`
5. سجل التنسيق المغلق لمرحلة 0: `docs/coordination/phase-1-alignment.md`
6. مرجع التسليم السابق: `docs/antigravity-handoff-v2.6.md`
7. مرجع السلوك واللغة البصرية والقاموس فقط (محفوظ محليًا ومستبعد بـ`.gitignore` من الرفع العام — ممنوع تعديله أو حذفه): `docs/legacy-mvp/habits-11h.html`

---

## 1. بطاقة المشروع (Project Card)
- **اسم المشروع وهدفه في سطرين:** **«مرآة – Mirror»**، تطبيق ويب ثنائي اللغة (عربي/إنجليزي) لتتبّع الالتزام بالأهداف والعادات اليومية بمبدأ **«مرآة لا مستشار»**: يربط الأفعال اليومية بالأهداف الطويلة ويشتق النسبة والمتبقي ومعدل الوصول والانتظام والسلاسل والنقاط من دفتر سجل إضافي صادق بلا حكم أو لوم أو نصيحة.
- **الجمهور المستهدف والمنصات:** مستخدم فردي يومي على الهاتف والحاسوب — **Web PWA متجاوب (Mobile-First + Desktop)** يعمل بلا اتصال ويزامن عبر أجهزته.
- **التقنيات والأدوات المعتمدة (Tech Stack — ADR-03 وADR-13):** نطاقات متوافقة `Next.js ^16` (آخر مستقر `16.5.x`, App Router) + `React ^19` + `TypeScript Strict` + `Tailwind CSS ^4` + `next-intl ^4` (AR RTL / EN LTR + خطوط مدمجة محليًا `@fontsource-variable/noto-sans-arabic` و`@fontsource-variable/inter`) + `Dexie ^4 (IndexedDB)` + `Supabase (PostgreSQL + RLS + Magic Link Auth)` عبر `@supabase/supabase-js ^2` و`@supabase/ssr` + `Zod` + `Vitest` + `fake-indexeddb` + `Playwright` (تُثبّت الإصدارات الفعلية في `package-lock.json` عبر `npm ci` بلا `--legacy-peer-deps`).
- **بيئة البناء والنشر:** مستودع GitHub عام باسم `mirror` داخل `i:\Mirror` (`abdelrahmanshams200214-max/mirror`) + `GitHub Actions CI` + `Vercel` + `Supabase` (مع فحص `docs/` والملفات المتتبّعة ضد أي أسرار أو PII قبل أي `push`، وتخزين غلاف الـ PWA عبر Service Worker يُفعّل في v1.0 وفق ADR-11).

---

## 2. النطاق المعتمد لهذا الإصدار (In-Scope — Phase 1 ONLY)
> **التفاصيل التقنية والأسماء والاختبارات الصارمة موجودة بالكامل في `docs/prompts/phase-1-foundation.md`.**

1. **Task 1.1 — التأسيس والقواعد وحراس الجودة وCI (مع Commit 0 لملفات التوثيق):**
   - إضافة `docs/legacy-mvp/` إلى `.gitignore` (دون حذف الملف محليًا)، وتنفيذ `Commit 0` لملفات التوثيق المعتمدة، ثم تهيئة `Next.js ^16` (`proxy.ts` وليس `middleware.ts`) + `TS Strict` + `Tailwind ^4` + `next-intl ^4` (`ar` RTL / `en` LTR و`404` لغيرهما) + الخطوط المحلية المدمجة + `manifest.ts` + ترويسات الأمان وCSP بلا `unsafe-eval` + `app/[locale]/error.tsx` + `app/global-error.tsx` (مع اختبارها منفردة بلا Provider).
   - كتابة `AGENTS.md` و`.agents/rules/{invariants,calculation,sql,ui}.md` وقواعد `eslint.config.mjs` الحارسة الـ4 + اختبارها السلبي/الإيجابي في `tests/unit/eslint-guards.test.ts`.
   - صفحة تأسيسية نظيفة على `/ar` و`/en` + `.github/workflows/ci.yml` (شاملةً وظيفة `postgres:16` لتنفيذ الهجرات) + `npm run security:check` (يشمل `docs/`) + `.env.example` + `docs/DEPLOY.md` (مع ADR-11).
2. **Task 1.2 — هجرات Supabase الصلبة (`0001..0005`) وعميل Supabase:**
   - `0001_schema.sql`: الـ23 جدولًا + `global_sync_seq` + `server_updated_at` و`sync_seq` وفهارس `(user_id, sync_seq)` + `client_mutation_id` (فهرس فريد جزئي) على `logs` + `unit` (1..24) + `periods_no_overlap` + `periods_main_goal_fk DEFERRABLE` + `logs_one_per_stage` + قيد `day_marks` (`rest` بلا سبب / `justified` بسبب).
   - `0002_guards.sql`: جميع الحرّاس المُصلَحون (ADR-01/05/12/15): `set_updated_at`, `set_server_stamp` (23 جدولًا), `assert_same_owner` الموسّع, `check_goal_hierarchy` بالاتجاهين, `lock_measure_type` (شاملًا `action_goal_links` و`OLD.goal_id`), `check_link` (فك الربط + `app.snapshot_restore` المحصور), `reject_future_log`, `validate_profile_timezone` (`pg_timezone_names`), `sync_stage_total` (`§10.9`), `freeze_week` (`BEFORE UPDATE OR DELETE` على الجداول الثلاثة `week_targets`/`week_snapshots`/`goal_week_snapshots`), `prevent_hard_delete` + حماية الدفتر والتدقيق و`profiles` و`logs` الثابتة، و`log_correction` RPC بعدم تكرار (`p_client_mutation_id`) ومطابقة النطاق + `REVOKE ALL FROM PUBLIC, anon` و`SET search_path = public`.
   - `0003_rls.sql`: RLS على الـ23 جدولًا + سحب صلاحيات `anon` عن الجداول والتسلسل + منح `authenticated`.
   - `0004_auth_profile_trigger.sql`: `handle_new_user()` (`SECURITY DEFINER SET search_path = public` + `REVOKE ALL FROM PUBLIC, anon, authenticated`).
   - `0005_atomic_sync_and_import_rpcs.sql`: `import_user_snapshot`, `upload_local_snapshot`, `reset_user_data(p_confirm, p_export_snapshot_id)` بصلاحية `SECURITY INVOKER SET search_path = public`، و`pg_advisory_xact_lock`، وفرض `auth.uid()`، وسقف `10MB`/`50,000` صف، وإعادة ضبط `allow_account_reset` و`snapshot_restore` إلى `'off'` فورًا، وحذف عكسي يحترم `ON DELETE RESTRICT` وإدراج `periods`/`goals`/`logs` بترتيب آمن.
   - `lib/supabase/{types,client,server}.ts` + اختبارات `tests/integration/db-migrations.test.ts` (فحص بنيوي + تشغيل فعلي عبر `PGlite` إن دعم `btree_gist` أو ما عداه + توثيق الفجوة، مع وظيفة `postgres:16` في CI).
3. **Task 1.3 — طبقة الحساب النقية (`lib/calc/`) واختبارات قواعد الوثيقة (`tests/rules/`):**
   - جميع وحدات `lib/calc/` النقية الـ15 مع `toUserUnits()` في `units.ts` (`ADR-14` لمنع انفجار النقاط `3600×`/`60×`) وحسم `weekly_count`/`interval_days`/`EPSILON = 1e-4`/الفعل المعطّل.
   - `tests/rules/manifest.ts` + `tests/rules/doc.test.ts` (`normalizeWhitespace` + الاختبار المضاد في الذاكرة) + ≥ 120 تأكيدًا متميزًا (شاملًا اختبار الثواني `28800s/36000s` + حارس غياب `Math.min` في `points.ts` و`ratio.ts`).
4. **Task 1.4 — التخزين المحلي `Dexie` والطابور الصادر `Outbox` والمستودعات (`lib/db/`, `lib/data/`):**
   - `lib/db/schema.ts` (Dexie v1 بـ23 جدولًا + `outbox` بمفتاح تصاعدي `++seq` و`&client_mutation_id` وقيم `op: 'upsert' | 'soft_delete' | 'rpc_log_correction'` + `meta`)، `LOCAL_USER_ID` الثابت، قصر `softDelete` على الجداول الـ12 (`voidLog`, `closeLink`, `discard` لغيرها)، إنشاء `action_targets` ذرّيًا في `actionsRepository.create()`، `Zod` + تطبيع `٠-٩/۰-۹/٫`، `dev-seed.ts`، و`tests/unit/db-repositories.test.ts` (`fake-indexeddb`).

---

## 3. خارج النطاق (Out-of-Scope — ممنوع إضافته في Phase 1)
- **شاشات التطبيق الإنتاجية:** شاشة اليوم، الأهداف، الفترات، العادات، الإعدادات، أول استخدام، التقدّم، العوائق، المؤقّت، القوالب ← مؤجلة إلى `v1.0 → v1.3` (البرومبتات #2 إلى #5).
- **المصادقة الحية ومحرك المزامنة الشبكي ومستورد `v10/v11`:** ← مؤجلة إلى `v1.1` (البرومبت #3).
- **المستبعدات الدائمة بالدستور (`spec-ar-v1.15 §9`):** أي إشعارات (Push/Email/SMS)، ذكاء اصطناعي، مدير مهام/صندوق مهام، شاشة مراحل مستقلة، مشاركة اجتماعية، مكتبة قوالب عامة، تكامل تقويم، PDF، تحليلات سلوكية.
- **النشر والرفع الحي:** ممنوع `gh repo create` أو `git push` أو تطبيق هجرات على Supabase حي قبل حكم `GO` من شات 3 وموافقة المستخدم الصريحة.

---

## 4. المناطق المحمية والثوابت (Protected Zones & Non-Negotiables)
- **ملفات ومجلدات ممنوع تعديلها أو حذفها (Read-Only Reference):**
  - `docs/spec-ar-v1.15.md`
  - `docs/antigravity-handoff-v2.6.md`
  - `docs/legacy-mvp/habits-11h.html`
  - `docs/decisions.md`
  - `docs/plans/2026-12-27-mirror-master-plan.md`
  - `docs/prompts/phase-1-foundation.md`
- **ثوابت هندسية وسلوكية لا تُخترق:**
  1. مبدأ «مرآة لا مستشار» (`§1.2`): صفر كلمات حكمية في `ar.json`/`en.json`، صفر لون أحمر تحذيري، ثيم داكن هادئ (`#0a0d11` / `#12171f` / `#7b8798` تباين ≥ 4.9:1 / `#4cc98d` مع `--acc-fg:#0a0d11` و`--amber:#d8a94e` مع `--amber-fg:#0a0d11` — ملاحظة للمدقّق: لا يوجد وضع نهاري في الإصدار الأول بقرار التصميم المرجعي).
  2. صفر عمليات حسابية على أرقام التطبيق داخل `app/` أو `components/` (تُفرض بـ ESLint)، واستثناء `app/global-error.tsx` صراحةً من حظر النصوص الحرفية لأنها تعمل خارج `NextIntlClientProvider` (ADR-13)، وصفر قيم مشتقة محفوظة في القاعدة عدا اللقطات المجمّدة و`goal_completions`.
  3. ترحيلات SQL إضافية آمنة فقط (`Additive & Idempotent`) — ممنوع `DROP`/`TRUNCATE` عشوائي أو تعديل هجرة منشورة.
  4. RLS + `assert_same_owner` + `anon` revoked على الـ23 جدولًا، وصفر مفاتيح خدمة في كود المتصفح.
  5. توقيت `IANA` صريح (`Africa/Cairo` افتراضيًا) — ممنوع `toISOString().slice(0,10)` لليوم المحلي.
  6. بوابة التوقف المحلي: التوقف الكامل قبل أي `git push` أو نشر سحابي أو تعديل قاعدة حية.

---

## 5. الأدوار والصلاحيات والأصول الحرجة (Roles & Crown Jewels)
| الدور | ما يملك فعله | الممنوع عنه خادمياً (403 / RLS) |
| :--- | :--- | :--- |
| **`anonymous_local`** (قبل إنشاء حساب) | القراءة والكتابة محليًا 100% في `IndexedDB/Dexie` (بدون بريد أو شبكة) | محظور كليًا من كل جداول `public.*` في Supabase (`REVOKE ALL FROM anon`) |
| **`authenticated_owner`** (مسجّل عبر Magic Link) | قراءة وكتابة وحذف ناعم لصفوفه فقط (`user_id = auth.uid()` و`profiles.id = auth.uid()`)، واستدعاء `log_correction` و`import_user_snapshot` و`upload_local_snapshot` و`reset_user_data` لبياناته فقط | ممنوع من قراءة/تعديل/ربط أي صف لمستخدم آخر (`RLS` + `assert_same_owner` خطأ `42501`)، وممنوع من الحذف النهائي لما له سجل، وممنوع من تعديل أسبوع مغلق، وممنوع من تسجيل يوم مستقبلي أو تعديل `measure_type`/`unit` بعد أول سجل |
| **`service_role`** (CI / خادم فقط) | تطبيق الهجرات والنسخ الخادمية | محظور وجوده أو استيراده في أي كود يصل للمتصفح أو في `.env.example` |

- **الأصول الحرجة للتدقيق أولاً (Crown Jewels لـ شات 3):**
  1. **عزل البيانات والعلاقات في SQL (`0001..0005`):** RLS على الـ23 جدولًا + `assert_same_owner` (بما فيها `goals.period_id`, `periods.main_goal_id`, `timer_sessions.log_id`) + `SECURITY DEFINER` مع `SET search_path = public` في `0004` + أمان `0005` RPCs ضد حقن `user_id` أو تجاوز `auth.uid()`.
  2. **صدق المحرك الرياضي (`lib/calc/` + `tests/rules/`):** مطابقة `§4` و`§7` و`§8.3` و`§8.4` و`§10.9` و`§12.5/12.6`، عدم وجود `Math.min` في النقاط، وعدم قصّ سجل الهدف على تاريخ الفترة، ونجاح الاختبار المضاد في `doc.test.ts`.
  3. **سلامة التوقيت والدقة:** `numeric(14,4)` للكميات، تحويل المدة للثواني (`hour=3600`, `minute=60`)، غياب `toISOString().slice(0,10)`، وتطبيع الأرقام العربية `٠-٩`.
  4. **موثوقية الأوفلاين والـ`sync_seq`:** ذرّية الكتابة مع `outbox` (`client_mutation_id`)، عدم فقدان الصفوف المتساوية التوقيت عبر `global_sync_seq`، وأمان `freeze_week` و`check_link` مع إعادة المحاولة وفك الربط.
  5. **الأمان الساكن واللغة:** خلو الحزمة من الأسرار و`dangerouslySetInnerHTML`/`eval`، وخلو `ar.json`/`en.json` من الكلمات المحظورة.

---

## 6. شروط القبول قبل التسليم للمدقّق (Definition of Done — Phase 1)
- [ ] نجح `npm ci` (بلا `--legacy-peer-deps`) و`npm run typecheck` و`npm run lint` (بصفر تحذيرات و`eslint-disable` غير مبرر) + `tests/unit/eslint-guards.test.ts` (إثبات فاعلية القواعد الـ4 سلبيًا وإيجابيًا) + `npm run security:check` (شاملًا مسح `docs/`) + `npm run build` (بلا تحذيرات إهمال `proxy.ts`).
- [ ] نجح `npm test` بالكامل: ≥ 120 تأكيدًا متميزًا في `tests/rules/` (شاملًا اختبار الثواني `28800s/36000s` ← `20/16` و`14/16 = 88%` و`ADR-14`) + نجاح `doc.test.ts` (`normalizeWhitespace` + الاختبار المضاد في الذاكرة) + حارس غياب `Math.min` في `points.ts` و`ratio.ts` + `db-migrations.test.ts` (`PGlite` + بنيوي + وظيفة `postgres:16` في CI) + `db-repositories.test.ts` (`fake-indexeddb`: rollback، `++seq`، `softDelete` للـ12، تطبيع `٠-٩/۰-۹/٫`، `dev-seed` بلا `NaN`) + اختبار `GlobalError` منفردًا بلا Provider.
- [ ] فحص تشغيل الإنتاج الفعلي (`npm run start`) لـ`/ar` (`RTL`) و`/en` (`LTR`) على `320px` و`390×844` و`1280×800` + `404` على `/fr`: صفر أخطاء Console، صفر مخالفات CSP (بلا `unsafe-eval`)، صفر طلبات خطوط خارجية، `/manifest.webmanifest` (`200 OK`)، أهداف لمس `≥ 48×48px`، تباين `≥ 4.5:1`، وصفر تمرير أفقي.
- [ ] التحقق من `app/[locale]/error.tsx` و`app/global-error.tsx` وترويسات الأمان في `next.config.ts` وتوثيق `ADR-11` في `docs/DEPLOY.md` وعرض `git ls-files docs/`.
- [ ] جميع الملفات المحمية في `docs/` لم تُمس، `git status --short` فارغ، والالتزامات المحلية (`Commit 0` + `Tasks 1.1 → 1.4`) نظيفة دون أي `git push`، وسطر شات 2 محدّث في القسم 7.

---

## 7. سجل التسليم بين الشاتات الثلاثة (Handoff Log)
- **شات 1 (المخطط — `91ed77e4-d963-4013-88c8-319c1b3e6c41`):**
  - `2026-12-27`: تم تحليل المواصفة `v1.15` وملف التسليم `v2.6` ونموذج `habits-11h` (نجح `359/359` في الاختبار الذاتي مع رصد 7 عيوب سلوكية و7 ثغرات SQL/Sync).
  - تم اعتماد **المنهجية أ (4 إصدارات متدرجة)** وتثبيت القرارات في `docs/decisions.md`، والخطة الشاملة في `docs/plans/2026-12-27-mirror-master-plan.md`، وبرومبت التنفيذ في `docs/prompts/phase-1-foundation.md`.
  - `2026-12-27` (إغلاق Stage 0 Alignment): تم دمج مخرجات مراجعة ما قبل التنفيذ من **شات 2** و**شات 3** والوكيل المدقّق وتثبيت **`ADR-01` حتى `ADR-17`** في `docs/decisions.md`، وإقفال `docs/prompts/phase-1-foundation.md` (v2.0).
  - **الحالة:** `PHASE 1 LOCKED ✅` — إشارة البدء الرسمية مُنحت لـ **شات 2 (المنفّذ)** لتنفيذ `Commit 0` ثم `Tasks 1.1 → 1.4` محليًا.
- **شات 2 (المنفّذ — `e3228a37-a1bc-4e4f-b20d-a90d435ebec5`):**
  - `2026-12-27` (**Phase 1 مكتملة محليًا — بانتظار تدقيق شات 3**): تم تنفيذ كامل نطاق `Tasks 1.1 → 1.4` في 4 التزامات نظيفة على `main` بعد `Commit 0` (`9d5efb0` ← `a052c37` ← `963caee` ← `3d8ea18` ← `Commit 4`): تأسيس `Next.js 16.5.3` (`proxy.ts` بلا `middleware.ts`, CSP بلا `unsafe-eval`), `React 19.3.1`, `TypeScript 5.9.3 Strict`, `Tailwind CSS 4.3.5`, `next-intl 4.17.5`, خطوط `@fontsource-variable` المحلية، `app/icon.svg`, `manifest.ts`, `AGENTS.md` + `.agents/rules/*`, قواعد ESLint الحارسة الـ4 + `eslint-guards.test.ts`، `ci.yml` (`app` + `postgres:16`), `security:check` (يشمل `docs/`), `DEPLOY.md` (`ADR-11`)؛ هجرات `0001..0005` بكل بنود `ADR-01/04/05/06/12/15` + عميل Supabase + `db-migrations.test.ts` (بنيوي + تنفيذ فعلي كامل بـ`PGlite` مع `pgcrypto` و`btree_gist` بلا فجوة)؛ وحدات `lib/calc/*` الـ15 النقية + `tests/rules/*` (`169` تأكيدًا متميزًا + `doc.test.ts` + الاختبار المضاد في الذاكرة + اختبار الثواني `28800s/36000s` + حارس غياب `Math.min`)؛ `Dexie 4.4.7` v1 (23 جدولًا + `outbox` بـ`++seq` و`&client_mutation_id` + `meta`), `LOCAL_USER_ID`, `Zod 4.6.7` بتطبيع `٠-٩/۰-۹/٫`, المستودعات، `dev-seed.ts`, و`db-repositories.test.ts` (`fake-indexeddb`).
  - **نتائج التحقق الفعلي (الأوامر الستة + الإنتاج):** `npm ci` نظيف (`486` حزمة، `0 vulnerabilities`، بلا `--legacy-peer-deps`) · `npm run typecheck` (`0` أخطاء) · `npm run lint` (`0` أخطاء، `0` تحذيرات، `0` `eslint-disable`) · `npm test` (`9/9` ملفات، `60/60` اختبارًا، `169` تأكيدًا في `tests/rules/`) · `npm run security:check` (`97` ملفًا شاملًا `7` في `docs/`، تطابق `i18n` `100%`، `0` مخالفات) · `npm run build` (`ƒ Proxy`, `0` تحذيرات) · معاينة الإنتاج الفعلية (`npm run start` + Chrome Playwright): `/ar` (`RTL`, `Noto Sans Arabic Variable`) و`/en` (`LTR`, `Inter Variable`) على `320×568` و`390×844` و`1280×800` بـ`0` أخطاء Console، `0` مخالفات CSP، `0` طلبات خارجية، `0` تمرير أفقي، تباين أدنى `4.93:1` (`≥ 4.5:1`)، أهداف لمس `≥ 48px` (`89.5×48` / `78.6×48`)، `/fr` (`404`)، و`/manifest.webmanifest` (`200 OK`).
  - **حالة التوقف المحلي (`HARD STOP`):** جميع الملفات الـ6 المحمية في `docs/` لم تُمس، `docs/legacy-mvp/` مستبعدة في `.gitignore` ومحفوظة محليًا، `git status --short` فارغ، ولم يُنفَّذ أي `git push` أو `gh repo create` أو مساس بـSupabase حي.
  - `2026-12-27` (**إغلاق بنود التدقيق الجولة 1 — 3 P1 + 4 P2 مكتملة محليًا**): أُغلقت جميع بنود `P1` الثلاثة (`P1-1`: حظر تعديل `measure_type`/`unit` على `goals` بعد ربط أي فعل عبر `actions.goal_id` أو `action_goal_links` برفع `measure_locked_after_link` في `0002_guards.sql`؛ `P1-2`: إصلاح تصحيحات `scope = 'row'` متعددة الأهداف والمتسلسلة والمتزامنة بالفرز التنازلي بالأحدث وحسم الأهداف المتعدية `supersededIds`/`claimedTargets` في `lib/calc/day-total.ts`؛ `P1-3`: إبقاء سجلات `export_snapshots` في وضع `replace` بـ `0005_atomic_sync_and_import_rpcs.sql`) وتحسينات `P2` الأربعة (`padding-left/right` الفيزيائية للـ `safe-area-inset` في `app/globals.css`، تمرير الصف الكامل `updated` في `outbox` داخل `voidLog` في `lib/data/repositories/logs.ts`، حظر كلاسات وألوان الأحمر التحذيري في `app/` و`components/` عبر `scripts/security-check.mjs`، وتوحيد ربط `init?.signal` مع timeout في `lib/supabase/server.ts`)، مع إضافة الاختبارات الإلزامية في `db-migrations.test.ts` و`ledger-and-date.test.ts` و`db-repositories.test.ts`.
  - **نتائج التحقق الفعلي بعد الإصلاح:** `npm run typecheck` (`0` أخطاء) · `npm run lint` (`0` أخطاء، `0` تحذيرات) · `npm test` (`9/9` ملفات، `63/63` اختبارًا، `176` تأكيدًا في `tests/rules/`) · `npm run security:check` (`97` ملفًا شاملًا `7` في `docs/`، تطابق `i18n` `100%`، `0` مخالفات) · `npm run build` (`ƒ Proxy`, `0` تحذيرات). التوقف محليًا دون أي `git push` أو لمس Supabase حي.
- **شات 3 (المدقّق — `c3af9554-8a51-4ed0-b8ab-2d1813cc504a`):**
  - `2026-12-27` (**الجولة 1 — Phase 1**): الحكم **`CONDITIONAL GO ⚠️`** (الدرجات: الأمن والمنطق `8.8/10`، الهندسة والأداء `9.5/10`، UX `9.5/10`، UI `9.4/10`، جاهزية الإطلاق `9.7/10`). **صفر ثغرات `P0`**، مع **3 بنود `P1` مفتوحة** (`P1-1`: قفل `goals` بعد الربط في `0002_guards.sql`، `P1-2`: إصلاح تجميع وتتابع `scope = 'row'` في `lib/calc/day-total.ts`، `P1-3`: عدم حذف `export_snapshots` في وضع `replace` بـ `0005`) + 4 تحسينات `P2` طفيفة (`safe-area-inset` في `globals.css`، حمولة `voidLog` الكاملة في `logs.ts`، حظر الأحمر في `security-check.mjs`، ربط `init?.signal` في `server.ts`).
- **سياسة التدقيق المعتمدة لتوفير التوكن (من `v1.0` فصاعدًا):** لا مرحلة 0 بعد اليوم؛ تدقيق شات 3 يكون على **`git diff` فقط** في المراحل الحرجة (`v1.1` المصادقة/المزامنة/الترحيل، و`v1.3` بوابة الإطلاق النهائية)، بينما تكتفي `v1.0` و`v1.2` ببوابة شات 2 الآلية + مراجعة سريعة من شات 1. بعد إغلاق بنود `P1` الثلاثة هذه، يتحقق شات 1 مباشرةً من الـ`diff` دون الحاجة لجولة ثانية في شات 3.
