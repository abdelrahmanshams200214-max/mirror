# سجل القرارات المعمارية — مرآة (Mirror ADR)

**التاريخ:** 27 ديسمبر 2026  
**المرجع الملزم:** `docs/spec-ar-v1.15.md`  
**المرجع التنفيذي السابق:** `docs/antigravity-handoff-v2.6.md`  
**النموذج المرجعي للسلوك:** `docs/legacy-mvp/habits-11h.html`

يوثّق هذا الملف جميع القرارات التي حسمت التعارضات والثغرات التقنية المكتشفة قبل بدء البناء الإنتاجي، ويُعدّ ملزمًا لكل مراحل التنفيذ.

---

## ADR-01: مقام هدف المراحل عند إلغاء مرحلة
* **المشكلة:** وُجدت 3 صيغ مختلفة بين `§4.3`/`sync_stage_total` (إخراج كل ملغاة)، و`§10.9` (التفريق بين النشطة والمكتملة)، و`habits-11h`/`handoff §9.1` (إبقاء كل ملغاة).
* **القرار:** اعتماد قاعدة `§10.9` الدقيقة في كل من `lib/calc/stages.ts` ومُشغّل SQL `sync_stage_total()`:
  * إلغاء مرحلة **نشطة لم تكتمل قط (`completed_on IS NULL`)** ← تخرج من البسط والمقام معًا.
  * إلغاء مرحلة **كانت مكتملة ثم أُلغيت (`completed_on IS NOT NULL`)** ← تخرج من البسط وتبقى في المقام (`4` مراحل: `1` مكتملة + `1` مكتملة ثم ملغاة + `2` نشطتان = `1/4 = 25%`).
  * عند انعدام أي مرحلة محسوبة (`T = 0`) لا قسمة على صفر، وتُعرض رسالة «لا مراحل محسوبة».
* **الأثر في SQL:**
  ```sql
  status IN ('active', 'done') OR (status = 'cancelled' AND completed_on IS NOT NULL)
  ```

## ADR-02: ملاحظات اليوم المستقلة عند استيراد `v11`
* **المشكلة:** تعارض داخل `handoff v2.6` بين رفض ملاحظة يوم بلا علامة (`§4.3 و`) وبين إنشاء علامة لها (`§8 المهمة 9`).
* **القرار:** حفظ بيانات المستخدم أولوية (`§1.3`). أي `notes[date]` في ملف `v11` بلا سبب/راحة مقابلة يُنشأ لها تلقائيًا صف `day_marks` بقيم `kind = 'justified'`, `reason = 'none'`, `note = ...` مع توثيق كل تاريخ صراحةً في **تقرير الترحيل**. كما أن `reason = 'other'` بلا ملاحظة مقبول تمامًا وفق `v1.15 §3.5`.

## ADR-03: الترقية إلى Next.js 16.5.3 + React 19 + الحزم الحديثة
* **المشكلة:** ملف التسليم حدّد Next.js 15، بينما بتاريخ 27 ديسمبر 2026 الإصدار النشط LTS هو `16.5.3` و`15.x` في وضع الصيانة فقط.
* **القرار:** اعتماد `next@16.5.3`, `react@19`, `tailwindcss@4.3.5`, `next-intl@4.17.5`, `dexie@4.4.7`, `@supabase/supabase-js@2.121.0`, `@supabase/ssr@0.12.7`, `zod`, `vitest`, `@playwright/test`. والخطوط تُدمج محليًا (`@fontsource-variable/noto-sans-arabic` + `@fontsource-variable/inter` أو `next/font/local`) بصفر طلبات خطوط خارجية وقت التشغيل.

## ADR-04: مؤشّر سحب المزامنة بترقيم خادمي صارم (`sync_seq`)
* **المشكلة:** استخدام `updated_at > cursor LIMIT 500` يفشل لسببين: (1) 5 جداول في `0001_schema.sql` لا تملك عمود `updated_at`، (2) عند إدراج >500 صف في معاملة Postgres واحدة تتساوى قيمة `now()` فتُسقط الدفعة التالية الصفوف المتبقية.
* **القرار:** إنشاء تسلسل خادمي عالمي `public.global_sync_seq`، وإضافة عمود `sync_seq bigint not null default nextval('public.global_sync_seq')` + `server_updated_at timestamptz not null default now()` إلى **كل الجداول الـ23**، مع مُشغّل `BEFORE INSERT OR UPDATE` يحدّثهما معًا، وفهرس `(user_id, sync_seq)` (و`(id, sync_seq)` على `profiles`). السحب يصبح: `WHERE sync_seq > cursor ORDER BY sync_seq ASC LIMIT 500` — صفر فقدان عند تساوي التوقيت.

## ADR-05: إصلاح مُشغّلات الحماية الخمسة في `0002_guards.sql`
1. **`check_link()`:** السماح دائمًا بعملية فكّ الربط (`UPDATE` الذي يعدّل `to_date` فقط مع `to_date >= from_date`) حتى لو كان الهدف أُرشف لاحقًا أو كان `from_date < first_log`.
2. **`freeze_week()`:** السماح بالكتابة الأولى (`INSERT`)؛ وعند `UPDATE` لأسبوع مغلق: إن كانت القيم المجمّدة مطابقة لما هو محفوظ (إعادة إرسال آمنة من `outbox`) يُعيد `OLD` بدون خطأ، وإن اختلفت يرفض بخطأ `week_already_frozen`.
3. **`prevent_hard_delete()`:** فحص `action_goal_links` و`child_goals` بالإضافة إلى `actions.goal_id` و`stage_items` قبل السماح بحذف هدف، وحماية `negative_habits` من الحذف النهائي عند وجود أي واقعة (مع سماح استثنائي محكوم بمتغير جلسة `app.allow_account_reset = 'on'` داخل دالة `reset_user_data` بعد التصدير الإلزامي).
4. **`assert_same_owner()`:** توسيع الفحص ليشمل `goals.period_id` و`periods.main_goal_id` و`timer_sessions.log_id`.
5. **توحيد طول الوحدة (`unit`):** `check (char_length(unit) between 1 and 24)` مطابقًا لـ `spec-ar-v1.15 §3.2/§3.3`، مع تحويل وحدة أهداف المراحل الفارغة عند الاستيراد من `v11` إلى `"مرحلة"` (أو `"stage"` حسب لغة الملف).

## ADR-06: المعاملة الذرّية للاستيراد والرفع الأولي (`0005_atomic_sync_and_import_rpcs.sql`)
* **القرار:** تنفيذ استيراد `v10/v11` والرفع الأولي من الجهاز إلى السحابة عبر دوال Postgres RPC (`import_user_snapshot`, `upload_local_snapshot`) داخل معاملة SQL ذرّية واحدة — إما نجاح 100% أو تراجع كامل بلا بقايا.

## ADR-07: تصحيح الفروق الستة التي ظهرت في `habits-11h` مقابل `spec-ar-v1.15`
1. **الفعل المستقل من اليوم الأول (`§6`, `§10.20`):** السماح بإنشاء فعل مستقل بدون أي هدف موجود مسبقًا.
2. **الأسباب الخمسة في `isJustified` والعوائق (`§3.5`, `§8.4`):** كل من `travel`, `illness`, `busy`, `other`, `none` تُعدّ أيامًا مبرّرة في الانتظام والسلسلة، وتظهر جميعها في شاشة العوائق (بما فيها `other`).
3. **الفترة تنظيمية فقط (`§3.1`, `§10.1`):** نسبة الهدف لا تُقصّ بتاريخ بداية/نهاية فترته، بل تُحسب من فترات الربط `action_goal_links` فقط.
4. **مدى وزن الفعل (`§3.3`, `§7.6`):** `points_weight` يقبل `0..100` (`0` مسموح لفعل يخدم نسبة الهدف فقط بلا نقاط).
5. **جدول الـ8 أسابيع (`§5.4`):** عمود النقاط يعرض نقاط الأفعال **قبل الخصم**، وعمود النسبة يعرض النسبة **الصافية بعد الخصم**، و`Calc.points.pct` يحسب الصافي.
6. **تراجع السلبيات وتغطية التسجيل (`§12.3`, `§12.6`):** ضغطة «وقعت»/«لم تقع» توفّر شريط تراجع 10 ثوانٍ، والسلسلة النظيفة تعرض معها تغطية التسجيل («سجّلت قرارك في X من Y يومًا»).

## ADR-08: ترتيب أولويات شاشة اليوم وإخفاء الخانات الصفرية
* **القرار:** الالتزام الصارم بترتيب `spec-ar-v1.15 §5.1`:
  1. رأس اليوم (التاريخ المحلي + أسهم التنقل + زر سبب التعطّل).
  2. شريط أرقام مضغوط (يُخفي أي خانة سلسلة لا يملك المستخدم أفعالًا من نوعها؛ لا `0` لخانات غير مستخدمة).
  3. قائمة «عادات اليوم» بضغطة واحدة فوق الطيّ (`Above the Fold`)، تليها «غير متاحة اليوم» (مطوية) ثم «سلبيات اليوم» (مخفية إن كانت فارغة).

## ADR-09: التسليم المتدرج على 4 إصدارات مكتملة (المنهجية أ)
* نبني البنية التحتية والقاعدة الـ23 وطبقة `lib/calc` كاملة في المرحلة 1، ثم نُطلق على 4 محطات متكاملة بحيث لا يرى المستخدم أي تبويب ناقص أو معطّل:
  * **Phase 1:** التأسيس + مستودع GitHub العام `mirror` + هجرات Supabase `0001..0005` + `lib/calc` + `doc.test.ts` + طبقة Dexie/Outbox.
  * **v1.0 (Core Local):** اليوم + الأهداف + الفترة + العادات + الإعدادات + أول استخدام + JSON تصدير/استيراد (4 تبويبات مكتملة، تبويب «التقدّم» يُفعّل في v1.2).
  * **v1.1 (Cloud & Migration):** المصادقة برابط بريد + الرفع الذرّي + المزامنة بـ`sync_seq` + `log_correction` + مستورد `v10/v11` مع تقرير التحقق (جاهز للاستخدام اليومي متعدد الأجهزة والاختبار الميداني).
  * **v1.2 (Progress & Negatives):** تفعيل التبويب الخامس «التقدّم» + اللقطات المجمّدة + جدول 8 أسابيع + الانتظام + السلاسل الثلاث + خريطة الأيام (عناوين الشهور: `>30` أسبوعًا كل شهرين، `>60` كل ثلاثة) + شاشة العوائق + واجهة العادات السلبية.
  * **v1.3 (Advanced & Launch):** المؤقّت الزمني (ساعة/دقيقة) + سؤال التعثّر + القوالب الشخصية + CSV مع BOM + مراجعة WCAG 2.2 AA وRTL/LTR والأداء والنشر الإنتاجي.

## ADR-10: هيكل المسارات والتبويبات الخمسة
* إثبات مسار التبويب الرابع المفقود من شجرة `handoff §2.7`: `/[locale]/(app)/habits` مع مساراته الفرعية، واعتماد النماذج كصفحات كاملة (`§5.7` — لا نموذج فوق نموذج) والإعدادات كورقة من الرأس (`§5`).


## ADR-11: تخزين غلاف التطبيق (PWA Service Worker App Shell)
* **المشكلة:** `Dexie (IndexedDB)` يحفظ البيانات محليًا، لكنه لا يمنع شاشة «لا يوجد إنترنت» عند فتح أيقونة PWA أوفلاين ما لم يُخزَّن غلاف التطبيق (HTML/JS/CSS والخطوط المحلية) عبر Service Worker.
* **القرار:** تثبيت استراتيجية Service Worker (عبر `Serwist` أو SW خفيف مضبوط) لتخزين غلاف التطبيق والخطوط المحلية في **الإصدار v1.0 (البرومبت #2)**، مع **استثناء صريح وحازم** لمسارات `/auth/*` وكل طلبات `*.supabase.co` من الكاش، وتوثيق هذا القرار في `docs/DEPLOY.md` مع اختبار إلزامي لفتح التطبيق وإعادة تحميله في وضع `Offline`.

## ADR-12: تحصين دوال المعاملة الذرّية (`0005`) وعدم التكرار الخادمي لـ `log_correction`
* **تحصين دوال `0005_atomic_sync_and_import_rpcs.sql`:**
  1. ضبط `import_user_snapshot`, `upload_local_snapshot`, و`reset_user_data` بصلاحية `SECURITY INVOKER SET search_path = public` مع `REVOKE ALL FROM PUBLIC, anon` و`GRANT EXECUTE TO authenticated` فقط، وفحص إلزامي في السطر الأول: `IF auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthenticated' USING ERRCODE = '42501'; END IF;`.
  2. فرض سقف خادمي صلب قبل أي كتابة: `octet_length(p_payload::text) <= 10485760` (10MB) + سقف إجمالي للصفوف `<= 50000`.
  3. تجاهل أي قيم `user_id` أو `sync_seq` أو `server_updated_at` قادمة داخل `p_payload` وفرض `auth.uid()` صراحةً في كل `INSERT`.
  4. في وضع `p_mode = 'replace'` داخل `import_user_snapshot`: تنفيذ `PERFORM set_config('app.allow_account_reset', 'on', true);` بعد التحقق من `auth.uid()` وقصر `DELETE` حصريًا على `WHERE user_id = auth.uid()` بترتيب عكسي ثم الإدراج الذرّي (وبنفس المعاملة لحل التبعية الدائرية `periods.main_goal_id ↔ goals.period_id`: إدراج `periods` بـ`main_goal_id = NULL` ← إدراج `goals` ← تحديث `periods.main_goal_id`).
* **عدم التكرار الخادمي (`Idempotency`) في `log_correction`:**
  * إضافة عمود `client_mutation_id uuid` إلى جدول `logs` في `0001_schema.sql` مع فهرس فريد جزئي:
    `CREATE UNIQUE INDEX logs_user_mutation_uidx ON public.logs (user_id, client_mutation_id) WHERE client_mutation_id IS NOT NULL;`
  * إضافة معامل `p_client_mutation_id uuid DEFAULT NULL` إلى `public.log_correction(...)` في `0002_guards.sql`: عند وجود صف سابق بنفس `(auth.uid(), p_client_mutation_id)` تُعيده الدالة فورًا دون إنشاء صف مكرر ودون تسجيل تعارض زائف في `sync_conflicts`.

## ADR-13: حماية المستودع العام، حدود ESLint، توكنات التباين، والتحقق من CSP الإنتاجي
1. **حماية المستودع العام `mirror`:** توسيع `npm run security:check` لمسح جميع الملفات المتتبّعة بـ Git بما فيها `docs/` بحثًا عن مفاتيح `SUPABASE_SERVICE_ROLE_KEY`, رموز JWT (`eyJ[A-Za-z0-9_-]+\.`), مفاتيح `sbp_`, وعناوين بريد شخصية أو روابط Supabase حقيقية، مع عرض `git ls-files docs/` قبل أي `git push`.
2. **إصدارات الحزم (`package.json`):** استخدام نطاقات متوافقة (`next@^16`, `react@^19`, `tailwindcss@^4`, `next-intl@^4`, `dexie@^4`, `@supabase/supabase-js@^2`, `@supabase/ssr`) مع التحقق من التثبيت النظيف عبر `npm ci` بلا `--legacy-peer-deps` وتثبيت الإصدارات الدقيقة في `package-lock.json`.
3. **استثناء `app/global-error.tsx` في ESLint:** استثناء `app/global-error.tsx` صراحةً من قاعدة حظر النصوص الحرفية لأنها تعمل خارج `NextIntlClientProvider` (مع نص ثنائي اللغة هادئ وخالٍ من الكلمات المحظورة واختبار وحدة يعرضها منفردة بلا Provider)، وضبط قاعدة منع الحساب لتستهدف العمليات على بيانات التطبيق دون كسر رسوم SVG/التخطيط.
4. **توكنات التباين المزدوجة (`WCAG 2.2 AA 1.4.3`):** إضافة `--acc-fg: #0a0d11` (تباين ~9.8:1 فوق `#4cc98d`) و`--amber-fg: #0a0d11` فوق `#d8a94e` في `app/globals.css`.
5. **التحقق الإنتاجي من CSP:** اختبار التشغيل الإنتاجي الفعلي (`npm run build && npm run start`) على `/ar` و`/en` بمقاسات `390×844` و`1280×800` بصفر أخطاء Console أو CSP (`font-src 'self'`, `connect-src 'self' https://*.supabase.co`).
6. **تطبيع المسافات في `doc.test.ts`:** توحيد المسافات والأسطر (`normalizeWhitespace`) عند مطابقة اقتباسات `docs/spec-ar-v1.15.md` لمنع فشل زائف بسبب التفاف السطور مع بقاء المطابقة الحرفية للكلمات.


## ADR-14: عقد وحدات المدة مقابل وزن النقاط وحسم المعادلات الدقيقة في `lib/calc`
1. **تحويل الثواني إلى وحدة المستخدم قبل ضرب الوزن (`CWE-682` — حرج):**
   * تُخزَّن كميات `duration` (`logs.quantity`, `goals.total_target`, `action_targets.weekly_target`, `week_targets.original_target`, `week_targets.adjusted_target`, `actions.input_step`) في القاعدة وDexie و`CalcContext` **بالثواني** (`ساعة × 3600`, `دقيقة × 60`).
   * `points_weight` يُعبّر دائمًا عن **نقاط لكل وحدة مستخدم** (`2` نقطة لكل ساعة، لا لكل ثانية)، و«لا يُضرب في معامل الثواني» (`§11.5`).
   * **العقد الإلزامي:** دالة نقية واحدة في `lib/calc/units.ts`:
     `toUserUnits(value: number, measureType: MeasureType, unitKey: UnitKey | null): number` (`÷3600` لـ`u_hour`، `÷60` لـ`u_minute`، `×1` لغيرها) تُستدعى إلزاميًا داخل `points.ts` و`snap.ts` (`required_points`) و`rate.ts` (للعرض).
   * مثال التحقق الملزم (`§7.6`): حصة `28,800s` (8 ساعات)، مسجّل `36,000s` (10 ساعات)، `u_hour`، وزن `2` ← نقاط الأفعال `20`، المطلوب `16`، النسبة `125%`؛ ومع سلبية وزنها `6` ← الصافي `14` والنسبة `88%`.
2. **تكرار `weekly_count` (`§7.6` و`§7.7`):**
   * في `adjustedTarget`: `expected_days = 7`، و`available_days = 7 − (راحة + مبرَّر + استثناء الفعل)`، و`adjusted_target = weekly_target × available_days ÷ 7`.
   * في `consistency.ts`: يُقاس لكل أسبوع كامل داخل المدى بـ `min(1, achievedDays / effectiveTimesPerWeek)` حيث `achievedDays` = عدد الأيام في ذلك الأسبوع التي فيها `dayTotal(action, d) > EPSILON` (بعد استثناء الراحة/المبرَّر/الاستثناء)، و`effectiveTimesPerWeek = times_per_week × available_days / 7` (وعند `available_days = 0` يُستثنى الأسبوع من المتوسط).
3. **انتظام الدورات `interval_days` (`§7.8`):**
   * `cycleRegularity` تحسب **جميع الدورات المكتملة المنقضية** من `interval_anchor` حتى `today` (مطابقًا لـ`§7.8` حرفيًا، وليس آخر 10 دورات فقط). الدورة بطول `k` محقّقة إذا بلغ مجموع `dayTotal` فيها `>= (weekly_target × k / 7) − EPSILON` (وتُتخطى الدورة إذا كانت كل أيامها راحة/مبرّرة/مستثناة).
4. **معامل التسامح العشري (`EPSILON`):** `1e-4` (`0.0001` — مطابق لدقة 4 منازل في `§4.2`).
5. **الفعل النشط في يوم غير متوقع والفعل المعطّل (`§5.1`, `§7.6`):**
   * الفعل **النشط** (`!is_paused && !is_archived`): أي عمل مسجّل له في الأسبوع يدخل في `weekPoints(ws)` حتى لو سُجّل في يوم غير متوقع، ويدخل `required_points` في `weekTargetPoints(ws)` متى كان `adjusted_target > 0`.
   * الفعل **المعطّل/المؤرشف** (`is_paused || is_archived`): يُستثنى من `weekTargetPoints(ws)` (المقام) ولا يدخل تسجيله في `weekPoints(ws)` للأسبوع الجاري (`§5.1`)، بينما تحتفظ الأسابيع المغلقة السابقة بلقطتها ونقاطها دون مساس.
6. **تاريخ سجل قبل إنشاء الهدف (`§10.12`):** يُفرض في طبقة التحقق/المستودع عند الإنشاء اليدوي لفعل مرتبط بهدف، ولا يُفرض كـTrigger يمنع الأفعال المستقلة أو الاستيراد التاريخي.

## ADR-15: إغلاق الثغرات الست في SQL (`0001..0005`) وحماية `PUBLIC`/التزامن
1. **تجميد الجداول الثلاثة ضد `UPDATE OR DELETE`:** ربط `freeze_week()` بـ `BEFORE UPDATE OR DELETE` على `week_targets` و`week_snapshots` و**`goal_week_snapshots`**؛ يُسمح بـ`DELETE` فقط تحت `current_setting('app.allow_account_reset', true) = 'on'`.
2. **حماية الدفتر الإضافي وسجلات التدقيق و`profiles` من `DELETE` المباشر (`§3.4`, `§11.3`):**
   * منع `DELETE` المباشر على `logs`, `negative_occurrences`, `goal_changes`, `action_adjustments`, `sync_conflicts`, و`profiles` إلا تحت `app.allow_account_reset = 'on'`.
   * على `logs` `BEFORE UPDATE`: منع تعديل الأعمدة الثابتة (`id`, `user_id`, `action_id`, `kind`, `source`, `stage_id`, `client_mutation_id`) والسماح فقط بـ`voided`/`voided_at` و`deleted_at` و`edited_at`/`quantity` (لتعديل جلسة المؤقّت `§8.2`) و`note`.
3. **حماية عمق شجرة الأهداف بالاتجاهين (`§3.2`):** في `check_goal_hierarchy()` إضافة فحص يمنع تعيين `parent_goal_id` لهدف يملك بالفعل أبناءً نشطين (`EXISTS (SELECT 1 FROM public.goals c WHERE c.parent_goal_id = NEW.id AND c.deleted_at IS NULL)`).
4. **قفل `measure_type`/`unit` على `actions` بعد الربط أيضًا (`§3.3`, `§10.6`):** في `lock_measure_type()` على `actions`: الرفض عند وجود صف في `logs` **أو** `action_goal_links` **أو** `OLD.goal_id IS NOT NULL`.
5. **صلاحيات الدوال، `search_path`، السباق، والتحقق من المنطقة الزمنية و`day_marks`:**
   * `SET search_path = public` على كل دوال `0002`, `0004`, `0005`.
   * `REVOKE ALL ON FUNCTION public.log_correction(...) FROM PUBLIC, anon; GRANT EXECUTE TO authenticated;` و`REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;`.
   * `PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));` في بداية دوال `0005` (`import_user_snapshot`, `upload_local_snapshot`, `reset_user_data`) لمنع سباق المعاملات المتزامنة وفجوات `global_sync_seq`.
   * إعادة ضبط `PERFORM set_config('app.allow_account_reset', 'off', true);` فور انتهاء خطوة الحذف في `replace`، وإلزام `reset_user_data(p_confirm text, p_export_snapshot_id uuid)` بوجود صف تصدير مملوك لـ`auth.uid()` في `export_snapshots`.
   * في `check_link()`: السماح بمتغير `app.snapshot_restore = 'on'` حصريًا أثناء إدراج `action_goal_links` داخل `0005` (ويُعاد فورًا لـ`'off'`) لتجاوز فحصَي `g.status` و`first_log` للروابط التاريخية فقط، مع **عدم تجاوز** تطابق `measure_type`/`unit` أو `assert_same_owner` أبدًا؛ ورفض إعادة فتح فترة مغلقة (`OLD.to_date IS NOT NULL AND NEW.to_date IS NULL`) إذا كان الهدف مؤرشفًا/متروكًا.
   * في `0001`: إضافة `DEFERRABLE INITIALLY DEFERRED` لقيد `periods_main_goal_fk`، وقيد `CHECK ((kind = 'rest' AND reason IS NULL) OR (kind = 'justified' AND reason IS NOT NULL))` على `day_marks`.
   * في `0002`: مشغّل `BEFORE INSERT OR UPDATE OF timezone` على `profiles` يتحقق من `EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = NEW.timezone)`.
   * في `log_correction()`: استثناء `v_other.id = ANY(coalesce(p_supersedes, '{}'))` ومطابقة النطاق (`scope = 'day'` مع `'day'`، أو `'row'` مع تداخل `supersedes && p_supersedes`) منعًا للتعارض الزائف عند تعديل جلستَي مؤقّت مختلفتين في اليوم نفسه.
   * ترتيب حذف عكسي صارم يحترم `ON DELETE RESTRICT` في `reset_user_data` و`replace`، وفرز `logs` (`entry` قبل `correction` بترتيب `seq, logged_at`) قبل الإدراج في `0005`.

## ADR-16: ترتيب `Outbox` السببي (`++seq`)، عقود الحذف للـ23 جدولًا، و`LOCAL_USER_ID`
1. **مفتاح `outbox` التصاعدي (`++seq`):** المفتاح الأساسي لمخزن `outbox` في `Dexie` هو `++seq` (وليس `created_at`) مع فهرس فريد `&client_mutation_id` وفهارس `status` و`[table+row_id]` وقيم `op` الصريحة `'upsert' | 'soft_delete' | 'rpc_log_correction'` لضمان عدم كسر FK (`23503`) عند كتابة `actions` + `action_targets` + `action_goal_links` في المللي ثانية نفسها.
2. **قصر `softDelete` على الجداول الـ12 التي تملك `deleted_at`:**
   * الجداول الـ12 ذات `deleted_at`: `periods`, `goals`, `stage_items`, `actions`, `logs`, `goal_completions`, `day_marks`, `action_exceptions`, `goal_links`, `negative_habits`, `negative_occurrences`, `templates`.
   * العمليات البديلة للجداول الأخرى: `voidLog` (`voided=true, voided_at`) على `logs`، `closeLink` (`to_date`) على `action_goal_links`، `discard` على `timer_sessions`؛ و`actionsRepository.create()` ينشئ الصف الأولي في `action_targets` ذرّيًا داخل المعاملة نفسها.
3. **معرّف المستخدم المحلي (`LOCAL_USER_ID`):** تعريف ثابت `LOCAL_USER_ID = '00000000-0000-0000-0000-000000000000'` لوضع `anonymous_local` (صالح كـUUID في `Zod`). قبل ربط الحساب تُحفظ البيانات محليًا، وعند أول رفع ذرّي ناجح عبر `upload_local_snapshot` في v1.1 يُستبدل `LOCAL_USER_ID` بـ`auth.uid()` ويُفرَّغ أي `outbox` محلي سابق منعًا لإعادة إرسال مكررة.

## ADR-17: التحقق الفعلي من SQL (`PGlite` + CI `postgres:16`)، أسبقية القرارات، ونظافة Git
1. **التحقق التنفيذي من SQL:** توحيد اسم ملف الاختبار إلى `tests/integration/db-migrations.test.ts` على طبقتين:
   * **(أ) محليًا في Phase 1:** فحص بنيوي شامل لـ`0001..0005` + محاولة تشغيل SQL فعلي عبر `@electric-sql/pglite` (مع طبقة `auth` تجريبية داخل الاختبار فقط، لا داخل الهجرات!)؛ إن دعم `PGlite` الامتدادين `pgcrypto` و`btree_gist` تُنفّذ الاختبارات كاملة (بما فيها 2-user RLS و>500 صف `sync_seq`)، وإن لم يدعم `btree_gist` يُختبر كامل ما عداه في `PGlite` مع توثيق فجوة `btree_gist` صراحةً كبوابة قبل v1.1.
   * **(ب) في `.github/workflows/ci.yml`:** إضافة وظيفة `db-migrations` بحاوية خدمة **`postgres:16`** تُشغّل الهجرات `0001..0005` غير معدّلة + اختبارات RLS و`sync_seq` الفعلية على كل `push`/`pull_request`.
2. **إثبات فاعلية حراس ESLint:** إلزام اختبار وحدة `tests/unit/eslint-guards.test.ts` (باستخدام ESLint `Linter`) يُثبت فشل القواعد الـ4 فعليًا على كود مخالف ونجاحها على الكود السليم (لا Testing Theater).
3. **أسبقية الوثائق:** `docs/decisions.md` (`ADR-01..ADR-17`) له الأسبقية في **البنود المحسومة فيه صراحةً** كتصحيح معتمد لتعارضات `spec-ar-v1.15.md` و`antigravity-handoff-v2.6.md`؛ وفيما عدا ذلك تبقى `spec-ar-v1.15.md` المرجع الأعلى.
4. **نظافة Git والمستودع العام:** إضافة `docs/legacy-mvp/` إلى `.gitignore` (مع الإبقاء على `docs/legacy-mvp/habits-11h.html` محفوظًا محليًا في `i:\Mirror` دون لمسه أو حذفه، حتى لا يُرفع ملف 424KB قديم إلى المستودع العام)، وتنفيذ `Commit 0` أولًا (`chore(docs): baseline specs, decisions, plans & handoff`) قبل التزامات المهام الـ4 ليبقى `git status` فارغًا تمامًا عند التسليم.

## ADR-18: نظام المظهر الهادئ الثنائي — الداكن والفاتح (`Calm Dual Theme: Dark / Light / System`)
* **الدافع:** طلب المستخدم إتاحة وضع فاتح (نهاري) بجانب الوضع الداكن مع الحفاظ الكامل على فلسفة «مرآة لا مستشار» والهدوء البصري وتباين `WCAG 2.2 AA ≥ 4.5:1` وصفر ألوان حمراء تحذيرية.
* **القرار:**
  1. دعم ثلاث حالات للمظهر: `'dark'` (افتراضي) · `'light'` · `'system'` (`prefers-color-scheme`)، مع تبديل سريع من الرأس واختيار ثلاثي في ورقة الإعدادات (`SettingsSheet`).
  2. توكنات الوضع الفاتح (`html[data-theme="light"]`, `color-scheme: light`) المحققة لتباين `≥ 4.5:1` في كل الأزواج:
     * السطوح: `--bg: #f5f7fa`، `--card: #ffffff`، `--card2: #edf1f6`، `--line: #d4dce6`.
     * النصوص: `--txt: #111827` (`17.7:1`)، `--mut: #475467` (`7.6:1`)، `--dim: #526071` (`5.55:1` فوق `--card2` و`6.35:1` فوق `--card`).
     * ألوان التأكيد الهادئة: `--acc: #18794e` مع `--acc-fg: #ffffff` (`5.41:1`، ومقروء كنص فوق `--card2` بنسبة `4.82:1`)، و`--amber: #8a5a00` مع `--amber-fg: #ffffff` (`5.93:1` فوق `--card` و`5.28:1` فوق `--card2`).
     * صفر لون أحمر تحذيري في كلا المظهرين.
  3. **منع الوميض بلا `dangerouslySetInnerHTML` (`CSP-Safe`):** حفظ التفضيل غير الحساس في `localStorage` (`mirror-theme`) ومزامنته محليًا في `db.meta` (`theme_preference`) بلا حاجة لهجرة SQL، وتطبيق `data-theme` قبل أول رسم عبر ملف ساكن صغير **`public/theme-init.js`** مُخزّن في `public/sw.js` (متوافق 100% مع `script-src 'self'` وحارس منع `dangerouslySetInnerHTML`).
  4. تحديث `<meta name="theme-color">` ديناميكيًا (`#0a0d11` للداكن، `#f5f7fa` للفاتح) والتحقق الآلي من كلا الوضعين في Playwright.

## ADR-19: قفزة التصميم التقني اللامع والطباعة العربية (`v1.1.5 Modern Luminous Tech & IBM Plex Sans Arabic`)
* **الدافع:** رصد المستخدم خروج بعض النصوص العربية عن إطاراتها مع `Noto Sans Arabic`، وأن الأخضر في الوضع الفاتح (`#18794e`) يبدو غامقًا ومنطفئًا، وطلب ترقية الحس البصري ليصبح **حديثًا تقنيًا لامعًا ومريحًا** باستخدام `IBM Plex Sans Arabic` و`lucide-react` وبنية `shadcn/ui` ولمسات `Magic UI` وفق مهارات `ui-ux-architect` و`ui-design-craft` و`ui-visual-qa`.
* **القرار (يُحدّث توكنات ADR-18 مع الحفاظ الكامل على WCAG 2.2 AA ≥ 4.5:1 وحظر اللون الأحمر):**
  1. **الطباعة العربية والإنجليزية (`Offline-First`):**
     * استبدال `Noto Sans Arabic` بخط **`IBM Plex Sans Arabic`** المدمج محليًا (`@fontsource/ibm-plex-sans-arabic` أوزان `400, 500, 600, 700`) للعربية، مع **`Inter Variable`** للإنجليزية والأرقام (`tabular-nums`).
     * فرض `letter-spacing: 0` دائمًا للعربية، `line-height: 1.7` للنصوص و`1.38` للعناوين، وتطبيق `min-w-0` + `overflow-wrap: break-word` ومساحات تنفّس سخية (`outer padding > inner gap`) على كل البطاقات والأزرار والشارات حتى لا يخرج أي حرف عربي عن إطاره على `320px–1280px`.
  2. **اللوحة اللونية التقنية اللامعة (تحقّق `≥ 4.5:1` في كل زوج):**
     * **الوضع الفاتح (`html[data-theme="light"]`):**
       * السطوح والعمق: `--bg: #f8fafc`, `--card: #ffffff` (بظل طبيعي مزدوج `ambient + contact` بدل كثرة الحدود), `--card2: #f1f5f9`, `--line: #e2e8f0`.
       * النصوص: `--txt: #0f172a` (`17.8:1`), `--mut: #475569` (`7.5:1`), `--dim: #526071` (`≥ 5.7:1`).
       * **الأخضر الزمردي اللامع:** `--acc: #10b981` (hover `#059669`) مع `--acc-fg: #022c22` (`6.08:1` على الأزرار الصلبة اللامعة!)، و`--acc-text: #047857` (`≥ 5.0:1` للنصوص والأيقونات النشطة فوق الفاتح)، و`--acc-soft: rgba(16, 185, 129, 0.12)`، وتوهّج ناعم `--acc-glow: 0 8px 22px -6px rgba(16, 185, 129, 0.38)`.
       * العنبر الهادئ: `--amber: #b45309`, `--amber-fg: #ffffff` (`5.58:1`), `--amber-soft: rgba(245, 158, 11, 0.14)`.
       * `<meta name="theme-color">`: `#f8fafc`.
     * **الوضع الداكن (`html[data-theme="dark"]` — افتراضي):**
       * السطوح والعمق: `--bg: #080c12`, `--card: #101722` (بإضاءة حافة علوية شعرية `inset 0 1px 0 rgba(255,255,255,0.06)`), `--card2: #161f2e`, `--line: rgba(148, 163, 184, 0.14)`.
       * النصوص: `--txt: #f1f5f9`, `--mut: #94a3b8`, `--dim: #7c8da3` (`5.2:1`).
       * **الأخضر الزمردي المشرق:** `--acc: #34d399` (hover `#10b981`) مع `--acc-fg: #022c22` (`10.8:1`), `--acc-text: #34d399`, `--acc-soft: rgba(52, 211, 153, 0.14)`, `--acc-glow: 0 8px 24px -6px rgba(52, 211, 153, 0.28)`.
       * العنبر المشرق: `--amber: #fbbf24`, `--amber-fg: #080c12`, `--amber-soft: rgba(251, 191, 36, 0.14)`.
       * `<meta name="theme-color">`: `#080c12`.
  3. **توحيد المكوّنات والأيقونات والحركة المنضبطة:**
     * مكتبة أيقونات موحّدة واحدة: **`lucide-react`** بسمك خط موحّد (`strokeWidth={1.75}`) في كامل التطبيق (مع مراعاة عكس أسهم الاتجاه فقط في RTL بـ`rtl:rotate-180`).
     * طبقة مكوّنات موحّدة بأسلوب **`shadcn/ui`** داخل `components/ui/` (`button`, `card`, `badge`, `progress-bar`, `shine-border` من `Magic UI` للأهداف المكتملة 100%+ والبطاقة المميزة، و`theme-toggle` متحرك ناعم يحترم `prefers-reduced-motion`).
     * صفر ألوان حمراء تحذيرية، صفر تدرجات بنفسجية عشوائية، صفر `box-soup`، وصفر `dangerouslySetInnerHTML`.
     * ترقية كاش الـ PWA في `public/sw.js` إلى `mirror-shell-v3`.


## ADR-20: الهوية البصرية السويسرية الهادئة (`v1.3.5 Quiet Minimal Swiss-Obsidian & Quiet Paper`)
* **الدافع:** بعد اكتمال `Milestone v1.3` وظيفيًا (`100%` من `spec-ar-v1.15.md`) وقبل تغليف تطبيق أندرويد (`v1.4 Capacitor APK`)، اعتمد المستخدم هوية بصرية أكثر سكونًا ونقاءً مستلهمة من التصميم السويسري المسطّح (تقليل الصناديق المتداخلة والظلال والتوهّج، حاويات قوائم موحّدة بخطوط شعرية `divide-y`، شريط أيام أسبوعي تفاعلي في «اليوم»، أعمدة الأيام السبعة في «التقدّم»، وشريط تنقل سفلي نقي بلا خلفية صندوقية خلف التبويب النشط).
* **القرار (يُحدّث الطبقة اللونية والظلالية في `ADR-19` مع الإبقاء التام على `IBM Plex Sans Arabic` + `Inter` محليًا، `lucide-react` `1.75`، `<Select>` المخصّص، `WCAG 2.2 AA ≥ 4.5:1`، التبويبات الخمسة فقط، وحظر اللون الأحمر والكلمات الحكمية):**
  1. **الوضع الداكن (`Quiet Obsidian` — افتراضي، `html[data-theme="dark"]`):**
     * السطوح والخطوط الشعرية: `--bg: #080c10`, `--card: #0e141b`, `--card2: #131b24`, `--line: rgba(255, 255, 255, 0.07)`, `--line-strong: rgba(255, 255, 255, 0.14)`, `--shadow-card: none`.
     * النصوص (كلها `≥ 4.5:1`): `--txt: #f1f5f9` (`16.7:1`), `--mut: #94a3b8` (`7.2:1`), `--dim: #7f91a6` (`5.3:1` فوق `--card2` و`5.7:1` فوق `--card`).
     * التأكيد الهادئ: `--acc: #34d399` (hover `#10b981`), `--acc-fg: #022c22` (`8.5:1`), `--acc-text: #34d399` (`10.4:1`), `--acc-soft: rgba(52, 211, 153, 0.10)`, `--acc-border: rgba(52, 211, 153, 0.28)`, `--acc-glow: none`.
     * العنبر والزجاج: `--amber: #fbbf24`, `--amber-fg: #080c10` (`11.5:1`), `--amber-soft: rgba(251, 191, 36, 0.10)`, `--glass-bg: rgba(8, 12, 16, 0.99)`, و`<meta name="theme-color">: #080c10`.
  2. **الوضع الفاتح (`Quiet Paper/Slate`، `html[data-theme="light"]`):**
     * السطوح والخطوط الشعرية: `--bg: #f8fafc`, `--card: #ffffff`, `--card2: #f1f5f9`, `--line: rgba(15, 23, 42, 0.08)`, `--line-strong: rgba(15, 23, 42, 0.16)`, `--shadow-card: 0 1px 2px rgba(15, 23, 42, 0.04)`.
     * النصوص (`≥ 4.5:1` في ضوء النهار): `--txt: #0f172a` (`18.0:1`), `--mut: #475569` (`7.5:1`), `--dim: #526071` (`5.8:1` فوق `--card2`).
     * التأكيد الهادئ: `--acc: #10b981` (hover `#059669`), `--acc-fg: #022c22` (`6.08:1`), `--acc-text: #047857` (`5.4:1`), `--acc-soft: rgba(16, 185, 129, 0.09)`, `--acc-border: rgba(16, 185, 129, 0.28)`, `--acc-glow: none`.
     * العنبر والزجاج: `--amber: #9a4408` (`≥ 5.1:1` حتى فوق `--amber-soft` داخل `--card2`), `--amber-fg: #ffffff` (`6.8:1`), `--amber-soft: rgba(245, 158, 11, 0.12)`, `--glass-bg: rgba(248, 250, 252, 0.99)`, و`<meta name="theme-color">: #f8fafc`.
  3. **انضباط العناصر والهيكلة (`Zero Box-in-Box` & `Quiet Accent Restraint`):**
     * أشرطة التقدّم الرفيعة (`4px–6px`) بلا حدود سميكة أو توهّج، والأزرار المتكررة (`+ هدف جديد`, `+ فعل جديد`, `من قالب`, `احفظ كقالب`) بنمط `quiet-accent` نصي/حدود خفيفة، مع حصر الزر الزمردي الممتلئ في زر الحفظ/الإنشاء الرئيسي بالنماذج فقط.
     * شريط الهاتف السفلي بلا خلفية صندوقية أو خط متوهّج خلف التبويب النشط (تلوين الأيقونة والنص بـ`--acc-text` فقط مع `safe-area-inset-bottom` مهيّأ لـ`v1.4 APK`).
     * قوائم «اليوم» و«العادات» والمراحل داخل حاوية موحّدة بخطوط شعرية (`divide-y`)؛ وحساب حقول العرض الجديدة (`heroWeekDayBars`, `weekStripDays`) نقيًا في `lib/data/*` فقط بلا أي حساب في `app/` أو `components/`.


## ADR-21: تغليف أندرويد بـ `Capacitor 7` والبناء المزدوج والتحديث الهوائي الذاتي (`v1.4 Android APK + Native UX + Self-Hosted OTA`)
* **معرّف التطبيق المعتمد:** `com.mirror.app` (مع `mirror://auth/callback`).
* **الدافع:** توفير تطبيق أندرويد أصيل موقّع (`Release APK`) يعمل محليًا أوفلاين ويتصل بنفس حساب ومزامنة «مرآة» على Supabase، مع تجربة هاتف أصيلة كاملة وتحديثات هوائية مجانية ذاتية الاستضافة، دون ازدواجية في قاعدة الكود ودون المساس بنسخة الويب الإنتاجية (`Vercel / PWA`) أو بملف `public/sw.js` أو باختبارات `Vitest`/`Playwright`.
* **القرار:**
  1. **بناء مزدوج نظيف (`NEXT_BUILD_TARGET=capacitor` + `scripts/build-capacitor.mjs`):**
     * وضع الويب الافتراضي يحتفظ بـ`proxy.ts` و`headers()` و`app/auth/callback/route.ts` و`public/sw.js` والمسارات الديناميكية الأصلية دون أي تعديل كاسر.
     * وضع أندرويد يفعّل `output: 'export'` و`images: { unoptimized: true }` و`trailingSlash: true`، ويعزل `proxy.ts` و`app/auth/callback/route.ts` مؤقتًا داخل كتلة `try/finally` مع توليد `out/index.html` الجذري، ويعالج المسارات الديناميكية الخمسة (`goals/[id]`, `goals/[id]/edit`, `habits/[id]/edit`, `periods/[id]/edit`, `progress/week/[start]`) عبر 5 مسارات `query-param` ساكنة موحّدة داخل `lib/platform/routes.ts`، مع قراءة `?status=` في `/auth` من العميل داخل `<Suspense>`.
  2. **مصادقة `Deep Link` وتعطيل `Service Worker` داخل WebView:**
     * تسجيل `mirror://auth/callback` (`launchMode="singleTask"`) في `AndroidManifest.xml` مع صفحة عميل `/[locale]/auth/callback` ومستمع `appUrlOpen` يتحقّق من الرابط ويُطهّر `next` بـ`sanitizeAuthRedirect` ويبادل رمز PKCE ويغلق `@capacitor/browser`.
     * تخطّي تسجيل `public/sw.js` وإلغاء أي SW عالق عندما `isNativeAndroid() === true` لمنع تضارب الكاش مع حزمة Capacitor وOTA.
  3. **تصلّب تجربة الهاتف الأصيلة (`Native Android UX Hardening`):**
     * حواف **Android 15 Edge-to-Edge** + حقن `--safe-top` و`--safe-bottom` + مزامنة ديناميكية لألوان وأيقونات `StatusBar` و`NavigationBar` من CSS (`--bg`/`--card`) عند أي تبديل ثيم + شاشة إقلاع `#080c10` بلا وميض أبيض.
     * **مكدّس زر الرجوع الخماسي الحتمي (`lib/platform/back-handler.ts`):** `1` إغلاق `<Select>`/`ConfirmDialog`/`TimerReviewDialog` ← `2` إغلاق `SettingsSheet`/`DayMarkSheet`/`GoalPauseSheet`/`LinkActionSheet` ← `3` الرجوع من الشاشات الفرعية ← `4` الرجوع إلى `/${locale}/today` من التبويبات الرئيسية الأخرى ← `5` ضغطتان خلال `2000ms` في `اليوم` للخروج مع شريط تنبيه هادئ.
     * هندسة لوحة المفاتيح (`adjustResize` + إخفاء الشريط السفلي مؤقتًا + `scrollIntoView`)، وتوحيد التصدير/المشاركة عبر `lib/platform/file-io.ts` (`Directory.Cache` + `@capacitor/share` بلا أذونات تخزين)، ودورة حياة النظام (`appStateChange` لعبور منتصف الليل والمزامنة واستعادة المؤقّت)، ولمس خفيف اختياري (`@capacitor/haptics`) يحترم `prefers-reduced-motion`.
  4. **أقل صلاحيات وأمن التوقيع (`Zero Bloat Permissions & Consistent Signing`):**
     * حصر الأذونات في `INTERNET` و`ACCESS_NETWORK_STATE` فقط (مع حارس آلي في `scripts/security-check.mjs` يمنع `CAMERA` و`LOCATION` و`STORAGE` و`POST_NOTIFICATIONS` وملفات `*.jks`/`*.keystore`).
     * توقيع `Release APK` عبر `GitHub Actions Secrets` فقط مع `R8/ProGuard` و`versionCode` متزايد حتميًا.
  5. **التحديث الهوائي الذاتي (`Self-Hosted OTA` عبر `@capgo/capacitor-updater` + `GitHub Releases`):**
     * وضع ذاتي (`autoUpdate: false`) مع `notifyAppReady()` فوري (`Auto-Rollback`)، جلب `ota-manifest.json` عبر `CapacitorHttp` بمهلة `8000ms` (لتجاوز CORS في GitHub Releases دون المساس بـCSP الويب)، حارس `minNativeVersion`، تحقق `SHA-256`، وحارس المهام الجارية (`Active-Task Guard`) الذي يمنع إعادة التحميل أثناء عمل المؤقّت أو المزامنة أو الاستيراد أو تمرين الاستعادة.


## ADR-22: حرية الوحدات النصية الحرّة وحرفية التفاعل الموضعي (`Pure Free-Text Custom Units + habits-11h Interaction Craft — v1.4.5`)
* **الدافع:** بعد استقرار `v1.4.1` على الويب وأندرويد (`APK + OTA`)، يحتاج المستخدم إلى حرية مطلقة في تسمية وحدة القياس (`جزء`، `بيت`، `حزب`، `ركعة`، `سطر`، `كتاب`، أو أي نص حتى 24 حرفًا وفق `ADR-03`) دون أزرار جاهزة توحي بالتقييد أو استبدال صامت عند تغيير نوع المقياس، وإلى استلهام أنقى أنماط التفاعل المباشر من `habits-11h` (الحبوب المقطّعة بلمسة واحدة، التوسيع الموضعي السلس، تجميع العادات تحت هدفها، الشريط الزمني للفترات، ومعاينات التاريخ العربية الواضحة) دون نقل أي عيب من النموذج القديم، وبأسلوب تحديث هوائي نقي (`OTA-Safe`) لا يمس الطبقة الأصلية لأندرويد.
* **القرار:**
  1. **حرية مطلقة لوحدة القياس (`Pure Free-Text Custom Units`):**
     * إزالة أزرار/رقائق الوحدات الجاهزة من `goal-form.tsx` و`habit-form.tsx` و`onboarding-flow.tsx` والإبقاء على حقل نص حرّ مباشر (`type="text"`, `maxLength={24}`) بنص توضيحي مفتوح وسطر تلميح واحد هادئ.
     * **قاعدة عدم المسح (`Zero Clobber`):** يُحفظ علم تفاعل المستخدم مع حقل الوحدة (`unitTouched`)؛ ممنوع مسح أو استبدال ما كتبه المستخدم عند تبديل نوع المقياس (`count / duration / stages`)، ويُملأ افتراضيًا فقط عندما يكون الحقل فارغًا أو لم يلمسه المستخدم.
     * **معالجة المدة مع وحدة غير زمنية (`§4.2`, `§11.5`):** عندما يختار المستخدم مقياس `duration` مع وحدة غير معروفة زمنيًا (`deriveUnitKey(unit) !== 'u_hour' && !== 'u_minute'`)، يظهر تنبيه هادئ بلون `--amber` يوضح أن مؤقّت الثواني يتطلب `ساعة` أو `دقيقة` مع زر تحويل المقياس إلى `عدد` (`count`) بنقرة واحدة، مع حفظ الوحدة الحرّة (`unit_key: null`) وعرضها وتصديرها (JSON/CSV/القوالب) حرفيًا بسلامة BiDi (`<bdi>`) دون لمس `lib/calc/*`.
  2. **حرفية التفاعل الموضعي بوضع `Operate` (مع استبعاد أخطاء النموذج القديم):**
     * مكوّن موحّد متاح للوصول `components/ui/segmented-pills.tsx` (`role="radiogroup"`، أهداف لمس `≥ 44px`، انتقال `150ms`، تمييز نشط `--acc-soft`/`--acc-border`/`--acc-text`) لخيارات المقياس (`count | duration | stages`) والتكرار (`daily | weekly_count | specific_days | interval_days`) وأسباب استثناء الفعل الأربعة المعتمدة في `§3.5` و`0001_schema.sql` (`travel | illness | busy | other`، بينما تبقى الأسباب الخمسة شاملةً `none` لـ `day_marks`).
     * توسيع موضعي سلس بخلفية متدرجة غائرة (`--card3`: `#0b1016` في الداكن و`#eef2f6` في الفاتح بتباين `≥ 4.5:1` وفق `WCAG 2.2 AA`) في شاشات `اليوم` (نقطة حالة دائرية + صف مضغوط + شريط زيادة/نقصان مريح + استثناء بـ4 حبوب مطابقة لـ`§3.5`)، و`الأهداف` (معاينة بطاقة موضعية تشمل المقاييس الثلاثة، حبوب الحالة الأربع، `احفظ كقالب`، الأفعال المرتبطة مع `فك الربط`، وروابط `goalDetailHref`/`goalEditHref`)، و`العادات` (تجميع الأفعال المرتبطة تحت عنوان ونسبة هدفها، وتعديل موضعي مضغوط `grid-cols-2` مع تلميح النقاط الأسبوعية المحسوب في `lib/data/`).
     * شريط زمني خطي أفقي أعلى `الفترات` يميّز الفترة الحالية بالزمردي، وحاوية فترات موحّدة بخطوط شعرية، وترتيب تفاصيل الفترة (`الهدف الرئيسي` ← `الأهداف تحت الرئيسي` ← `العادات التي تخدمها` ← زر `+ أضف هدفًا لهذه الفترة`)، مع ربط `period-delete-sheet` بمكدّس زر الرجوع `registerBackOverlay(..., 2, ...)`.
     * معاينة نصية مقروءة للتاريخ المختار عبر `formatLocalDate(value, locale)` بجانب كل `<input type="date">` لمنع غموض صيغة `MM/DD/YYYY`، وصف فلاتر أهداف مدمج واحد (`aria-label` + `<Select>` المخصّص)، ولمسة إضاءة علوية هادئة جدًا (`radial-gradient` بشفافية `0.06`) في خلفية الوضع الداكن دون تغيير قيمة `--bg: #080c10` المقروءة في `system-bars.ts`.
  3. **المحظورات والتوافق الهوائي (`Zero Legacy Defects & Pure OTA`):**
     * يُمنع منعًا باتًا: `<select>` الأصلي، اللون الأحمر `--danger` أو أزرار الحذف الحمراء (أرشفة/تعطيل فقط)، أهداف لمس أقل من `44–48px`، حشر نماذج الهدف أو الفعل الطويلة في Bottom Sheet، عكس أرقام BiDi، أو أي حساب رياضي داخل `app/` و`components/`.
     * **تحديث أندرويد الأصلي (`v1.4.5 Native Baseline` — `MirrorStaticWebViewClient` + `styles.xml`):** لإنهاء حلقة إعادة التوجيه اللانهائية في `Capacitor WebViewLocalServer.java:503` (عند `html5mode = true` لأي مسار بلا نقطة مثل `/ar/` أو `/ar/today/`) وإزالة `android:background` الخاطئ من `styles.xml`، أُنشئ `MirrorStaticWebViewClient.java` (يرث من `BridgeWebViewClient` ويعيد كتابة المسارات النظيفة إلى `<route>/index.html` مع حفظ معاملات الاستعلام وحارس `JSInjector` `available() > 0` وتوافق `minSdkVersion 23` و`Capgo OTA`) ورُبط في `MainActivity.java` مع اختبارات JUnit 4 في CI (`./gradlew testDebugUnitTest assembleRelease`)، ورُفع `APP_VERSION` و`MIN_NATIVE_VERSION` معًا إلى `'1.4.5'` (مع بقاء `lib/calc/*` و`lib/db/*` و`supabase/migrations/0001..0006` محميةً دون مساس، ليصبح APK `v1.4.5` هو الأساس الأصلي العامل لأي OTA مستقبلي `v1.4.6+`).
