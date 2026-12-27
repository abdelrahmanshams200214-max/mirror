# خطة تسليم: بناء تطبيق «مرآة» في Antigravity مع سوبابيس وجيت هاب

**النسخة:** 2.6 (27 ديسمبر 2026)
**الغرض:** ملف واحد يكفي لبناء التطبيق الحقيقي، لمطوّر يعرف المجال أو لأداة بناء آلي، بلا سؤال توضيحي.
**المرجع الملزم:** `goal-tracking-app-spec-ar-v1.14` (يُسمى في هذا الملف «الوثيقة»). كل رقم وقاعدة سلوك من الوثيقة، لا من النموذج الأولي.
**النموذج النهائي:** `habits-11h` (ملف HTML واحد بلا شبكة، إصدار بيانات 11). النموذج مرجع للشكل والتفاعل ولشكل البيانات المنقولة، لا للحساب.

---

## 0. كيف تُقرأ هذه الوثيقة

| الرمز | معناه |
| --- | --- |
| `§3.4` | قسم في الوثيقة المرجعية 1.14 |
| `(2.5)` | قسم في هذا الملف. أرقام الأقسام لاتينية دائمًا، وأرقام الكميات عربية في النص |
| «الدفتر» | جدول `logs` بوصفه دفتر إضافات لا خانة واحدة (§3.4) |
| «اللقطة» | صفوف تُجمّد الأسبوع: في `week_targets` لكل فعل (حصة ووزن ونقاط مطلوبة وأيام)، وفي `week_snapshots` الخصم المثبّت وأوزان السلبيات (§7.6) |
| «النموذج» | ملف `habits-11g` |
| «الحساب» | طبقة الحساب النقية في الكود، وهي المرجع الرقمي الوحيد |

**قاعدة التعارض، بالترتيب:** الوثيقة 1.14، ثم هذا الملف، ثم النموذج، ثم أي شيء آخر. الوثيقة 1.14 حسمت بنفسها التعارضات الخمسة التي كانت فيها (الملحق هـ)، فلم يبقَ في هذا الملف قرار يحسمه بدلًا عنها. وكل ما فيه إما نقل لنص الوثيقة، أو قرار تنفيذي في موضع سكتت عنه، أو مقارنة بين النموذج النهائي وما تقوله الوثيقة.

**ما لا يفعله هذا الملف:** لا يعيد كتابة القواعد السلوكية، ولا يفتح نقاشًا تصميميًا، ولا يضيف ميزة ليست في الوثيقة. وظيفته أن يحوّل «ما يجب أن يحدث» إلى «ما يُبنى، بأي ترتيب، وكيف يُختبر».

---

## 1. ملخص تنفيذي

### 1.1 ما يُبنى

تطبيق ويب حقيقي اسمه «مرآة»: عربي وإنجليزي، يعمل على الهاتف والحاسوب، بياناته في حسابه على سوبابيس فتظهر على كل أجهزته، ويعمل بلا اتصال ثم يزامن. يضع فيه المستخدم فتراته وأهدافه وأفعاله اليومية، ويسجّل ما فعله بضغطة، فيرى ثلاثة أرقام لا رابع لها: النسبة المنجزة من كل هدف، والمتبقي، ومعدل الوصول كقسمة صريحة. ومعها النقاط الأسبوعية والانتظام والسلاسل، مفصولة لا مدموجة (§7.13).

### 1.2 لمن

شخص عادي عنده هدف يمتد أشهرًا: حفظ قرآن، شهادة، عادة رياضية، كتاب على مراحل. يفتح التطبيق كل صباح من هاتفه، ويريد أن يعرف ثلاثة أشياء: ماذا أريد، وماذا فعلت، وأين وصلت. لا مدير مشاريع، ولا يريد مدرّبًا، ولا يريد تطبيق مهام آخر (§2.1، §2.5).

### 1.3 بأي مبدأ

**مرآة لا مستشار** (§1.2). عمليًا في الكود، هذا يعني أربعة قيود لا تُخترق:

1. **لا حكم في النص.** لا كلمة «متأخر»، ولا «ممتاز»، ولا «على المسار»، ولا صيغة أمر. كل النصوص من ملفات ترجمة، وتُراجع قائمة محظورة في الاختبارات.
2. **لا لون إنذاري.** لون واحد للتأكيد، ولا أحمر. الحالة السيئة تُعرض كرقم محايد.
3. **لا رقم مخترع.** كل رقم معروض يخرج من دالة في طبقة الحساب، ومكتوب أمامها قسم الوثيقة التي تحكمها. ممنوع حساب داخل مكوّن واجهة.
4. **لا قرار عن المستخدم.** التطبيق لا يوقف هدفًا ولا يؤرشف ولا يعدّل حصة من تلقاء نفسه؛ يعرض، والمستخدم يقرر.

### 1.4 ما لا يدخل النسخة الأولى، صريحًا

هذه ليست مؤجلة لضيق وقت، بل مستبعدة بالمبدأ (§9، §2.5، §13):

- لا إشعارات بأي نوع، ولا بريد تذكير، ولا رسائل. التطبيق صامت حتى يفتحه المستخدم.
- لا ذكاء اصطناعي: لا نصائح، ولا تلخيص، ولا تصنيف، ولا محادثة.
- لا مدير مهام، ولا صندوق مهام، ولا أولويات، ولا قسم مهام في شاشة اليوم. العمل لمرة واحدة يُسجَّل مرحلة داخل هدف (§2.5).
- لا مشاركة اجتماعية، ولا مقارنة بين مستخدمين، ولا روابط عامة لأهداف.
- لا مكتبة قوالب جاهزة ولا استيراد قوالب من خارج التطبيق؛ القالب شخصي (§5.8).
- لا تكامل تقويم، ولا قراءة وقت من مصدر خارجي.
- لا تقارير PDF ولا لوحات تحليلات ولا جمع بيانات سلوكية.
- لا حسابان لنفس الشخص، ولا أدوار إدارية، ولا لوحة إدارة.
- لا لغة ثالثة في الإصدار الأول، مع بنية ترجمة تقبلها بلا إعادة بناء.
- لا نوع مقياس رابع (لا هدف هابط)، ولا أوزان للمراحل (§13.2، §13.3).
- لا مزامنة في الخلفية والتطبيق مغلق؛ المزامنة عند الفتح والعودة إلى التبويب وبعد الكتابة وكل خمس دقائق أثناء الاستخدام (§11.4).
- لا مستورد لملف `habits-tracker-v1` القديم في الإصدار الأول؛ الوثيقة 1.14 نفسها تؤجله في §11.5 (ب).

### 1.5 ما حسمته الوثيقة 1.14، وما بقي مفتوحًا

النسخة 1.9 حسمت التعارضات الخمسة التي كانت تُربك المطوّر، والملحق هـ يثبتها بمواضعها المصحّحة:

1. العادات السالبة **داخل** النسخة الأولى (§12 كاملًا، والملحق ج صُحّح).
2. فترات الربط **تُنفَّذ كاملة في المنتج**، وقيد «ربط واحد» يخص النموذج المحلي وحده (§13.7 صُحّح).
3. مستورد `v10/v11` هو **المطلوب** في النسخة الأولى، ومستورد `habits-3` مؤجل (§11.5).
4. أسباب التعطّل **خمسة** بأسمائها: سفر، مرض، انشغال، سبب آخر (وملاحظته اختيارية)، بلا سبب (§3.5 و§11.2).
5. الأعمدة التي يوجبها النص أُثبتت في المخطط: `server_updated_at`، و`weight_snapshot`، و`required_points`، وأعمدة الترتيب (§11.2).

فلا يبقى على المطوّر أن يختار في أي من هذه الخمس. وما بقي مفتوحًا شيء واحد: مقارنة النموذج النهائي `v11` بما تفترضه الخطة، وقد فُعلت في القسم 10، ولا تتغيّر بها المعمارية ولا المراحل، بل خريطة الترحيل وحدها.

---

## 2. المعمارية

### 2.1 الحزمة، وتبريرها في سطرين

**Next.js 15 (App Router) + TypeScript على Vercel، وسوبابيس لـPostgres والمصادقة.** Next.js يعطي توجيهًا واضحًا، ودعم RTL وi18n من مسار واحد، ونشرًا تلقائيًا من الفرع الرئيسي بلا خادم نكتبه ونصونه. سوبابيس يعطي قاعدة علائقية بقيود حقيقية وسياسات صفوف ومصادقة برابط بريد، وهي الطبقة الوحيدة التي تحتاج خادمًا، فلا نبني API خاصًا.

هذا مطابق لاختيار §11.1 حرفًا بحرف، ولم أختر بديلًا لأن الوثيقة حسمته.

### 2.2 الطبقات الثلاث، وطبقة الحساب هي الأساس

| الطبقة | المجلد | القاعدة |
| --- | --- | --- |
| البيانات | `lib/data`, `lib/db`, `lib/supabase` | أنواع TypeScript مطابقة للجداول، ومحوّلات بين صفوف القاعدة ونماذج الواجهة، ومستودعات محلية |
| الحساب | `lib/calc` | دوال نقية، بلا React وبلا شبكة وبلا وقت حقيقي (الوقت واليوم مدخلان)، وكل دالة تحمل تعليقًا بقسم الوثيقة |
| الواجهة | `app`, `components` | تقرأ من الحساب وتكتب إلى البيانات. لا حساب داخل مكوّن، ولا رقم مشتق يُخزَّن |

**طبقة الحساب تُبنى أولًا، وقبل أي شاشة، وبواجهة مأخوذة من النموذج النهائي.** النسخة `v11` عزلت الحساب في كائن `Calc` واحد لا يلمس الشاشة، وهذه أول مرة يصير فيها الحساب معزولًا فعلًا في هذا المشروع. فبدل أن تُوصف الطبقة وصفًا عامًا، تُنقل واجهتها كما هي، وتُعاد كتابتها نقية:

```
lib/calc/
├─ ratio.ts        goal, at, sum, ownSum, sumAt, ownSumAt, remaining, total, period   §7.2، §7.9، §7.12
├─ points.ts       week, target, pct, score, day, deduction                           §7.6، §12.5
├─ streak.ts       action, best, habit                                                §7.8
├─ consistency.ts  value, detail, dayStatus                                           §7.7
├─ rate.ts         of, days                                                           §7.5
├─ snap.ts         closed, of, targetLive, target, weight, goalTotal, write, onWrite, freeze   §7.6
├─ day-total.ts    dayTotal                                                           §3.4 و(3.7)
├─ expected-days.ts, stages.ts, negatives.ts                                          §7.6، §4.3، §12.5
```

**لماذا هذه الواجهة بالذات:** لأن النموذج النهائي يطبّقها، فتصير المقارنة بين التطبيق الجديد والنموذج مقارنة دالة بدالة، لا انطباعًا عامًا. وكل دالة تُكتب نقية: تأخذ السياق مدخلًا (الصفوف، الأفعال، الحصص، الإعدادات، تاريخ اليوم) ولا تقرأ حالة عامة، بخلاف `Calc` في النموذج التي تقرأ `S` من الإغلاق. هذا الفرق مقصود، وهو ما يجعل الاختبار ممكنًا بلا متصفح.

**اختبارات تقرأ الوثيقة.** النموذج النهائي بدأ في `v11` ما لم يكن في `v10`: اختبارات قواعد مكتوبة أمام كل قاعدة، يحمل كل اختبار اقتباس نصّ القاعدة ورقم قسمها، مثل `§7.2: «النسبة = A ÷ T … لا سقف»`. هذه الفكرة تُنقل إلى المستودع الحقيقي وتُشدّ خطوة واحدة: الاختبار لا يقتبس القاعدة في تعليق فقط، بل **يقرأ نصها من ملف الوثيقة ويتحقق من وجوده**. الشكل:

```
tests/rules/
├─ manifest.ts             الأقسام الملزمة، وأقل عدد اختبارات لكل قسم
├─ 7.2-percent.test.ts     … وملف لكل قاعدة
└─ doc.test.ts             يقرأ docs/spec-ar-v1.14.md، ويؤكد لكل اختبار أن اقتباسه موجود
                           حرفيًا داخل القسم المذكور، وأن كل قسم في manifest له اختبار،
                           وأن لا اختبار يشير إلى قسم غير موجود
```

الأثر: إن غُيّر نص قاعدة في الوثيقة، تسقط الاختبارات حتى يُقرأ التغيير ويُحدَّث الاختبار معه. فلا تنحرف الشيفرة عن الوثيقة صامتة، ولا تبقى الوثيقة وصفًا لا يُقرأ.

**قاعدة صارمة تُفحص آليًا:** مكوّنات `app/` و`components/` لا تحتوي عمليات حسابية على أرقام التطبيق (لا `/`، ولا `*`، ولا `Math.` على كميات أو نسب). كل ما تعرضه يأتي من `lib/calc`. تُفرض بقاعدة ESLint في المرحلة الأولى.

### 2.3 سوبابيس

- **القاعدة:** مخطط `public` وحده، ٢٣ جدولًا، وكل جدول فيه `user_id` ومفتاح أساسي `uuid`، و`created_at`، و`updated_at` يُحدّثه مُشغّل، و`server_updated_at` يضبطه الخادم عند كل كتابة وهو مرجع ترتيب الصفوف عند التعارض (§11.2).
- **الهجرات:** ملفات مرقّمة في `supabase/migrations`، ولا تُعدَّل هجرة نُشرت (§11.7). السكربتات الكاملة في (3.3) إلى (3.5).
- **المصادقة:** مزوّد واحد أساسي، بريد برابط دخول، بلا كلمة مرور. الجلسة ٣٠ يومًا وتُجدَّد تلقائيًا. عند أول دخول يُنشأ صف `profiles` بمُشغّل على `auth.users` بدالة `security definer`، وإلا منعته RLS لأن المُشغّل لا يعمل بجلسة المستخدم بعد (§11.3).
- **الصلاحيات:** RLS مُفعَّل على كل جدول، وسياسة «صاحب الصف» على كل جدول فيه `user_id`، وسياسة `id = auth.uid()` على `profiles`. ومعها مُشغّل يمنع ربط صف بمستخدم آخر، لأن RLS تحمي الصفوف ولا تحمي العلاقات (§11.2).
- **لا خادم وسيط:** كل قراءة وكتابة تذهب من المتصفح إلى سوبابيس بعميل `@supabase/supabase-js` بجلسة المستخدم. لا مفاتيح خدمة في الواجهة، ولا دوال حافة إلا دالة واحدة للتصحيح (3.4).

### 2.4 التخزين المحلي

IndexedDB عبر Dexie، لأن التطبيق يجب أن يعمل بلا اتصال ويُسجّل بضغطة واحدة بلا انتظار شبكة (§11.4).

| المخزن | المفتاح | ملاحظة |
| --- | --- | --- |
| `profiles` | `id` | صف واحد للمستخدم الحالي |
| `periods`, `goals`, `stage_items`, `actions`, `action_goal_links`, `action_targets`, `logs`, `week_targets`, `week_snapshots`, `goal_week_snapshots`, `goal_completions`, `day_marks`, `action_exceptions`, `goal_links`, `negative_habits`, `negative_occurrences`, `templates`, `timer_sessions`, `goal_changes`, `action_adjustments`, `export_snapshots`, `sync_conflicts` | `id` | مطابقة للجداول، بفهارس على `updated_at` و`server_updated_at` و`user_id` وحيث تلزم |
| `outbox` | `id` | طابور الصادر: `{id, table, row_id, op, payload, created_at, attempts, last_error}` |
| `meta` | `key` | مؤشرات السحب لكل جدول، معرّف الجهاز، آخر مزامنة، بصمة الترحيل |

المعرّفات `uuid v4` تُولَّد على الجهاز قبل أي كتابة، فلا يعتمد شيء على الخادم ليُعرَّف الصف.

### 2.5 المزامنة

محلي أولًا، ومزامنة في الخلفية (§11.4). التفصيل التنفيذي:

**الدفع:** كل كتابة تُحفظ محليًا وتُضاف إلى `outbox` في المعاملة نفسها. يُفرَّغ الطابور بالترتيب الزمني عند توفر الاتصال، وعند العودة إلى التبويب، وبعد كل كتابة (بتأخير ثانيتين)، وكل خمس دقائق أثناء الاستخدام. الصف يُكتب بـ`upsert` على مفتاحه، فتكون إعادة الإرسال آمنة.

**السحب:** لكل جدول، `select * where updated_at > cursor order by updated_at limit 500`، ثم تحديث المؤشر إلى أقصى `updated_at` وصل. يُحفظ المؤشر في `meta`. وعند التعارض، الترتيب بـ`server_updated_at` لا بساعة الجهاز.

**الحذف:** حذف ناعم فقط. `deleted_at` يُزامن كقيمة عادية، ولا يُحذف الصف من الخادم قبل أن يصل الحذف إلى كل الأجهزة (§11.4).

**التعارض، ثلاثة أنواع لا أكثر:**

1. **إضافة في الدفتر:** لا تعارض أصلًا. كل إضافة صف بمعرّف مستقل، فإضافة من الهاتف وإضافة من الحاسوب تُجمعان، لأن كلتاهما وقعت (§10.19).
2. **تصحيح:** يُحفظ كلاهما، ويُسجَّل التعارض في `sync_conflicts`، ويُطبَّق الأحدث بـ`server_updated_at`، ولا تُجمع القيمتان. المسار الوحيد للتصحيح هو دالة `log_correction` في (3.4)، وهي التي تكتب صف التعارض.
3. **بيانات وصفية (اسم فعل، حصة، هدف كلي، ربط، فترة):** آخر كتابة تفوز، بوقت `updated_at` من الخادم لا من ساعة الجهاز.

**معرّف الجهاز:** `uuid` في `localStorage`، يُرسل مع التصحيحات، ويُخزَّن في `sync_conflicts.device_id`.

**مؤشرات الواجهة:** سطر صغير أعلى الإعدادات: «متزامن»، أو «بانتظار الاتصال، ٣ تغييرات»، أو «تعارض حُلّ في ١٢ مارس». وزر «زامن الآن»، وزر «تحميل البيانات من الخادم» لجهاز جديد.

**ما لا يُبنى:** لا CRDT، ولا مزامنة في الخلفية، ولا Realtime. الحاجة اليومية يغطيها الطابور والسحب التزايدي.

### 2.6 النشر والمستودع

- `main` دائم النشر على Vercel، و`dev` للتطوير، وفروع قصيرة للميزات (§11.7).
- هجرات سوبابيس تُطبَّق بأمر واحد في CI على `main` فقط، بعد نجاح الاختبارات.
- فحص تلقائي عند كل دفع: `typecheck`، `lint`، اختبارات الوحدة، اختبارات قواعد الوثيقة، بناء المشروع.
- متغيرات البيئة: `NEXT_PUBLIC_SUPABASE_URL`، `NEXT_PUBLIC_SUPABASE_ANON_KEY` فقط. لا مفتاح خدمة في أي مكان في الواجهة.
- بيئة تجريبية منفصلة بمشروع سوبابيس ثانٍ، تُنشر عليها كل مرحلة قبل التالية (§11.6).

### 2.7 شجرة المجلدات

```
mirror/
├─ AGENTS.md                      قواعد ثابتة تُقرأ في كل مهمة (2.8)
├─ .agents/rules/                 invariants.md, calculation.md, sql.md, ui.md
├─ app/
│  ├─ [locale]/layout.tsx         RTL/LTR، الخط، الاتجاه
│  ├─ [locale]/(app)/today/page.tsx
│  ├─ [locale]/(app)/goals/page.tsx
│  ├─ [locale]/(app)/goals/[id]/page.tsx
│  ├─ [locale]/(app)/progress/page.tsx
│  ├─ [locale]/(app)/progress/week/[start]/page.tsx
│  ├─ [locale]/(app)/progress/obstacles/page.tsx
│  ├─ [locale]/(app)/settings/page.tsx
│  ├─ [locale]/(app)/periods/page.tsx
│  ├─ [locale]/onboarding/page.tsx
│  └─ [locale]/import/page.tsx
├─ components/                    مكوّنات عرض بلا حساب
├─ lib/
│  ├─ calc/                       دوال نقية، ملف لكل مجموعة كما في (2.2)
│  ├─ data/                       الأنواع، المحوّلات، المستودعات
│  ├─ db/                         مخطط Dexie، الطابور الصادر، المزامنة
│  ├─ supabase/                   العميل، الأنواع المولّدة
│  ├─ i18n/                       ar.json، en.json، التنسيق
│  └─ import/                     المستورد المتحقق، مستورد v10/v11
├─ supabase/migrations/           0001_schema.sql، 0002_guards.sql، 0003_rls.sql
├─ tests/unit | rules | integration | e2e
└─ docs/                          هذا الملف، spec-ar-v1.14.md، تقرير الترحيل، سجل القرارات
```

### 2.8 قواعد Antigravity الثابتة

Antigravity يقرأ `AGENTS.md` و`.agents/rules/*.md` من جذر المستودع ويحقنها في كل محادثة. لذلك تُكتب القيود مرة واحدة هناك، ولا تُشرح في كل مهمة. النص الجاهز للصق في `AGENTS.md`:

```markdown
# مرآة: قواعد ثابتة

الوثيقة المرجعية: docs/spec-ar-v1.14.md. عند أي تعارض، الوثيقة تسبق كل شيء، ثم docs/antigravity-handoff.md.

## المبدأ
مرآة لا مستشار: يقيس ويعرض، ولا يحكم ولا ينصح ولا يلوم.

## ممنوع في أي نص واجهة
«متأخر»، «متقدم»، «على المسار»، «ممتاز»، «تحتاج أن تزيد»، وأي صيغة أمر أو تقييم. لا لون أحمر ولا إنذاري. النصوص كلها من lib/i18n/ar.json و en.json، ولا نص مكتوب داخل مكوّن.

## ممنوع في الكود
- حساب داخل مكوّن واجهة. كل رقم من lib/calc.
- حفظ قيمة مشتقة (نسبة، نقاط، معدل، انتظام، سلسلة) في القاعدة أو في الحالة.
- حذف صف له سجل. الحذف الناعم فقط، والإلغاء `voided` لا الحذف.
- تعديل هجرة نُشرت في supabase/migrations.
- مفتاح خدمة سوبابيس في أي كود يوصل للمتصفح.

## إلزامي
- كل دالة في lib/calc نقية، والوقت والتاريخ مدخلان، وفي تعليقها قسم الوثيقة.
- كل قاعدة حسابية لها اختبار في tests/rules يحمل رقم قسمها، ويقتبس نصها، ويمر على doc.test.ts.
- كل جدول: RLS مُفعَّل، سياسة صاحب الصف، ومُشغّل تحقق العلاقات، و server_updated_at.
- كل شاشة تعمل بالعربية والإنجليزية بلا نص ناقص ولا كسر تخطيط.
- قبل كل تسليم: npm run typecheck && npm run lint && npm test && npm run build.
```

---

## 3. نموذج البيانات

### 3.1 المبادئ السبعة التي يُبنى عليها كل جدول

1. **المعرّف يُولَّد على الجهاز.** `uuid v4` قبل أي كتابة، فلا يعتمد شيء على الخادم ليعرف هوية الصف، وتكون إعادة الإرسال آمنة (§3.4، §11.4).
2. **الدفتر إضافي لا خانة.** كل زيادة صف، وكل جلسة مؤقّت صف، وكل تصحيح صف مستقل يشير إلى ما يلغيه. لا يُحدَّث صف سجل ولا يُحذف، والإلغاء `voided` مع وقته (§3.4).
3. **لا قيمة مشتقة محفوظة.** النسبة والمتبقي والمعدل والنقاط والانتظام والسلاسل تُحسب من الدفتر عند القراءة. الاستثناء الوحيد المسموح: لقطة الأسبوع (`week_targets`) ولقطة هدف الأسبوع (`goal_week_snapshots`) وتاريخ بلوغ المئة (`goal_completions`)، لأن الوثيقة توجبها صريحًا (§7.6، §3.2). واللقطتان ليستا قيمة مشتقة، بل تجميد لقيم سارية في ذلك الأسبوع.
4. **التاريخ المحلي هو التاريخ.** `log_date` تاريخ محلي ثابت لا يتغيّر بتغيّر المنطقة الزمنية، و`logged_at` لحظة للتسجيل والترتيب فقط (§7.10).
5. **الحذف ناعم.** `deleted_at` في كل جدول يظهر للمستخدم فيه حذف. ولا حذف نهائي إلا داخل «إعادة تعيين كل البيانات» بعد تصدير وتأكيد كتابي (§10.8).
6. **العلاقات محميّة على الخادم.** RLS تحمي الصفوف، والمُشغّلات تحمي العلاقات: سجل على فعل لا يملكه المستخدم مرفوض في القاعدة لا في الواجهة (§11.2).
7. **الترتيب بوقت الخادم.** كل جدول مزامن يحمل `server_updated_at` يضبطه مُشغّل، وهو المرجع الوحيد لترتيب الصفوف عند التعارض. ساعة الجهاز تُستخدم للتسجيل، لا للحكم بين كتابتين (§11.2، §10.19).

### 3.2 الجداول، الثلاثة والعشرون

**قائمة الأعمدة الملزمة هي السكربتات في (3.3) إلى (3.5)، وهذا الجدول للغرض والعلاقة فقط.**

| الجدول | الغرض | المفتاح | العلاقات |
| --- | --- | --- | --- |
| `profiles` | إعدادات المستخدم: اللغة، المنطقة الزمنية، بداية الأسبوع، يوم الراحة، إظهار المعدل، آخر تصدير وتذكيره | `id` = `auth.users(id)` | أصل كل الجداول بـ`user_id` |
| `periods` | فترة تنظيمية بتاريخين، بلا أثر في أي حساب، ومعها هدفها الرئيسي للعرض وعلامة أرشفتها | `id` | ← `goals.main_goal_id` و`goals.period_id` |
| `goals` | هدف بمقياس من ثلاثة، وقد يكون أبًا | `id` | ← `periods`، ← `goals.parent_goal_id`، ← `actions.goal_id` |
| `stage_items` | مراحل هدف مقياسه «مراحل»، داخل صفحة الهدف لا شاشة مستقلة | `id` | ← `goals` |
| `actions` | الالتزام المتكرر: نوع مقياس ووحدة وحصة ووزن وتكرار | `id` | ← `goals` (اختياري)، ← `action_goal_links` |
| `action_goal_links` | فترات الربط المؤرخة: `from_date` و`to_date` | `id` | ← `actions`، ← `goals` |
| `action_targets` | تأريخ سريان الحصة الأسبوعية ووزن النقاط | `id` | ← `actions` |
| `logs` | دفتر الإضافات: إدخال وتصحيح وإلغاء، ومصدره يدوي أو مؤقّت أو منقول | `id` (من الجهاز) | ← `actions`، ← `stage_items` عند المراحل |
| `week_targets` | لقطة الأسبوع لكل فعل: الحصة الأصلية والمعدّلة، والوزن المجمّد، والنقاط المطلوبة، والأيام | `id` | ← `actions`، فريد على `(action_id, week_start)` |
| `week_snapshots` | لقطة الأسبوع المغلق: الخصم المثبّت وأوزان السلبيات وقت الإغلاق وسببه وتوقيته | `id` | ← `profiles`، فريد على `(user_id, week_start)` |
| `goal_week_snapshots` | هدف الأسبوع كما كان لكل هدف، لحفظ نسبة أسبوع قديم بعد تغيير الهدف الكلي | `id` | ← `goals`، فريد على `(goal_id, week_start)` |
| `goal_completions` | تاريخ كل بلوغ ١٠٠٪، للتاريخ وحده لا للحالة | `id` | ← `goals` |
| `day_marks` | علامة اليوم: راحة أو مبرَّر بسبب وملاحظة | `id` | فريد على `(user_id, day_date)` |
| `action_exceptions` | استثناء فعل ليوم أو مدى بسببه | `id` | ← `actions` |
| `goal_links` | روابط الهدف، للعرض فقط | `id` | ← `goals` |
| `negative_habits` | العادة السلبية: الاسم والوزن والحالة | `id` | ← `negative_occurrences` |
| `negative_occurrences` | واقعة في يوم: وقعت أو لم تقع، بالوزن لحظة التسجيل | `id` (من الجهاز) | ← `negative_habits`، فريد على `(negative_id, log_date)` |
| `templates` | قالب شخصي: شكل بلا بيانات، `payload jsonb` | `id` | لا مرجع لهدف أو فعل |
| `timer_sessions` | جلسة مؤقّت: بداية ونهاية وثوانٍ والصف الذي أنشأته | `id` | ← `actions`، ← `logs` |
| `goal_changes` | تدقيق تغييرات الهدف، للقراءة فقط | `id` | ← `goals` |
| `action_adjustments` | تدقيق تعديلات الفعل، ومنها سؤال التعثّر | `id` | ← `actions` |
| `export_snapshots` | سجل النسخ: الإصدار وعدد الصفوف ونتيجة اختبار الاستعادة | `id` | لا علاقة أبوّة |
| `sync_conflicts` | تعارض تصحيح: الصفان والقيمتان والقرار | `id` | ← `logs` منطقيًا بـ`row_id` |

**الجدولان اللذان يحملان الحساب:** `logs` هو المصدر الوحيد لكل رقم (§3.4، §7.2)، و`week_targets` هو ما يجعل الأسبوع المغلق لا يتغيّر بعد انتهائه (§7.6). و`goal_week_snapshots` هو ما يجعل نسبة أسبوع قديم لا تتغيّر بتغيّر الهدف الكلي.

**أعمدة يحملها المخطط لأجل الاستيراد:** `periods.main_goal_id`، و`periods.is_archived`، و`goals.unit_key`، و`actions.unit_key`، و`actions.is_archived`، و`actions.stalled_ack_on`، و`logs.seq`، و`logs.edited_at`، وجدول `goal_week_snapshots`. هذه يوجبها §11.2 في الوثيقة 1.14 لأن النموذج يحملها، وحذفها يعني فقدها عند النقل. وخريطتها في (4.3).

### 3.3 سكربت الجداول والقيود (`supabase/migrations/0001_schema.sql`)

يُنفَّذ على مشروع فارغ. صُحّح تحليليًا بمحلّل PostgreSQL، وفيه قيد الاستبعاد الذي يمنع تقاطع الفترتين، والفهرسان اللذان يمنعان فترتَي ربط مفتوحتين لفعل واحد وتعليمَ مرحلةٍ مرتين.

```sql
-- ============================================================
-- مرآة: المخطط الأساسي (0001_schema.sql)
-- المرجع: وثيقة المواصفات 1.8، §3 (الكيانات) و§11.2 (جداول سوبابيس)
-- يُنفَّذ مرة واحدة على مشروع سوبابيس فارغ.
-- ============================================================

create extension if not exists pgcrypto;
create extension if not exists btree_gist;

-- ---------- profiles ----------
create table public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  locale          text not null default 'ar' check (locale in ('ar','en')),
  timezone        text not null default 'Africa/Cairo',
  week_start      smallint not null default 6 check (week_start between 0 and 6),
  rest_weekday    smallint check (rest_weekday between 0 and 6),
  show_rate       boolean not null default true,
  schema_version  integer not null default 1,
  onboarded_at    timestamptz,
  last_export_at  timestamptz,
  export_reminder boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ---------- periods ----------
create table public.periods (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  starts_on   date not null,
  ends_on     date not null,
  sort_order  integer not null default 0,
  note        text check (note is null or char_length(note) <= 120),
  main_goal_id uuid,
  is_archived boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  constraint periods_dates_ordered check (ends_on > starts_on)
);
alter table public.periods add constraint periods_no_overlap
  exclude using gist (user_id with =, daterange(starts_on, ends_on, '[]') with &&)
  where (deleted_at is null);
create index periods_user_idx on public.periods (user_id, starts_on) where deleted_at is null;

-- ---------- goals ----------
create table public.goals (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles (id) on delete cascade,
  period_id         uuid references public.periods (id) on delete restrict,
  parent_goal_id    uuid references public.goals (id) on delete restrict,
  name              text not null check (char_length(name) between 1 and 120),
  note              text check (note is null or char_length(note) <= 500),
  measure_type      text not null check (measure_type in ('count','duration','stages')),
  unit              text not null check (char_length(unit) between 1 and 40),
  total_target      numeric(14,4) not null,
  deadline          date,
  status            text not null default 'active' check (status in ('active','paused','archived','abandoned')),
  paused_from       date,
  paused_until      date,
  deadline_shifted  boolean not null default false,
  is_favorite       boolean not null default false,
  unit_key          text,
  sort_order        integer not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz,
  constraint goals_total_positive check (
    (measure_type = 'stages' and total_target >= 0)
    or (measure_type <> 'stages' and total_target > 0)),
  constraint goals_not_own_parent check (parent_goal_id is distinct from id),
  constraint goals_pause_dates check (
    (paused_from is null and paused_until is null)
    or (paused_from is not null and (paused_until is null or paused_until >= paused_from)))
);
alter table public.periods
  add constraint periods_main_goal_fk foreign key (main_goal_id)
  references public.goals (id) on delete set null;

create index goals_user_status_idx on public.goals (user_id, status) where deleted_at is null;
create index goals_period_idx on public.goals (period_id);
create index goals_parent_idx on public.goals (parent_goal_id);

-- ---------- stage_items ----------
create table public.stage_items (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  goal_id       uuid not null references public.goals (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 120),
  position      integer not null default 0,
  due_on        date,
  status        text not null default 'active' check (status in ('active','done','cancelled')),
  completed_on  date,
  cancelled_on  date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  constraint stage_done_dated check (status <> 'done' or completed_on is not null),
  constraint stage_cancelled_dated check (status <> 'cancelled' or cancelled_on is not null)
);
create index stage_items_goal_idx on public.stage_items (goal_id, position) where deleted_at is null;

-- ---------- actions ----------
create table public.actions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  goal_id         uuid references public.goals (id) on delete restrict,
  measure_type    text not null check (measure_type in ('count','duration','stages')),
  unit            text not null check (char_length(unit) between 1 and 40),
  name            text not null check (char_length(name) between 1 and 100),
  recurrence      text not null default 'daily' check (recurrence in ('daily','weekly_count','specific_days','interval_days')),
  days_of_week    smallint[],
  times_per_week  smallint,
  interval_days   smallint,
  interval_anchor date,
  starts_on       date not null default current_date,
  input_step      numeric(8,4) not null default 1 check (input_step > 0),
  is_paused       boolean not null default false,
  paused_until    date,
  sort_order      integer not null default 0,
  unit_key        text,
  is_archived     boolean not null default false,
  stalled_ack_on  date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  constraint actions_recurrence_fields check (
    (recurrence = 'daily'
      and days_of_week is null and times_per_week is null
      and interval_days is null and interval_anchor is null)
    or (recurrence = 'specific_days'
      and days_of_week is not null and cardinality(days_of_week) between 1 and 7
      and days_of_week <@ array[0,1,2,3,4,5,6]::smallint[]
      and times_per_week is null and interval_days is null and interval_anchor is null)
    or (recurrence = 'weekly_count'
      and times_per_week between 1 and 7
      and days_of_week is null and interval_days is null and interval_anchor is null)
    or (recurrence = 'interval_days'
      and interval_days between 2 and 365 and interval_anchor is not null
      and days_of_week is null and times_per_week is null)),
  constraint actions_paused_until check (paused_until is null or is_paused)
);
create index actions_user_idx on public.actions (user_id, sort_order) where deleted_at is null;
create index actions_goal_idx on public.actions (goal_id) where deleted_at is null;

-- ---------- action_goal_links ----------
create table public.action_goal_links (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  action_id   uuid not null references public.actions (id) on delete cascade,
  goal_id     uuid not null references public.goals (id) on delete cascade,
  from_date   date not null,
  to_date     date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint link_window_ordered check (to_date is null or to_date >= from_date)
);
create unique index link_one_open_per_action on public.action_goal_links (action_id) where to_date is null;
create index link_action_idx on public.action_goal_links (action_id, from_date);
create index link_goal_idx on public.action_goal_links (goal_id, from_date);

-- ---------- action_targets ----------
create table public.action_targets (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  action_id       uuid not null references public.actions (id) on delete cascade,
  effective_from  date not null,
  weekly_target   numeric(14,4) not null check (weekly_target > 0),
  points_weight   numeric(6,2) not null default 1 check (points_weight between 0 and 100),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (action_id, effective_from)
);
create index action_targets_action_idx on public.action_targets (action_id, effective_from desc);

-- ---------- logs (دفتر الإضافات) ----------
create table public.logs (
  id          uuid primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  action_id   uuid not null references public.actions (id) on delete restrict,
  stage_id    uuid references public.stage_items (id) on delete restrict,
  log_date    date not null,
  logged_at   timestamptz not null,
  server_at   timestamptz not null default now(),
  quantity    numeric(14,4) not null check (quantity >= 0),   -- ٤ منازل: مسار الكميات في النموذج
  kind        text not null check (kind in ('entry','correction')),
  source      text not null default 'manual' check (source in ('manual','timer','migrated')),
  scope       text check (scope in ('row','day')),
  supersedes  uuid[] not null default '{}',
  voided      boolean not null default false,
  voided_at   timestamptz,
  edited_at   timestamptz,
  seq         bigint not null default 0,
  note        text check (note is null or char_length(note) <= 300),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  constraint logs_scope_by_kind check (
    (kind = 'correction' and scope is not null) or (kind = 'entry' and scope is null)),
  constraint logs_stage_only_on_entry check (stage_id is null or kind = 'entry'),
  constraint logs_stage_quantity check (stage_id is null or quantity = 1),
  constraint logs_voided_dated check (voided = false or voided_at is not null)
);
create index logs_user_date_idx on public.logs (user_id, log_date);
create index logs_action_date_idx on public.logs (action_id, log_date);
-- المرحلة الواحدة لا تُعلَّم مرتين. أُضيف شرط voided إلى شرط الوثيقة (deleted_at is null)
-- لأن الرجوع عن الإكمال يُلغي الصف ولا يحذفه (§3.4)، فبغير هذا الشرط يتعذّر إعادة تعليم المرحلة.
create unique index logs_one_per_stage on public.logs (stage_id)
  where stage_id is not null and deleted_at is null and voided = false;

-- ---------- week_targets (لقطات الأسابيع) ----------
create table public.week_targets (
  id                       uuid primary key default gen_random_uuid(),
  user_id                  uuid not null references public.profiles (id) on delete cascade,
  action_id                uuid not null references public.actions (id) on delete cascade,
  week_start               date not null,
  expected_days            smallint check (expected_days between 0 and 7),
  available_days           smallint check (available_days between 0 and 7),
  original_target          numeric(14,4) not null,
  adjusted_target          numeric(14,4) not null,
  weight_snapshot          numeric(6,2),
  required_points          numeric(14,4),
  snapshot_at              timestamptz,
  frozen_at                timestamptz,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  unique (action_id, week_start),
  constraint week_targets_days check (
    available_days is null or expected_days is null or available_days <= expected_days)
);
create index week_targets_week_idx on public.week_targets (user_id, week_start);

-- ---------- week_snapshots (لقطة الأسبوع المغلق: الخصم وأوزان السلبيات) ----------
-- الأعمدة كما في §11.2 من 1.14. الخصم يُحسب لحظة اللقطة ويُثبَّت، فلا يغيّره تعديل وزن
-- عادة سلبية لاحق (§7.6، §12.6). و`negatives` خريطة {معرّف العادة: {weight}} وقت اللقطة.
create table public.week_snapshots (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  week_start    date not null,
  snapshot_at   timestamptz,
  reason        text not null default 'log' check (reason in ('log','close','test')),
  deduction     numeric(14,2) not null default 0 check (deduction >= 0),
  negatives     jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (user_id, week_start)
);

-- ---------- goal_completions ----------
create table public.goal_completions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  goal_id     uuid not null references public.goals (id) on delete cascade,
  reached_on  date not null,
  percentage  numeric(6,2) not null,
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create unique index goal_completions_once on public.goal_completions (goal_id, reached_on)
  where deleted_at is null;

-- ---------- goal_week_snapshots (هدف الأسبوع كما كان، لحفظ نسبة أسبوع قديم) ----------
create table public.goal_week_snapshots (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  goal_id       uuid not null references public.goals (id) on delete cascade,
  week_start    date not null,
  total_target  numeric(14,4) not null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (goal_id, week_start)
);

-- ---------- day_marks ----------
create table public.day_marks (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  day_date    date not null,
  kind        text not null check (kind in ('rest','justified')),
  reason      text check (reason in ('travel','illness','busy','other','none')),
  note        text check (note is null or char_length(note) <= 200),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create unique index day_marks_one_per_day on public.day_marks (user_id, day_date)
  where deleted_at is null;

-- ---------- action_exceptions ----------
create table public.action_exceptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  action_id   uuid not null references public.actions (id) on delete cascade,
  from_date   date not null,
  to_date     date not null,
  reason      text not null check (reason in ('travel','illness','busy','other')),
  note        text check (note is null or char_length(note) <= 200),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  constraint exception_window_ordered check (to_date >= from_date)
);
create index action_exceptions_idx on public.action_exceptions (action_id, from_date);

-- ---------- goal_links ----------
create table public.goal_links (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  goal_id     uuid not null references public.goals (id) on delete cascade,
  label       text not null check (char_length(label) between 1 and 80),
  url         text not null check (url ~* '^https?://'),
  position    integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index goal_links_goal_idx on public.goal_links (goal_id, position);

-- ---------- negative_habits ----------
create table public.negative_habits (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  weight      numeric(4,2) not null default 1 check (weight between 0.5 and 10),
  status      text not null default 'active' check (status in ('active','archived')),
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);

-- ---------- negative_occurrences ----------
create table public.negative_occurrences (
  id              uuid primary key,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  negative_id     uuid not null references public.negative_habits (id) on delete restrict,
  log_date        date not null,
  occurred        boolean not null,
  weight_applied  numeric(4,2) not null check (weight_applied between 0.5 and 10),
  reason          text check (reason in ('travel','busy','illness','fatigue','none','other')),
  note            text check (note is null or char_length(note) <= 200),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz
);
create unique index negative_occurrences_once on public.negative_occurrences (negative_id, log_date)
  where deleted_at is null;
create index negative_occurrences_user_date on public.negative_occurrences (user_id, log_date);

-- ---------- templates ----------
create table public.templates (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  kind        text not null check (kind in ('goal','action')),
  payload     jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);

-- ---------- timer_sessions ----------
create table public.timer_sessions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  action_id   uuid not null references public.actions (id) on delete restrict,
  started_at  timestamptz not null,
  ended_at    timestamptz,
  seconds     integer check (seconds is null or seconds >= 0),
  log_date    date not null,
  status      text not null default 'running' check (status in ('running','done','discarded')),
  log_id      uuid references public.logs (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index timer_sessions_running on public.timer_sessions (user_id, status);

-- ---------- goal_changes ----------
create table public.goal_changes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  goal_id     uuid not null references public.goals (id) on delete cascade,
  field       text not null,
  old_value   text,
  new_value   text,
  changed_at  timestamptz not null default now(),
  created_at  timestamptz not null default now()
);
create index goal_changes_goal_idx on public.goal_changes (goal_id, changed_at desc);

-- ---------- action_adjustments ----------
create table public.action_adjustments (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  action_id   uuid not null references public.actions (id) on delete cascade,
  kind        text not null check (kind in ('target_down','pause','move','dismiss','manual')),
  old_value   jsonb,
  new_value   jsonb,
  source      text not null check (source in ('struggling_prompt','user')),
  created_at  timestamptz not null default now()
);

-- ---------- export_snapshots ----------
create table public.export_snapshots (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles (id) on delete cascade,
  schema_version    integer not null,
  record_counts     jsonb not null default '{}'::jsonb,
  byte_size         integer,
  restore_tested_at timestamptz,
  restore_ok        boolean,
  note              text,
  created_at        timestamptz not null default now()
);

-- ---------- sync_conflicts ----------
create table public.sync_conflicts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  table_name  text not null,
  row_id      uuid not null,
  device_id   text,
  resolution  text not null,
  payload     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index sync_conflicts_user_idx on public.sync_conflicts (user_id, created_at desc);

-- ---------- server_updated_at على كل جدول مزامن (§11.2) ----------
-- مرجع ترتيب الصفوف عند التعارض، يضبطه الخادم ولا تُستخدم ساعة الجهاز له.
do $$
declare t text;
begin
  foreach t in array array['profiles','periods','goals','stage_items','actions',
                           'action_goal_links','action_targets','logs','week_targets','week_snapshots',
                           'goal_week_snapshots','goal_completions','day_marks',
                           'action_exceptions','goal_links','negative_habits',
                           'negative_occurrences','templates','timer_sessions',
                           'goal_changes','action_adjustments','export_snapshots',
                           'sync_conflicts']
  loop
    execute format('alter table public.%I add column server_updated_at timestamptz not null default now()', t);
  end loop;
end $$;

```

### 3.4 سكربت الحرّاس والقيود الحيّة (`supabase/migrations/0002_guards.sql`)

المُشغّلات هنا ليست تحسينًا، بل تنفيذ لنصوص الوثيقة التي لا يمكن تنفيذها بقيد ثابت: قفل المقياس بعد أول سجل (§4.5، §10.6)، ومنع عمق الشجرة أكثر من مستويين (§3.2، §10.10)، وشروط الربط لحظة الربط لا بعده (§3.3، §10.21)، ورفض السجل المستقبلي بالتوقيت المحلي (§3.4، §10.12)، واشتقاق الهدف الكلي لهدف المراحل من عدد مراحله (§4.3، §10.9)، وتجميد الأسبوع المغلق (§7.6)، ومنع الحذف النهائي لما له سجل (§10.8، §12.9)، وضبط `server_updated_at` عند كل كتابة (§11.2)، ودالة التصحيح التي تعلن التعارض ولا تجمع القيمتين (§10.19).

```sql
-- ============================================================
-- مرآة: الحرّاس والقيود الحيّة (0002_guards.sql)
-- المرجع: §3 (قيود الكيانات)، §10 (حالات الحافة)، §11.2 (مُشغّل تحقق العلاقات)
-- ============================================================

-- ---------- updated_at تلقائي ----------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create or replace function public.set_server_updated_at() returns trigger
language plpgsql as $$
begin
  new.server_updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles','periods','goals','stage_items','actions',
                           'goal_week_snapshots','week_snapshots',
                           'action_goal_links','action_targets','logs','week_targets',
                           'day_marks','action_exceptions','goal_links','negative_habits',
                           'negative_occurrences','templates','timer_sessions']
  loop
    execute format('create trigger %I_updated_at before update on public.%I
                    for each row execute function public.set_updated_at()', t, t);
    execute format('create trigger %I_server_updated_at before insert or update on public.%I
                    for each row execute function public.set_server_updated_at()', t, t);
  end loop;
end $$;

-- ---------- ملكية العلاقات: يمنع ربط صف بمستخدم آخر ----------
create or replace function public.assert_same_owner() returns trigger
language plpgsql as $$
declare ok boolean := true;
begin
  if tg_table_name = 'stage_items' then
    select exists (select 1 from public.goals g
                    where g.id = new.goal_id and g.user_id = new.user_id) into ok;

  elsif tg_table_name = 'actions' then
    if new.goal_id is not null then
      select exists (select 1 from public.goals g
                      where g.id = new.goal_id and g.user_id = new.user_id) into ok;
    end if;

  elsif tg_table_name = 'action_goal_links' then
    select exists (select 1 from public.actions a where a.id = new.action_id and a.user_id = new.user_id)
       and exists (select 1 from public.goals g where g.id = new.goal_id and g.user_id = new.user_id) into ok;

  elsif tg_table_name = 'action_targets' then
    select exists (select 1 from public.actions a where a.id = new.action_id and a.user_id = new.user_id) into ok;

  elsif tg_table_name = 'logs' then
    select exists (select 1 from public.actions a
                    where a.id = new.action_id and a.user_id = new.user_id)
       and (new.stage_id is null or exists (
              select 1
                from public.stage_items s
                join public.actions a on a.id = new.action_id
               where s.id = new.stage_id
                 and s.user_id = new.user_id
                 and s.goal_id = coalesce(a.goal_id,
                       (select l.goal_id from public.action_goal_links l
                         where l.action_id = a.id and l.to_date is null
                         limit 1))))
       and not exists (select 1 from unnest(new.supersedes) as sid (id)
                        where not exists (select 1 from public.logs l
                                           where l.id = sid.id and l.user_id = new.user_id))
      into ok;

  elsif tg_table_name = 'week_targets' then
    select exists (select 1 from public.actions a where a.id = new.action_id and a.user_id = new.user_id) into ok;

  elsif tg_table_name = 'goal_week_snapshots' then
    select exists (select 1 from public.goals g where g.id = new.goal_id and g.user_id = new.user_id) into ok;

  elsif tg_table_name = 'goal_completions' then
    select exists (select 1 from public.goals g where g.id = new.goal_id and g.user_id = new.user_id) into ok;

  elsif tg_table_name = 'action_exceptions' then
    select exists (select 1 from public.actions a where a.id = new.action_id and a.user_id = new.user_id) into ok;

  elsif tg_table_name = 'goal_links' then
    select exists (select 1 from public.goals g where g.id = new.goal_id and g.user_id = new.user_id) into ok;

  elsif tg_table_name = 'negative_occurrences' then
    select exists (select 1 from public.negative_habits n where n.id = new.negative_id and n.user_id = new.user_id) into ok;

  elsif tg_table_name = 'timer_sessions' then
    select exists (select 1 from public.actions a where a.id = new.action_id and a.user_id = new.user_id) into ok;

  elsif tg_table_name = 'goal_changes' then
    select exists (select 1 from public.goals g where g.id = new.goal_id and g.user_id = new.user_id) into ok;

  elsif tg_table_name = 'action_adjustments' then
    select exists (select 1 from public.actions a where a.id = new.action_id and a.user_id = new.user_id) into ok;
  end if;

  if not ok then
    raise exception 'cross_user_reference' using errcode = '42501';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['stage_items','actions','action_goal_links','action_targets','logs',
                           'week_targets','week_snapshots','goal_week_snapshots','goal_completions','action_exceptions','goal_links',
                           'negative_occurrences','timer_sessions','goal_changes','action_adjustments']
  loop
    execute format('create trigger %I_owner before insert or update on public.%I
                    for each row execute function public.assert_same_owner()', t, t);
  end loop;
end $$;

-- ---------- شجرة الأهداف: أب واحد، وعمق مستويين، بلا دورات (§3.2، §10.10) ----------
create or replace function public.check_goal_hierarchy() returns trigger
language plpgsql as $$
declare par public.goals%rowtype;
begin
  if new.parent_goal_id is null then return new; end if;
  if new.parent_goal_id = new.id then raise exception 'goal_is_own_parent'; end if;
  select * into par from public.goals where id = new.parent_goal_id;
  if not found then raise exception 'goal_parent_missing'; end if;
  if par.user_id <> new.user_id then raise exception 'cross_user_reference' using errcode = '42501'; end if;
  if par.parent_goal_id is not null then raise exception 'goal_depth_exceeded'; end if;
  return new;
end $$;
create trigger goals_hierarchy before insert or update of parent_goal_id on public.goals
  for each row execute function public.check_goal_hierarchy();

-- ---------- قفل نوع المقياس والوحدة بعد أول سجل أو بعد وجود أبناء (§4.5، §10.6، §10.10) ----------
create or replace function public.lock_measure_type() returns trigger
language plpgsql as $$
begin
  if tg_table_name = 'goals' then
    if new.measure_type <> old.measure_type or new.unit <> old.unit then
      if exists (select 1 from public.logs l join public.actions a on a.id = l.action_id
                  where a.goal_id = new.id) then
        raise exception 'measure_locked_after_log';
      end if;
      if exists (select 1 from public.goals c where c.parent_goal_id = new.id and c.deleted_at is null) then
        raise exception 'measure_locked_by_children';
      end if;
    end if;
  elsif tg_table_name = 'actions' then
    if (new.measure_type <> old.measure_type or new.unit <> old.unit)
       and exists (select 1 from public.logs l where l.action_id = new.id) then
      raise exception 'measure_locked_after_log';
    end if;
  end if;
  return new;
end $$;
create trigger goals_measure_lock before update on public.goals
  for each row execute function public.lock_measure_type();
create trigger actions_measure_lock before update on public.actions
  for each row execute function public.lock_measure_type();

-- ---------- شروط الربط: مطابقة المقياس والوحدة، وهدف غير مؤرشف، وتاريخ لا يسبق أول سجل (§7.12، §10.21) ----------
create or replace function public.check_link() returns trigger
language plpgsql as $$
declare a public.actions%rowtype; g public.goals%rowtype; first_log date;
begin
  select * into a from public.actions where id = new.action_id;
  select * into g from public.goals where id = new.goal_id;
  if a.measure_type <> g.measure_type or a.unit <> g.unit then
    raise exception 'link_measure_mismatch';
  end if;
  if g.status in ('archived','abandoned') then
    raise exception 'link_goal_not_linkable';
  end if;
  select min(log_date) into first_log from public.logs
   where action_id = new.action_id and not voided;
  if first_log is not null and new.from_date < first_log then
    raise exception 'link_before_first_log';
  end if;
  return new;
end $$;
create trigger action_goal_links_check before insert or update on public.action_goal_links
  for each row execute function public.check_link();

-- ---------- رفض السجل المستقبلي بالتوقيت المحلي (§3.4، §10.12) ----------
create or replace function public.reject_future_log() returns trigger
language plpgsql as $$
declare tz text; d date;
begin
  select timezone into tz from public.profiles where id = new.user_id;
  d := (now() at time zone coalesce(tz, 'UTC'))::date;
  if new.log_date > d then
    raise exception 'future_log_not_allowed';
  end if;
  return new;
end $$;
create trigger logs_not_future before insert or update of log_date on public.logs
  for each row execute function public.reject_future_log();
create trigger negative_occurrences_not_future before insert or update of log_date on public.negative_occurrences
  for each row execute function public.reject_future_log();

-- ---------- هدف المراحل: الهدف الكلي مشتق من عدد المراحل (§4.3، §10.9) ----------
create or replace function public.sync_stage_total() returns trigger
language plpgsql as $$
declare gid uuid;
begin
  gid := coalesce(new.goal_id, old.goal_id);
  update public.goals g
     set total_target = (select count(*) from public.stage_items s
                          where s.goal_id = gid and s.deleted_at is null
                            and s.status in ('active','done'))
   where g.id = gid and g.measure_type = 'stages';
  return null;
end $$;
create trigger stage_items_total after insert or update or delete on public.stage_items
  for each row execute function public.sync_stage_total();

-- ---------- تجميد لقطة الأسبوع بعد انتهائه (§7.6) ----------
create or replace function public.freeze_week() returns trigger
language plpgsql as $$
declare tz text; d date;
begin
  select timezone into tz from public.profiles where id = old.user_id;
  d := (now() at time zone coalesce(tz, 'UTC'))::date;
  if old.week_start + 6 < d then
    raise exception 'week_already_frozen';
  end if;
  return new;
end $$;
create trigger week_targets_freeze before update on public.week_targets
  for each row execute function public.freeze_week();

-- الخصم المثبّت لا يتغيّر بعد إغلاق أسبوعه، ولا تُضاف له عادة سلبية بعد الإغلاق.
-- بدونه يعود تعديل وزن عادة يغيّر تاريخ أسبوع مغلق (§7.6، §12.6).
create trigger week_snapshots_freeze before update on public.week_snapshots
  for each row execute function public.freeze_week();

-- ---------- منع الحذف النهائي لما له سجل (§3.2، §3.3، §10.8، §12.9) ----------
create or replace function public.prevent_hard_delete() returns trigger
language plpgsql as $$
begin
  if tg_table_name = 'actions' then
    if exists (select 1 from public.logs l where l.action_id = old.id) then
      raise exception 'delete_forbidden_has_logs';
    end if;
  elsif tg_table_name = 'goals' then
    if exists (select 1 from public.logs l join public.actions a on a.id = l.action_id where a.goal_id = old.id)
       or exists (select 1 from public.stage_items s where s.goal_id = old.id and s.status = 'done') then
      raise exception 'delete_forbidden_has_history';
    end if;
  elsif tg_table_name = 'negative_habits' then
    if exists (select 1 from public.negative_occurrences o where o.negative_id = old.id) then
      raise exception 'delete_forbidden_has_logs';
    end if;
  end if;
  return old;
end $$;
create trigger actions_no_hard_delete before delete on public.actions
  for each row execute function public.prevent_hard_delete();
create trigger goals_no_hard_delete before delete on public.goals
  for each row execute function public.prevent_hard_delete();
create trigger negatives_no_hard_delete before delete on public.negative_habits
  for each row execute function public.prevent_hard_delete();

-- ---------- التصحيح: صف مستقل، وإعلان التعارض لا جمعه (§3.4، §10.19) ----------
create or replace function public.log_correction(
  p_action_id   uuid,
  p_log_date    date,
  p_quantity    numeric,
  p_scope       text,
  p_supersedes  uuid[],
  p_device_id   text,
  p_note        text default null,
  p_id          uuid default null,
  p_logged_at   timestamptz default null
) returns public.logs
language plpgsql as $$
declare
  v_user  uuid := auth.uid();
  v_row   public.logs;
  v_other public.logs;
  v_id    uuid := coalesce(p_id, gen_random_uuid());
begin
  if v_user is null then raise exception 'not_authenticated'; end if;
  if p_scope is null or p_scope not in ('row','day') then raise exception 'bad_scope'; end if;
  if p_quantity is null or p_quantity < 0 then raise exception 'bad_quantity'; end if;

  select * into v_other
    from public.logs
   where user_id = v_user and action_id = p_action_id and log_date = p_log_date
     and kind = 'correction' and not voided and id <> v_id
   order by server_updated_at desc
   limit 1;

  insert into public.logs (id, user_id, action_id, log_date, logged_at, quantity,
                           kind, source, scope, supersedes, note)
  values (v_id, v_user, p_action_id, p_log_date, coalesce(p_logged_at, now()), p_quantity,
          'correction', 'manual', p_scope, coalesce(p_supersedes, '{}'::uuid[]), p_note)
  returning * into v_row;

  if v_other.id is not null then
    insert into public.sync_conflicts (user_id, table_name, row_id, device_id, resolution, payload)
    values (v_user, 'logs', v_row.id, p_device_id, 'latest_server_wins',
            jsonb_build_object('log_date', p_log_date,
                               'existing_id', v_other.id,
                               'existing_quantity', v_other.quantity,
                               'existing_server_at', v_other.server_updated_at,
                               'new_quantity', v_row.quantity));
  end if;

  return v_row;
end $$;
```

**قاعدة إلزامية في التطبيق:** التصحيح لا يُكتب بـ`insert` مباشر من الواجهة، بل بنداء `rpc('log_correction', ...)`، لأن هذه الدالة وحدها هي التي تسجّل التعارض في `sync_conflicts` وتقرأ الترتيب من `server_updated_at`. أما الإدخال العادي (`kind = 'entry'`) فـ`insert` مباشر، لأنه لا يتعارض بطبيعته.

### 3.5 سكربت سياسات RLS (`supabase/migrations/0003_rls.sql`)

```sql
-- ============================================================
-- مرآة: سياسات RLS (0003_rls.sql)
-- المرجع: §11.2 (سياسات RLS تُفعَّل على كل جدول)، §11.3 (لا يرى مستخدم بيانات غيره)
-- القاعدة: صاحب الصف وحده يقرأ ويكتب. profiles مفتاحها id = auth.uid().
-- ============================================================

alter table public.profiles              enable row level security;
alter table public.periods               enable row level security;
alter table public.goals                 enable row level security;
alter table public.stage_items           enable row level security;
alter table public.actions               enable row level security;
alter table public.action_goal_links     enable row level security;
alter table public.action_targets        enable row level security;
alter table public.logs                  enable row level security;
alter table public.week_targets          enable row level security;
alter table public.week_snapshots        enable row level security;
alter table public.goal_week_snapshots  enable row level security;
alter table public.goal_completions      enable row level security;
alter table public.day_marks             enable row level security;
alter table public.action_exceptions     enable row level security;
alter table public.goal_links            enable row level security;
alter table public.negative_habits       enable row level security;
alter table public.negative_occurrences  enable row level security;
alter table public.templates             enable row level security;
alter table public.timer_sessions        enable row level security;
alter table public.goal_changes          enable row level security;
alter table public.action_adjustments    enable row level security;
alter table public.export_snapshots      enable row level security;
alter table public.sync_conflicts        enable row level security;

create policy profiles_self on public.profiles
  for all to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['periods','goals','stage_items','actions','action_goal_links',
                           'action_targets','logs','week_targets','week_snapshots',
                           'goal_week_snapshots','goal_completions','day_marks',
                           'action_exceptions','goal_links','negative_habits','negative_occurrences',
                           'templates','timer_sessions','goal_changes','action_adjustments',
                           'export_snapshots','sync_conflicts']
  loop
    execute format('create policy %I_owner on public.%I
                    for all to authenticated
                    using (user_id = auth.uid())
                    with check (user_id = auth.uid())', t, t);
  end loop;
end $$;

-- لا وصول للمجهول، ولا إنشاء صفوف شخصية بلا جلسة.
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- ملاحظة تنفيذية: سياسة «صاحب الصف» تحمي الصفوف، ومُشغّل assert_same_owner يحمي العلاقات
-- بين الصفوف (سجل على فعل لا يملكه المستخدم مثلًا). الاثنان مطلوبان معًا (§11.2).
```

### 3.6 ما أثبتته الوثيقة 1.14 على المخطط، ولماذا

§11.2 في 1.14 لم يعد يسرد الجداول وحدها، بل أثبت أعمدة يوجبها نص الوثيقة أو يحملها النموذج. كلها في السكربتات أعلاه، وهذا موضعها وسببها:

| الإضافة | الجدول | ما تنفّذه | الموضع |
| --- | --- | --- | --- |
| `server_updated_at` | كل جدول مزامن | ترتيب الصفوف عند التعارض بوقت الخادم، لا بساعة الجهاز | §11.2، §10.19 |
| `sort_order` | `periods`، `goals`، `actions`، `negative_habits` | الترتيب اليدوي الذي تقرأه الواجهة. وفي `stage_items` و`goal_links` يقوم به العمود `position` | §11.2، §5.2 |
| `main_goal_id`، `is_archived`، `note` | `periods` | حقول يحملها النموذج للفترة: هدف رئيسي للعرض، وعلامة أرشفة، وعنوان حر | §11.5 |
| `unit_key` | `goals`، `actions` | قيمة مشتقة من نص الوحدة عند التطابق مع كلمة معروفة، تُستخدم لجمع الوحدة في الإنجليزية بلا مسّ نص المستخدم، وقد تكون null | §11.5 |
| `is_archived`، `stalled_ack_on` | `actions` | أرشفة الفعل منفصلة عن تعطيله، وتاريخ إغلاق سؤال التعثّر | §11.5، §8.3 |
| `seq`، `edited_at`، `deleted_at` | `logs` | ترتيب الدفتر، وتمييز تعديل الجلسة من تصحيح الإجمالي، والحذف الناعم الذي يشترطه فهرس المرحلة | §3.4، §8.2 |
| `weight_snapshot`، `required_points`، `snapshot_at` | `week_targets` | تجميد الوزن والنقاط المطلوبة مع الحصة، لأن عرض الأسبوع الماضي يجب أن يُظهر هدفه ونسبته كما كانا | §7.6 |
| `goal_week_snapshots` | جدول جديد | حفظ هدف الأسبوع كما كان لكل هدف، فلا تتغيّر نسبة أسبوع قديم بعد تعديل الهدف الكلي | §7.6 |
| `last_export_at`، `export_reminder` | `profiles` | آخر تصدير وتذكيره، لأن التذكير داخل الشاشة يحتاج تاريخًا لا حالة عابرة | §8.1 |
| `note`، `restore_tested_at`، `restore_ok` | `export_snapshots` | ملاحظة النسخة، ونتيجة اختبار الاستعادة الشهري | §8.1 |
| `payload` | `sync_conflicts` | عرض القيمتين المتعارضتين للمستخدم في سطر واحد | §10.19 |
| لا قيد على الملاحظة | `day_marks` | 1.14 جعلت الملاحظة **اختيارية مع كل سبب**، فسقط قيد «سبب آخر بملاحظة إلزامية» الذي كان في 1.13، والعمود يقبل `null` دائمًا | §3.5، §11.2 |

**ملاحظتان تنفيذيتان، لا تغيّرانهما الوثيقة بل تفسّران تنفيذها:**

1. **فهرس المرحلة الواحدة.** الوثيقة تكتب شرطه `where stage_id is not null and deleted_at is null`. وهذا وحده يمنع إعادة تعليم مرحلة بعد الرجوع عن إكمالها، لأن الرجوع يُلغي الصف ولا يحذفه (§3.4). فأُضيف إلى الشرط `and voided = false`، فبقي المعنى (المرحلة لا تُعلَّم مرتين في وقت واحد) وبقي الرجوع ممكنًا.
2. **`position` هو الترتيب اليدوي.** §11.2 يذكر `sort_order` في ستة جداول، منها `stage_items` و`goal_links`، وهما يحملان `position` في جدوليهما. عمود واحد يكفي، و`position` هو المقصود.

### 3.7 قاعدة قراءة الدفتر: كيف تصير الصفوف رقمًا

هذه القاعدة هي التي تُشتق منها نسبة الهدف والنقاط والانتظام والسلاسل، وتُنفَّذ في دالة واحدة نقية اسمها `dayTotal(actionId, date)`، تُستدعى من كل شاشة ولا يُعاد كتابتها في مكان آخر.

1. صفوف اليوم هي صفوف `logs` للفعل والتاريخ نفسه.
2. الصفوف الملغاة (`voided = true`) لا تدخل في أي حساب، لكنها تبقى في الجدول وفي التصدير.
3. إن وُجد تصحيح بنطاق `day` لذلك اليوم، فأحدثه بوقت الخادم (`server_updated_at`) هو مجموع اليوم، ولا يُجمع مع شيء.
4. وإلا، فمجموع اليوم = مجموع صفوف `entry` غير الملغاة، مع استبدال كل صف أشار إليه تصحيح بنطاق `row` بقيمة ذلك التصحيح. لا يُجمع التصحيح مع الصف الذي يصحّحه أبدًا.
5. الكمية صفر إدخال صحيح ومعناها «لم أفعل شيئًا اليوم»، وتختلف عن غياب الصف الذي يعني «لم أسجّل».
6. لسجل المراحل: الصف يمثل مرحلة أُكملت، وكميته ١ دائمًا، والمرحلة لا تُعلَّم مرتين (فهرس فريد)، والرجوع عن الإكمال يُلغي الصف ولا يحذفه.

**قاعدة كتابة اللقطة** (لا القراءة): عند أول كتابة في أسبوع، تُكتب لقطة لكل فعل متاح فيه بالحصة والوزن الساريين. وعند إغلاق الأسبوع تُحدَّث اللقطة وتُجمَّد. وأسبقية القراءة عند حساب أي أسبوع: لقطة الأسبوع المغلق، فإن غابت فالقيمة المؤرخة السارية في ذلك الأسبوع، فإن غابت فالقيمة الحالية (§7.6).

**قاعدة نسبة الهدف:** البسط هو مجموع `dayTotal` لأفعال الهدف، داخل فترات الربط فقط. سجل قبل الربط أو بعد فكّه لا يُحتسب للهدف ويبقى في سجل الفعل (§7.12). وللأب بلا أفعال مباشرة: البسط مجموع سجل أبنائه المتحدين معه في المقياس والوحدة، والمقام هدف الأب لا مجموع أهداف الأبناء (§7.9).

---

## 4. خريطة الانتقال من النموذج إلى سوبابيس

هذا القسم يطبّق §11.5 (أ) من الوثيقة 1.14، وهو الجدول الرسمي الذي بُني على قراءة حالة `v10` المحفوظة نفسها. ويزيد عليه ما ظهر في `v11` فعلًا، وما لا يقوله الجدول صراحة ويحتاج قرارًا تنفيذيًا.

### 4.1 المصدر: JSON لا CSV، وهذا ليس اختيارًا

التطبيق يصدّر ملفين. **JSON** هو الكائن الكامل ويحمل كل شيء: المعرّفات، والملاحظات، والروابط، والمراحل، والاستثناءات، والقوالب، والمؤقتات، واللقطات، والسلبيات. **CSV** جدول مسطّح للقراءة البشرية: يفقد المعرّفات الحقيقية ويستبدل اسم الفعل باسمه النصي، ولا يحمل ملاحظات ولا روابط ولا مراحل ولا قوالب ولا مؤقتات، وأعمدته العشرون **لم تتغيّر بين `v10` و`v11`**، فليست فيه خانة واحدة للملاحظات التي أضافها `v11`.

لذلك: **الاستيراد من JSON حصرًا.** وCSV يُستخدم لشيء واحد: ورقة تدقيق بشرية تُقارَن بها الأرقام بعد النقل (4.6، المستوى الثالث)، مع علم أنه لا يثبت شيئًا عن الملاحظات.

### 4.2 شكل ملف `v11` كما هو فعلًا

`v11` هو `v10` نفسه في البنية، ويزيد عليه `notes`. مفتاح التخزين `mirror-v11`، وإصدار المخطط ١١، والمفاتيح التي يقرأها النموذج: `mirror-v10` حتى `mirror-v4` و`habits-tracker-v1`.

| الحقل | النوع | المعنى |
| --- | --- | --- |
| `v` | number | إصدار شكل البيانات (١١) |
| `lang` | `"ar"` \| `"en"` | اللغة |
| `createdAt` | date | أول يوم في التطبيق |
| `weekStart` | 0..6 | بداية الأسبوع، الافتراضي 6 (السبت) |
| `tz` | string | منطقة IANA |
| `periods[]` | array | `{id, name, nameKey, title, start, end, mainGoalId, archived}` |
| `goals[]` | array | `{id, name, metric, unit, unitKey, total, deadline, periodId, stages[], parentId, createdAt, state, pausedFrom, pausedUntil, note, links[], fav, hist[], updatedAt}` |
| `goals[].stages[]` | array | `{id, name, at}` و`at` تاريخ الإكمال أو null |
| `actions[]` | array | `{id, name, goalId, weekly, weight, unit, unitKey, step, goalSince, repeat, order, since, off, carried?, archived?, targetHist?, stalledAck?}` |
| `actions[].repeat` | object | `{type: daily\|weekly\|days\|interval, n?, days?, every?}` |
| `actions[].targetHist[]` | array | `[{from, weekly}]` تاريخ تغيير الحصة |
| `rows[]` | array | `{id, n, date, actionId, qty, kind, scope, source, at, supersedes[], voided, editedAt, voidedAt}` |
| `weekSnaps{}` | map | `weekStart → {at, why, actions:{id:{quota, weight}}, goals:{id:{total}}}` |
| `timers{}` | map | `actionId → {date, startedAt (ms), accumMs}` |
| `reasons{}` | map | `date → reason`، و`reason` من خمس: `travel`, `illness`, `busy`, `other`, `none` |
| `notes{}` | map | `date → نص` بحد ٢٠٠ حرف. **جديد في v11** |
| `rest{}` | map | `date → 1` |
| `restDow` | 0..6 \| null | يوم الراحة الأسبوعي |
| `exc{}` | map | `actionId → [{from, to, reason}]`، والسبب من أربع بلا `none` |
| `templates[]` | array | `{id, name, metric, unit, unitKey, total, actions[]}` |
| `negatives[]` | array | `{id, name, weight, archived, since}` |
| `neg{}` | map | `date → {negativeId → {v: 0\|1, r, note}}`، و`r` من `travel`, `busy`, `illness`, `tired`, `none` |
| `meta{}` | object | `{lastExportAt, exportReminder, showRate, backups[], migration, lastTab, lastDay, seq, corrupt}` |

**أربع ملاحظات تقنية تحكمان كل ما بعده:** المدة في هذا الملف تُخزَّن **بوحدة الهدف كما كتبها المستخدم**، وخطوة الإدخال ٠٫٢٥ من الوحدة، والوثيقة توجب الثواني في القاعدة (§4.2)، فالمعامل يعتمد على الوحدة لا على افتراض أن كل شيء ساعات. و**الوحدة نص حرّ لا قائمة**: يكتبها المستخدم (حتى ٢٤ حرفًا)، و`unitKey` يُشتق من نصها عند التطابق مع كلمة معروفة وإلا كان null، والوحدة الفارغة تُحفظ «مرة». فحيث تقرأ في هذا الملف `u_hour` أو `u_minute` فهي نتيجة اشتقاق لا قيمة مخزّنة يُعتمد عليها. والهدف الكلي لهدف المراحل مشتق من عدد المراحل، وهو في القاعدة يُشتق بمُشغّل (3.4). و`notes` في `v11` خريطة تاريخ ← نص، مستقلة عن السبب: تُعرض حين يوجد سبب، لكنها لا تُشترط له. ورابعًا: `v11` لم يضف `other` إلى أسباب الوقائع السلبية، فبقيت خمسًا (`travel`, `busy`, `illness`, `tired`, `none`)، و`tired` تُحوّل إلى `fatigue` في المخطط الجديد.

### 4.3 جدول المفاتيح، حقلًا بحقل

كل صف يُنفَّذ داخل معاملة واحدة، وإن فشل صف واحد لا يُكتب شيء (§11.5). والقاعدة الحاكمة: **لا يُعاد حساب أي رقم محفوظ**؛ تُنقل الصفوف واللقطات كما هي، وتُشتق النسب والنقاط منها في القراءة.

**قاعدة الوحدات، تُقرأ قبل الجدول.** في `v11g` الكمية مخزّنة بوحدة المستخدم، والوحدة نص حرّ حتى ٢٤ حرفًا؛ الكلمة المعروفة تعطي مفتاحًا معياريًا عبر `UNIT_KEYS`، وأي كلمة أخرى تُحفظ نصًّا بلا مفتاح وتُعامل عدًّا لا مدة (§4.2 في 1.14). والقاعدة تشترط الثواني في كل ما مقياسه `duration`، فالمعامل يعتمد على الوحدة المعروفة لا على افتراض أن كل شيء ساعات:

| الوحدة في الملف | المعامل إلى الثواني |
| --- | --- |
| «ساعة» أو «ساعات» (`u_hour`) | × ٣٦٠٠ |
| «دقيقة» أو «دقائق» (`u_minute`) | × ٦٠ |
| وحدة غير معروفة مع مقياس `duration` | لا وجود لها في النموذج (من كتبها صار مقياسه عددًا). وإن ظهرت في ملف استيراد تُرفض وتُذكر في التقرير قبل التنفيذ، ولا يُخمَّن معاملها |

ويُطبَّق المعامل على كل كمية من مقياس duration، لا على كميات السجل وحدها:

| ما يُحوَّل | من | إلى |
| --- | --- | --- |
| `goals[].total` لمقياس duration | الوحدة المكتوبة | ثوانٍ بالمعامل |
| `actions[].weekly` و`targetHist[].weekly` لفعل duration | الوحدة المكتوبة | ثوانٍ بالمعامل |
| `rows[].qty` لفعل duration | الوحدة المكتوبة | ثوانٍ بالمعامل |
| `weekSnaps.actions[].quota` لفعل duration | الوحدة المكتوبة | ثوانٍ بالمعامل، و`weight` لا يُضرب |
| `templates[].total` و`templates[].actions[].weekly` لمقياس duration | الوحدة المكتوبة | ثوانٍ بالمعامل |
| `actions[].step` و`templates[].actions[].step` لفعل duration | خطوة بالوحدة | ثوانٍ: ٠٫٢٥ ساعة ← ٩٠٠، و٠٫٢٥ دقيقة ← ١٥ |

ولا تُحوَّل: أوزان النقاط (نقاط لكل وحدة)، وأوزان العادات السلبية (خصم ثابت)، وأعداد المراحل، ووحدات العدد النصية. والقالب يحمل وحدته، فيُطبَّق عليه معامل وحدته لا معامل الهدف.

**المؤقّت يكتب بوحدة الفعل.** في `11g` يقيس المؤقّت بالمللي ثانية ثم يكتب الكمية بوحدة الفعل نفسها: ÷ ٣٦٠٠٠٠٠ للوحدة «ساعة»، و÷ ٦٠٠٠٠ للوحدة «دقيقة»، ولا يظهر المؤقّت إلا لهاتين الوحدتين. فصفوف المؤقّت تتبع المعامل نفسه الذي تتبعه الإدخالات اليدوية، ولا استثناء لها. وتبقى حالة واحدة: **مؤقّت قديم عالق** على فعل وحدته غير الساعة والدقيقة (من نسخة سابقة) يُصفّى بالساعات عند أول إيقاف، فيُعرض صفه قبل التنفيذ ويُعامل بمعامل الساعة، ويُذكر في التقرير.

**أ. المعرّفات واللغة والإعدادات**

| من (JSON) | إلى (جدول.عمود) | القاعدة |
| --- | --- | --- |
| `v` | لا شيء | يُسجَّل ١١ في تقرير الاستيراد، ولا يدخل جدولًا |
| `lang` | `profiles.locale` | `ar` أو `en` كما هو |
| `tz` | `profiles.timezone` | اسم منطقة IANA كما هو |
| `weekStart` | `profiles.week_start` | 0 إلى 6، الافتراضي 6 |
| `restDow` | `profiles.rest_weekday` | null يبقى null |
| `meta.lastExportAt` | `profiles.last_export_at` | |
| `meta.exportReminder` | `profiles.export_reminder` | |
| `meta.showRate` | `profiles.show_rate` | |
| `meta.migration` | `export_snapshots.note` | وصف نصي للترحيل السابق |
| `meta.backups[]` | `export_snapshots` | صف لكل نسخة داخلية بتاريخها، بلا عدد صفوف إن لم يُحفظ |
| `meta.lastTab`، `lastDay` | لا شيء | حالة عرض، لا بيانات |
| `meta.seq` | `logs.seq` | يبدأ التسلسل من آخر قيمة |
| `meta.corrupt` | لا شيء | يُهمل |
| `periods[].id`، `goals[].id`، `actions[].id` | المفتاح نفسه | يُحفظ المعرّف إن كان uuid، وإلا يُولَّد وتُحفظ خريطة قديم ← جديد في التقرير |

**ب. الفترات والأهداف والمراحل**

| من | إلى | القاعدة |
| --- | --- | --- |
| `periods[].name` | `periods.name` | النص المنطوق كما هو |
| `periods[].nameKey` | لا شيء | مفتاح ترجمة `q1..q4`، يُهمل لأن الاسم يُحفظ نصًّا |
| `periods[].title` | `periods.note` | عنوان اختياري للفترة |
| `periods[].start` و`end` | `starts_on` و`ends_on` | كما هما، والفترات المتقاطعة تُرفض ويُذكر سببها في التقرير |
| `periods[].mainGoalId` | `periods.main_goal_id` | عرض فقط، لا يدخل حسابًا |
| `periods[].archived` | `periods.is_archived` | لا يُخلط بالحذف |
| `goals[].metric` | `goals.measure_type` | `count`/`duration`/`stages` كما هي |
| `goals[].unit` | `goals.unit` | النص كما هو، وهو المصدر الوحيد للوحدة. والفارغ يصير «مرة» |
| `goals[].unitKey` | `goals.unit_key` | قيمة **مشتقة** من نص الوحدة عند التطابق، أو null. تُحفظ ككاش للعرض والجمع في الإنجليزية، ولا تُقرأ بديلًا عن `unit`، ويُعاد اشتقاقها عند أي تعديل للوحدة |
| `goals[].total` | `goals.total_target` | كما هو، وللمراحل يُشتق من عدد المراحل، **وللمدة يُضرب في معامل وحدته** (ساعة ٣٦٠٠، دقيقة ٦٠) |
| `goals[].deadline` | `goals.deadline` | النص الفارغ `""` يصير null |
| `goals[].periodId` | `goals.period_id` | null مسموح |
| `goals[].stages[]` | `stage_items` | صف لكل مرحلة: `name`، و`position` بترتيب المصفوفة، و`completed_on = at` وحالة `done` إن وُجد `at` وإلا `active` |
| `goals[].parentId` | `goals.parent_goal_id` | يُدخل الآباء أولًا، بلا دورات، والابن بمقياس مختلف يُقبل ويُستثنى من النسبة (§7.9) |
| `goals[].createdAt` | `goals.created_at` | كما هو، ويُكتب سطر في `goal_changes` بتاريخ الإنشاء لأن المعدل يبدأ منه |
| `goals[].state` | `goals.status` | `active`/`paused`/`archived`/`abandoned` كما هي؛ و«مكتمل» مشتق لا يُنقل (§3.2) |
| `goals[].pausedFrom` و`pausedUntil` | `paused_from` و`paused_until` | كما هما |
| `goals[].deadlineShifted` | `goals.deadline_shifted` | غير موجود في النموذج، فالقيمة false إلا إن أثبت `hist` تأجيلًا |
| `goals[].note` | `goals.note` | كما هي، والحد في القاعدة ٥٠٠ |
| `goals[].links[]` | `goal_links` | صف لكل رابط، و`position` بترتيبه، والروابط غير الصالحة تُهمل وتُذكر في التقرير |
| `goals[].fav` | `goals.is_favorite` | كما هي |
| `goals[].hist[]` | `goal_changes` | `at → changed_at`، و`type → field`، و`from/to` كما هما، و`extra` يُضاف إلى `new_value` |
| `goals[].updatedAt` | `goals.updated_at` | كما هو |

**ج. الأفعال والحصص والربط**

| من | إلى | القاعدة |
| --- | --- | --- |
| `actions[].name` | `actions.name` | كما هو |
| `actions[].goalId` | `actions.goal_id` + فترة ربط | `goal_id` للعرض السريع، و`goalSince` يصير `action_goal_links.from_date` لفترة واحدة مفتوحة |
| `actions[].goalSince` | `action_goal_links.from_date` | كما هو، وإن كان أسبق من أول سجل للفعل يُرفع إلى أول سجل (لا يغيّر رقمًا لأن ما قبله لا سجل فيه)، وإن غاب فتاريخ أول سجل ثم `since` |
| `actions[].goalId` (فارغ) | لا فترة ربط | الفعل مستقل ويعمل كاملًا (§10.20) |
| `actions[].weekly` | `action_targets.weekly_target` | صف أول بتاريخ `since` أو أول صف في `targetHist`، **ولفعل المدة يُضرب في معامل وحدته** |
| `actions[].weight` | `action_targets.points_weight` | كما هو، والحد 0..100 |
| `actions[].targetHist[]` | `action_targets` | صف لكل `{from, weekly}` بالوزن الحالي؛ وإن لم تحوِ المصفوفة القيمة الحالية تُضاف صفًّا بتاريخ آخر تغيير |
| `actions[].unit` و`unitKey` | `actions.unit` و`actions.unit_key` | المصدر يحمل الوحدة على الفعل أيضًا، فتُنقل ولا تُستنتج من الهدف. و`unitKey` مشتق كحاله في الهدف، وقد يكون null |
| `actions[].step` | `actions.input_step` | كما هو، والافتراضي 1. ولفعل المدة يُحوَّل إلى ثوانٍ: ٠٫٢٥ ساعة ← ٩٠٠، و٠٫٢٥ دقيقة ← ١٥ |
| `actions[].repeat.type = daily` | `recurrence = 'daily'` | بلا حقول أخرى |
| `... days` مع `days[]` | `recurrence = 'specific_days'` و`days_of_week` | كما هي |
| `... weekly` مع `n` | `recurrence = 'weekly_count'` و`times_per_week` | كما هو |
| `... interval` مع `every` | `recurrence = 'interval_days'` و`interval_days` و`interval_anchor = since` | النموذج لا يحفظ مرساة للدورة، فتُؤخذ `since`، وهذا يطابق حساب النموذج نفسه |
| `actions[].order` | `actions.sort_order` | كما هو |
| `actions[].since` | `actions.starts_on` | كما هو، وإن غاب فأول سجل ثم `createdAt` |
| `actions[].off` | `actions.is_paused` | بلا تاريخ انتهاء، لأن النموذج لم يسجّل وقت التعطيل |
| `actions[].archived` | `actions.is_archived` | عمود مستقل، لا يُخلط بالتعطيل |
| `actions[].carried` | لا شيء | علم ترحيل داخلي من النسخة القديمة، يُهمل ويُذكر في التقرير بوصفه فعلًا ناقلًا |
| `actions[].stalledAck` | `actions.stalled_ack_on` | تاريخ إغلاق سؤال التعثّر |

**د. الدفتر**

| من | إلى | القاعدة |
| --- | --- | --- |
| `rows[].id` | `logs.id` | كما هو، فهو uuid على الجهاز |
| `rows[].n` | `logs.seq` | ترتيب الدفتر |
| `rows[].date` | `logs.log_date` | تاريخ محلي كما هو |
| `rows[].at` (`HH:MM`) | `logs.logged_at` | يُدمج مع `date` في المنطقة الزمنية للمستخدم؛ وإن غاب الوقت يُؤخذ 12:00 محليًا و`seq` يحفظ الترتيب |
| `rows[].actionId` | `logs.action_id` | كما هو |
| `rows[].qty` | `logs.quantity` | كما هو، **وللمدة يُضرب في معامل وحدته**، إلا صفوف المؤقّت في فعل الدقيقة فتُعرض قبل التنفيذ |
| `rows[].kind` و`scope` | `logs.kind` و`scope` | `entry`/`correction`، و`row`/`day`، وnull للإدخال |
| `rows[].source` | `logs.source` | `manual`/`timer`/`migrated` |
| `rows[].supersedes[]` | `logs.supersedes` | كما هي |
| `rows[].voided` و`voidedAt` | `logs.voided` و`voided_at` | الصف يبقى، لا يُحذف |
| `rows[].editedAt` | `logs.edited_at` | كما هو |
| صفوف المراحل | `logs` مع `stage_id` | إن وُجدت؛ وكميتها ١ دائمًا |

**هـ. اللقطات**

| من | إلى | القاعدة |
| --- | --- | --- |
| `weekSnaps` (المفتاح بداية الأسبوع) | `week_targets` | لكل فعل في اللقطة صف: `original_target = quota` (ولفعل المدة × معامل وحدته، و`weight` لا يُضرب)، و`adjusted_target = quota`، و`weight_snapshot = weight`، و`required_points = quota × weight`، و`snapshot_at = at`، و`expected_days`/`available_days` فارغان لأن النموذج لم يحفظهما |
| `weekSnaps[].goals{total}` | `goal_week_snapshots` | صف لكل هدف في اللقطة: `goal_id`، و`week_start`، و`total_target` |
| `weekSnaps[].deduction` | `week_snapshots.deduction` | الخصم المثبّت في اللقطة كما هو. وإن غاب **يُحسب** من وقائع ذلك الأسبوع وأوزانها المحفوظة في `negative_occurrences.weight_applied`، ويُكتب في اللقطة ويُذكر في التقرير أنه حُسب لا نُقل |
| `weekSnaps[].negatives{id:{weight}}` | `week_snapshots.negatives` (jsonb) | خريطة أوزان السلبيات وقت اللقطة كما هي. وإن غابت **تُكمل** بأوزان العادات السلبية الحيّة لحظة الاستيراد، ويُذكر ذلك في التقرير |
| `weekSnaps[].why` | `week_snapshots.reason` | `log` أو `close` أو `test` كما هو |

**و. الأيام والاستثناءات والسلبيات والقوالب والمؤقتات**

| من | إلى | القاعدة |
| --- | --- | --- |
| `reasons{date}` | `day_marks` | `kind = 'justified'`، و`reason` كما هو، و`none` قيمة صريحة محفوظة لا غياب قيمة. و`other` بلا ملاحظة يُرفض صفه ويُذكر بتاريخه في التقرير (§11.5، فروق v11) |
| `notes{date}` | `day_marks.note` | تُدمج مع صف اليوم نفسه. ولا تُقبل ملاحظة بلا علامة يوم: تُرفض وتُذكر بتاريخها، ولا تُنشأ لها علامة من عندنا (§11.5، فروق v11) |
| `rest{date:1}` | `day_marks` | `kind = 'rest'`؛ وإن وُجد التاريخ في `rest` و`reasons` معًا فالمبرَّر يسبق الراحة لأنه يحمل سببًا |
| `exc{actionId}[]` | `action_exceptions` | صف لكل مدى، والسبب كما هو، و`note` فارغة لأن النموذج لا يحمل ملاحظة استثناء |
| `negatives[]` | `negative_habits` | `name` و`weight`، و`archived → status`، و`since → created_at` |
| `neg{date}{negId}` | `negative_occurrences` | `v = 1 → occurred = true`، و`v = 0 → occurred = false`، و`r` كما هو مع تحويل `tired` إلى `fatigue`، و`note` كما هي، و`weight_applied` = وزن العادة الحالي لأن النموذج لم يحفظ وزنًا لحظيًا |
| `templates[]` | `templates` | `kind = 'goal'`، و`payload` = `{metric, unit, unitKey, total, actions[]}`، و`name` كما هو. ولفالب مقياسه duration: `total` و`actions[].weekly` × معامل وحدته، و`step` إلى ثوانٍ |
| `timers{actionId}` | `timer_sessions` | `startedAt` بالمللي ثانية يُحوَّل إلى `started_at timestamptz` (تاريخ الحقبة + المللي ثانية)، و`accumMs` من المللي ثانية إلى ثوانٍ (÷ ١٠٠٠) في `seconds`، و`date` هو `log_date`، وحالة `running` إن كان `startedAt > 0` |

### 4.4 سبع قواعد تحويل حسّاسة، الخطأ فيها يفسد كل رقم

1. **المدة تُضرب في معامل وحدتها، لا في ٣٦٠٠ دائمًا.** كل كمية من مقياس `duration` تُضرب في ٣٦٠٠ إن كانت وحدتها «ساعة» (أو اشتُق لها `u_hour`)، وفي ٦٠ إن كانت «دقيقة» (أو اشتُق لها `u_minute`). والوحدة نص حرّ، فقد يكون لهدف مدة وحدة أخرى مثل «حصة»؛ وهذه تُرفض وتُذكر في التقرير بلا تحويل تخميني، لأن لا معامل لها. وتُعرض في التقرير قبل التنفيذ ليختار المستخدم وحدة صحيحة أو يترك الهدف. ويسري المعامل على الهدف الكلي، والحصة وتاريخها، وكمية كل صف سجل، وحصة لقطة الأسبوع، وقالب الهدف وقالب الفعل، وخطوة الإدخال. ولا يسري على الأوزان ولا على أعداد المراحل. **والاعتماد على ٣٦٠٠ وحده في فعل وحدته «دقيقة» يُضخّم رقمه ستين مرة، والاعتماد على ٦٠ في فعل وحدته «ساعة» يُصغّره ستين مرة.** التحقق: لكل فعل مدة، مجموع كميته في الملف بعد ضربها في معامله يساوي مجموع `logs.quantity` في القاعدة، بفرق صفر.
2. **المؤقّت ليس استثناءً.** في `11g` يكتب المؤقّت الكمية بوحدة الفعل (ساعة ÷ ٣٦٠٠٠٠٠، دقيقة ÷ ٦٠٠٠٠)، فتمرّ صفوفه بالمعامل نفسه. والاستثناء الوحيد: مؤقّت قديم عالق على فعل وحدته غير الساعة والدقيقة، يُصفّى بالساعات ويُعرض صفه قبل التنفيذ ويُذكر في التقرير.
3. **الوحدة تُنقل نصًّا كما هي، ولا تُترجم.** الوحدة «ساعة» تبقى «ساعة»، والتحويل للعرض فقط (§4.2). و`unit_key` يُحفظ بجانبها لجمع الوحدة في الإنجليزية، ولا يُستخدم بديلًا عنها.
4. **المعرّفات تُحفظ إن كانت uuid.** معرّفات النموذج تبدو `g...` أو `a...` أو `h...`، فقد لا تكون uuid. القاعدة: يُحفظ المعرّف إن كان uuid صالحًا، وإلا يُولَّد uuid وتُحفظ خريطة قديم ← جديد في التقرير، لأن `supersedes` و`parentId` و`periodId` كلها تشير بالمعرّف.
5. **الربط لا يُنشأ بلا تاريخ.** كل فعل له هدف يحصل على فترة ربط واحدة مفتوحة بتاريخ محسوب كما في (4.3 ج). وفعل بلا هدف يبقى بلا فترة، ولا يُنشأ له ربط بحدس.
6. **الدقة: أربع منازل للكميات، ومنزلتان لما عداها.** مسار الكميات في النموذج بأربع منازل: كمية الصف، ومجموع اليوم، ومجموع الفعل في الأسبوع. وما عدا ذلك بمنزلتين: النسبة، والنقاط، والحصة المعدّلة، والوزن، والمعدل، والانتظام. فالمستورد لا يقرّب الكمية إلى منزلتين عند النقل، ولو فعل لانحرف مجموع اليوم عن مجموع النموذج بفرق صغير يتراكم. ولذلك `logs.quantity` في المخطط `numeric(14,4)` لا `(14,2)`، و`actions.input_step` `numeric(8,4)`، والأهداف والحصص `(14,4)` كذلك (§11.2 في 1.14).
7. **الأسبوع يبدأ بـ`weekStart` من الإعدادات.** مفتاح لقطة الأسبوع في `weekSnaps` هو بالفعل بداية الأسبوع بذلك الإعداد، فتُنقل كما هي بلا إعادة حساب. وتغيير `weekStart` بعد النقل لا يعيد كتابة اللقطات القديمة، وهذا مقصود (§7.6).

### 4.5 خطوات التنفيذ، بالترتيب

1. **تجميد المصدر.** تصدير JSON من `v11`، ويُحفظ باسم `mirror-v11-<date>.json` مع بصمة SHA-256 في `docs/migration-log.md`. ولا يُحذف مفتاح `localStorage` القديم أبدًا.
2. **قراءة وتحقق.** المستورد يقرأ `mirror-v11` أولًا، ثم المفاتيح الأقدم بالترتيب (`mirror-v10` حتى `mirror-v4`، ثم `habits-tracker-v1`)، ويتحقق من `v` (١٠ أو ١١)، ومن وجود `goals` و`actions` كمصفوفتين، ومن تفرد كل معرّف، ومن وجود كل `actionId` في `rows`. أي خطأ يوقف كل شيء ويُسمّى أول حقل خطأ بمساره، كما يفعل النموذج الآن.
3. **معاينة.** تُعرض أعداد: الأفعال، والأهداف، وأيام السجل، وأول يوم وآخر يوم، والعادات السلبية، والملاحظات، وآخر أسبوع. ولا كتابة قبل موافقة المستخدم.
4. **نقل داخل معاملة واحدة** بالترتيب: `profiles` ← `periods` ← `goals` (الآباء قبل الأبناء) ← `stage_items` ← `actions` ← `action_targets` ← `action_goal_links` ← `logs` ← `week_targets` ← `week_snapshots` ← `week_snapshot_negatives` ← `day_marks` ← `action_exceptions` ← `goal_links` ← `goal_changes` ← `negative_habits` ← `negative_occurrences` ← `templates` ← `timer_sessions` ← `week_targets` ← `goal_week_snapshots` ← `export_snapshots`.
5. **بصمة تكرار.** تُحفظ في `export_snapshots` بصمة `(v، عدد الأفعال، آخر تاريخ سجل)`. إعادة الترحيل نفسه تُرفض برسالة واحدة، فلا ازدواج (§11.5). ومن استورد `v10` ثم وصل `v11`، فالاستيراد الثاني يقرأ المفتاح الجديد ويكمل من حيث انتهى بلا ازدواج، لأن بصمة المصدر تتغيّر من ١٠ إلى ١١.
6. **تقرير.** يُعرض ويُحفظ في `docs/` (4.7).
7. **تحقق.** تُشغَّل استعلامات (4.6) وتُقارن بأرقام الملف، وتُسجَّل النتيجة في التقرير.

### 4.6 التحقق من مطابقة الأرقام، على ستة مستويات

التحقق ليس «يبدو صحيحًا». كل مستوى له مصدر مقارنة مستقل، وأي فرق يتوقف عنده التسليم حتى يُفسَّر.

**المستوى الأول: الأعداد.** عدد الصفوف في كل جدول يساوي عدد العناصر في الملف. صفر فرق مسموح في: الفترات، والأهداف، والمراحل، والأفعال، والصفوف كلها (والملغاة أيضًا)، والاستثناءات، وعلامات الأيام، والروابط، والسلبيات، والوقائع، والقوالب، ولقطات الأسابيع، ولقطات الأهداف.

**المستوى الثاني: المجاميع الخام، وهو بوابة إلزامية.** مجموع `quantity` لكل فعل، وعدد صفوفه، قبل أي اشتقاق. ولكل فعل مقياسه `duration`: مجموع كميته في الملف بعد ضربها في معامل وحدته يجب أن يساوي مجموع `logs.quantity` في القاعدة بفرق صفر، بعد تطبيق قاعدة قراءة الدفتر (استثناء الملغى والتصحيحات). **وأي فرق، ولو صفًا واحدًا، يوقف الاستيراد ويُذكر اسم الفعل وفرقه في التقرير**، ولا يُقبل «قريب من الصفر» ولا تقريب. هذا هو الفحص الذي يكشف خطأ المعامل وحده، لأن الرقم يبقى رقمًا في كل الفحوص الأخرى. وأما لقطات الأسبوع الناقصة الحقلين فلا تُرفض: تُكمَّل عند الاستيراد بحساب الخصم من وقائع أسبوعها بأوزانها المحفوظة، وتُكتب أوزان السلبيات الحيّة في اللقطة، ويُذكر في التقرير أي لقطة حُسب خصمها. والرفض يبقى لحالة واحدة: لقطة بتاريخ لا يقابله أسبوع (تاريخ ليس بداية أسبوع بحسب `weekStart`)، فتُسمّى ويُوقف الاستيراد.

**المستوى الثالث: ورقة التدقيق.** تصدير CSV من `v11` قبل النقل، ثم مقارنة عيّنة عشوائية من عشرة أيام صفًّا بصف: اسم الفعل، والتاريخ، والكمية، والمصدر. هذه المقارنة لا يعرف فيها كودٌ خطأه، لأنها من ملف أنتجه التطبيق القديم بنفسه. ولا تثبت شيئًا عن الملاحظات، لأن CSV لا يحملها.

**المستوى الرابع: الأرقام المشتقة بقواعد الوثيقة.** تُحسب في التطبيق الجديد من `lib/calc`، وتُقارن بمخرجات نفس الدوال في اختبارات الوحدة، لا بأرقام النموذج. الفرق بين «التحقق من النقل» و«التحقق من الحساب» جوهري: الأول يثبت أن البيانات وصلت، والثاني يثبت أن القواعد مطبقة.

**المستوى الخامس: الفروق المتوقعة، مكتوبة قبل القياس.** هذه أهم خطوة، لأن الفرق هنا ليس خطأً بل نتيجة معروفة. تُكتب في التقرير قبل التشغيل، ويُتحقق من إشارتها ومقدارها:

| الرقم | النموذج `v11` | التطبيق الجديد | الفرق المتوقع بعد النقل |
| --- | --- | --- | --- |
| نسبة الهدف | `A ÷ T` بلا سقف | المثل | لا فرق. أي فرق يعني خطأ نقل، إلا في هدف مراحي أُلغي بعضه |
| المدة | بوحدة الهدف (ساعة أو دقيقة) | بالثواني | لا فرق في المعنى: الأرقام ×٣٦٠٠ أو ×٦٠ بحسب وحدتها، والنسبة نفسها |
| نقاط الأسبوع | الكمية × الوزن، بلا سقف | المثل | لا فرق |
| الحصة المعدّلة | الأصلية × المتاح ÷ المتوقع | المثل | لا فرق في الأسابيع الحيّة؛ وفي الأسابيع المنقولة تُقرأ الحصة المجمّدة |
| لقطة الأسبوع | الحصة والوزن والنقاط المطلوبة والأيام | المثل، ومعها الخصم المثبّت وأوزان السلبيات | الأسابيع المنقولة أيامها فارغة، فتُعرض حصتها المعدّلة مساوية لأصلها. وفرق حقيقي يظهر في أسبوع فيه راحة أو مبرَّر: النموذج كان يعرض معدّلة أقل، والمنقول يعرض الأصلية |
| نسبة هدف في أسبوع قديم | تُحسب بالهدف الكلي الحالي | تُحسب من `goal_week_snapshots` | فرق يظهر فقط إن تغيّر الهدف الكلي بعد ذلك الأسبوع. هذا تحسين مقصود لا خطأ |
| الانتظام | متوسط مرجّح لكل فعل | المثل | لا فرق |
| المعدل | من أول سجل، ويُخفى قبل سبعة أيام | المثل | لا فرق |
| خصم السلبيات في أسبوع قديم | اللقطة تحمل `deduction` وأوزان السلبيات | المثل: `week_snapshots.deduction` و`negatives` | لا فرق. ولقطة بلا الحقلين تُكمَّل عند الاستيراد بحساب الخصم من وقائع أسبوعها بأوزانها المحفوظة، ويُذكر في التقرير أنها حُسبت لا نُقلت |
| هدف مراحي أُلغي بعضه | في `11g`: الملغاة خارج البسط وتبقى في المقام (`goalDoneStages` تستثني `off`، و`goalAllStages` تعدّها) | المثل: المقام = كل المراحل غير المحذوفة، والبسط = المنجزة غير الملغاة | لا فرق اليوم، ويظهر عند أول إلغاء في التطبيق الجديد |

**المستوى السادس: الإثبات بالعكس.** يُعاد تشغيل المستورد على نسخة ثانية من قاعدة البيانات، وتُقارن جداول النسختين صفًّا بصف بترتيب مفتاحها. تساوي النتيجتين يعني أن المستورد حتمي، لا صدفة.

**سكربت التحقق الجاهز** (`docs/checks.sql`، يُشغَّل في محرر SQL في سوبابيس بجلسة المستخدم نفسه):

```sql
-- ============================================================
-- مرآة: استعلامات التحقق بعد الترحيل (checks.sql)
-- تُشغَّل بمستخدم واحد (auth.uid()) وتُقارَن بأرقام الملف المنقول.
-- ============================================================

-- (1) أعداد الصفوف: تُقارن بعدد عناصر كل مصفوفة في ملف JSON
select 'periods' as t, count(*) from public.periods where deleted_at is null
union all select 'goals', count(*) from public.goals where deleted_at is null
union all select 'stage_items', count(*) from public.stage_items where deleted_at is null
union all select 'actions', count(*) from public.actions where deleted_at is null
union all select 'action_goal_links', count(*) from public.action_goal_links
union all select 'action_targets', count(*) from public.action_targets
union all select 'logs_all', count(*) from public.logs
union all select 'logs_live', count(*) from public.logs where not voided
union all select 'week_targets', count(*) from public.week_targets
union all select 'week_snapshots', count(*) from public.week_snapshots
union all select 'goal_week_snapshots', count(*) from public.goal_week_snapshots
union all select 'day_marks', count(*) from public.day_marks where deleted_at is null
union all select 'action_exceptions', count(*) from public.action_exceptions where deleted_at is null
union all select 'goal_links', count(*) from public.goal_links where deleted_at is null
union all select 'negative_habits', count(*) from public.negative_habits where deleted_at is null
union all select 'negative_occurrences', count(*) from public.negative_occurrences where deleted_at is null
union all select 'templates', count(*) from public.templates where deleted_at is null
union all select 'timer_sessions', count(*) from public.timer_sessions
union all select 'goal_changes', count(*) from public.goal_changes
order by 1;

-- (2) مجموع الكميات لكل فعل (كل الصفوف، ثم غير الملغاة)
select a.id, a.name, a.measure_type, a.unit,
       count(l.id) as rows_all,
       count(l.id) filter (where not l.voided) as rows_live,
       coalesce(sum(l.quantity), 0) as qty_all,
       coalesce(sum(l.quantity) filter (where not l.voided and l.kind = 'entry'), 0) as qty_entries_live
  from public.actions a
  left join public.logs l on l.action_id = a.id
 where a.deleted_at is null
 group by a.id, a.name, a.measure_type, a.unit
 order by a.name;

-- (3) مجموع اليوم لكل فعل (قاعدة القراءة في §3.4: إضافات غير ملغاة، أو آخر تصحيح للنطاق نفسه)
with live as (
  select * from public.logs where not voided
),
row_corr as (
  select distinct on (sid.id) sid.id as target_id, c.quantity
    from live c, unnest(c.supersedes) as sid (id)
   where c.kind = 'correction' and c.scope = 'row'
   order by sid.id, c.server_updated_at desc
),
entries as (
  select e.action_id, e.log_date,
         sum(coalesce(rc.quantity, e.quantity)) as qty
    from live e
    left join row_corr rc on rc.target_id = e.id
   where e.kind = 'entry'
   group by e.action_id, e.log_date
),
day_corr as (
  select distinct on (action_id, log_date) action_id, log_date, quantity
    from live
   where kind = 'correction' and scope = 'day'
   order by action_id, log_date, server_updated_at desc
)
select coalesce(d.action_id, en.action_id) as action_id,
       coalesce(d.log_date, en.log_date)   as log_date,
       coalesce(d.quantity, en.qty, 0)     as day_total
  from day_corr d
  full join entries en
    on en.action_id = d.action_id and en.log_date = d.log_date
 order by 2 desc, 1;

-- (4) نسبة كل هدف عددي أو زمني: البسط داخل فترات الربط فقط (§7.2، §7.12)
with live as (
  select * from public.logs where not voided
),
row_corr as (
  select distinct on (sid.id) sid.id as target_id, c.quantity
    from live c, unnest(c.supersedes) as sid (id)
   where c.kind = 'correction' and c.scope = 'row'
   order by sid.id, c.server_updated_at desc
),
entries as (
  select e.action_id, e.log_date, sum(coalesce(rc.quantity, e.quantity)) as qty
    from live e left join row_corr rc on rc.target_id = e.id
   where e.kind = 'entry'
   group by e.action_id, e.log_date
),
day_corr as (
  select distinct on (action_id, log_date) action_id, log_date, quantity
    from live where kind = 'correction' and scope = 'day'
   order by action_id, log_date, server_updated_at desc
),
day_qty as (
  select coalesce(d.action_id, en.action_id) as action_id,
         coalesce(d.log_date, en.log_date)   as log_date,
         coalesce(d.quantity, en.qty, 0)     as qty
    from day_corr d
    full join entries en on en.action_id = d.action_id and en.log_date = d.log_date
)
select g.id, g.name, g.measure_type, g.unit, g.total_target,
       coalesce(sum(dq.qty), 0) as achieved,
       round(coalesce(sum(dq.qty), 0) / nullif(g.total_target, 0) * 100) as pct
  from public.goals g
  left join public.action_goal_links l on l.goal_id = g.id
  left join public.actions a on a.id = l.action_id
  left join day_qty dq on dq.action_id = a.id
       and dq.log_date between l.from_date and coalesce(l.to_date, current_date)
 where g.deleted_at is null and g.measure_type <> 'stages'
 group by g.id, g.name, g.measure_type, g.unit, g.total_target
 order by g.name;

-- (5) نسبة هدف المراحل: البسط المكتملة، والمقام النشطة + المكتملة (§4.3، §10.9)
select g.id, g.name, g.total_target,
       count(s.id) filter (where s.status = 'done')   as done_stages,
       count(s.id) filter (where s.status = 'active') as active_stages,
       count(s.id) filter (where s.status = 'cancelled') as cancelled_stages,
       round(count(s.id) filter (where s.status = 'done')::numeric
             / nullif(count(s.id) filter (where s.status in ('done','active')), 0) * 100) as pct
  from public.goals g
  left join public.stage_items s on s.goal_id = g.id and s.deleted_at is null
 where g.deleted_at is null and g.measure_type = 'stages'
 group by g.id, g.name, g.total_target;

-- (6) نسبة الأب من الأبناء المتحدين في المقياس والوحدة، والمقام هدف الأب (§7.9، §10.24)
with live as (
  select * from public.logs where not voided
),
entries as (
  select action_id, log_date, sum(quantity) as qty
    from live where kind = 'entry' group by action_id, log_date
)
select p.id as parent_id, p.name as parent_name, p.total_target,
       count(distinct c.id) as united_children,
       coalesce(sum(en.qty), 0) as children_achieved,
       round(coalesce(sum(en.qty), 0) / nullif(p.total_target, 0) * 100) as pct
  from public.goals p
  join public.goals c
    on c.parent_goal_id = p.id and c.deleted_at is null
   and c.measure_type = p.measure_type and c.unit = p.unit
  left join public.action_goal_links l on l.goal_id = c.id
  left join public.actions a on a.id = l.action_id
  left join entries en on en.action_id = a.id
       and en.log_date between l.from_date and coalesce(l.to_date, current_date)
 where p.deleted_at is null
 group by p.id, p.name, p.total_target;

-- (7) الكمية المحققة لكل فعل في كل أسبوع (مدخل حساب النقاط في §7.6)
with live as (
  select * from public.logs where not voided and kind = 'entry'
)
select a.id, a.name,
       date_trunc('week', l.log_date::timestamp)::date as week_start_iso,
       sum(l.quantity) as qty
  from live l
  join public.actions a on a.id = l.action_id
 group by a.id, a.name, 3
 order by 3 desc, 2;

-- (8) تغطية التسجيل للعادات السلبية: أيام مسجّلة مقابل وقائع (§12.6)
select n.id, n.name, n.weight,
       count(o.id) as days_recorded,
       count(o.id) filter (where o.occurred) as occurrences,
       coalesce(sum(o.weight_applied) filter (where o.occurred), 0) as total_deduction
  from public.negative_habits n
  left join public.negative_occurrences o on o.negative_id = n.id and o.deleted_at is null
 where n.deleted_at is null
 group by n.id, n.name, n.weight;
```

### 4.7 تقرير الترحيل: ما يراه المستخدم وما يُحفظ في المستودع

التقرير جزء من التسليم لا زيادة عليه، لأن §11.5 توجب أن يعرف المستخدم ما نُقل وما أُهمل، حتى لا يظن أن شيئًا ضاع بلا بيان. يُعرض على الشاشة ويُحفظ في `docs/migration-report-<date>.md`:

1. **ما نُقل بالأعداد:** الفترات، والأهداف، والمراحل، والأفعال، والصفوف (منها كذا تصحيحًا وكذا ملغى)، والاستثناءات، وعلامات الأيام، والملاحظات، والروابط، والسلبيات، والوقائع، والقوالب، ولقطات الأسابيع، ولقطات الأهداف، والجلسات.
2. **ما أُهمل وبسببه:** `period.nameKey` (مفتاح ترجمة، والاسم محفوظ نصًّا)، و`actions.carried` (علم ترحيل داخلي، ويُذكر الفعل الناقل باسمه)، و`meta.lastTab`/`lastDay`/`corrupt`. وأي حقل غير معروف وغير فارغ يُذكر باسمه ولا يُخمَّن معناه (§11.5).
3. **الفروض التي أُخذت صراحة:** وزن الوقائع السلبية بأثر رجعي، ومرساة الدورة `interval_anchor = since`، ووقت السجل 12:00 حين غاب الوقت، وتاريخ ربط مرفوع إلى أول سجل، ورفض الملاحظة بلا علامة يوم، ورفض «سبب آخر» بلا ملاحظة، مع ذكر تاريخ كل حالة، وتوليد uuid لمعرّف غير صالح مع خريطته.
4. **ما يحتاج مراجعة المستخدم:** جلسات مؤقّت كانت تعمل لحظة التصدير، وأفعال ناقلة منقولة من نسخة قديمة، وأهداف بلا أفعال، وفترات متقاطعة رُفضت.
5. **نتيجة التحقق:** جدول (4.6) بالفرق لكل مستوى، وبصمة الملف المصدر، ووقت التنفيذ، ومعرّف صف `export_snapshots` الذي يوثّق العملية.

### 4.8 الاسترجاع إن فشل التحقق

لا يُترك النقل مفتوحًا. قبل أي كتابة تُحفظ نسخة كاملة من الحالة المستهدفة، وتُسجَّل في `export_snapshots`. وإن أظهر التحقق فرقًا غير مفسَّر:

1. تُحذف صفوف المستخدم في معاملة واحدة بترتيب معاكس لترتيب الإدخال.
2. يبقى التطبيق في وضعه المحلي، وبياناته في `localStorage` كما هي، فلا يفقد المستخدم شيئًا في كل الحالات.
3. يُكتب سبب الفشل والفرق في `docs/migration-log.md`، ولا يُعاد التشغيل قبل إصلاح السبب.

**قاعدة عامة:** النموذج `v11` هو مصدر الحقيقة حتى ينجح التحقق بكل مستوياته. لا يُحذف ولا يُكتب فوقه في أي مرحلة من مراحل النقل.

---

## 5. خطة المراحل

ست مراحل مرتّبة. كل مرحلة تُنشر على بيئة تجريبية قبل التالية، ولا تبدأ مرحلة قبل نجاح مخرجها (§11.6). والتطبيق **صالح للاستخدام الشخصي من المرحلة الثانية**، لأن التسجيل والأهداف والنسب تعمل حينها كاملة على الجهاز، والحساب والمزامنة يأتيان بعدها بلا تغيير في الشاشات.

### المرحلة 1: الأساس، المخطط، وطبقة الحساب

**الهدف:** أن يوجد مستودع يبني، وقاعدة تُطبَّق، وحساب مكتوب ومختبر، بلا شاشة واحدة بعد.

**المخرجات:**
- مستودع `mirror` على جيت هاب، Next.js 15 + TypeScript + Tailwind، مع `AGENTS.md` و`.agents/rules/`.
- `supabase/migrations/0001..0004` مطبقة على مشروع تجريبي.
- أنواع TypeScript مولّدة من المخطط.
- `lib/calc` بمجموعات واجهة `Calc` كما في (2.2): `ratio`, `points`, `streak`, `consistency`, `rate`, `snap`, و`day-total`, `expected-days`, `stages`, `negatives`.
- `tests/rules/` مع `doc.test.ts` الذي يقرأ ملف الوثيقة ويتحقق من اقتباسات القواعد.
- مخطط Dexie كاملًا مع الطابور الصادر.
- اختبارات وحدة تغطي كل بند في §7 و§4 و§10.9 و§12.5 و§12.6، وكل اختبار يحمل رقم القسم الذي يحكمه ويقتبس نصه.

**معيار القبول القابل للقياس:**
- `supabase db reset` ينجح بلا خطأ، والهجرات الأربع تُطبَّق على قاعدة فارغة.
- `npm run typecheck && npm run lint && npm test` نظيفة، وعدد التأكيدات لا يقل عن ١٢٠.
- الأمثلة المحسومة في الوثيقة تعطي أرقامها بالحرف: أب ٦٠٠ وسجل أبنائه ٦٣ ← ١١٪؛ أربع مراحل أُتمت اثنتان ← ٥٠٪؛ حصة معدّلة ٨ ساعات ووزن ٢ مع تسجيل ١٠ ساعات ← ٢٠ نقطة مقابل ١٦؛ نسبة أسبوع ١١٨٪ تُعرض كما هي.
- اختبار RLS بمستخدمين اثنين: استعلام مباشر بحساب المستخدم الثاني على بيانات الأول يعيد صفر صفوف في الجداول الثلاثة والعشرين.
- `doc.test.ts` يمر: كل اقتباس في اختبار موجود حرفيًا في قسمه من الوثيقة، وكل قسم في manifest له اختبار واحد على الأقل. واختبار مضاد: تغيير كلمة في نص قاعدة يجعل الاختبار يسقط.
- مُشغّل `assert_same_owner` يرفض سجلًا على فعل مستخدم آخر بخطأ `cross_user_reference`.

**ما لا يُبنى فيها:** لا شاشات، ولا مصادقة في الواجهة، ولا مزامنة، ولا مستورد، ولا تصدير، ولا ترجمة كاملة.

### المرحلة 2: التطبيق صالح للاستخدام الشخصي، محليًا

**الهدف:** أن يستخدمه صاحب المنتج كل يوم على جهازه، بلا حساب، ويجد كل رقم صحيحًا.

**المخرجات:**
- شاشة اليوم: رأس بالتاريخ وأسهم التنقل، وثلاث خانات مفصولة (سلسلة الأيام، سلسلة الأسابيع، انتظام الدورات)، ونقاط الأسبوع مقابل هدفه، وعدد الأفعال المكتملة من المتاح (§5.1).
- ملاحظة اليوم: حقل نصي بحد ٢٠٠ حرف يظهر مع سبب التعطّل ويُحفظ مع علامة اليوم (§3.5)، والملاحظة اختيارية مع كل سبب كما نصت 1.14.
- قائمة الأفعال المتاحة اليوم: كل صف يعرض **حصة اليوم** لا حصة الأسبوع («٣ / ٤٫٢٥ ساعة»)، وشريطًا ممتلئًا بنسبة الكمية إلى الحصة بلا تقطيع، وفتح الصف في المكان للزيادة والنقصان والكتابة، وزر تراجع عشر ثوانٍ بنص واضح.
- قسم «أفعال غير متاحة اليوم» بأسبابه الثلاثة، وقسم «سلبيات اليوم» بضغطة «وقعت» و«لم تقع» وحقل سبب اختياري.
- شاشة الأهداف: بحث وتصفية وترتيب ومفضلة، ومبدّل «حسب الفترة / الكل»، وشريط لكل فترة ولكل هدف بحالته الفارغة، وقسم «أفعال بلا هدف» الدائم مع زر ربط.
- شاشة الهدف: الأرقام الأربعة، شريط التقدم، الأفعال المرتبطة، الأبناء، قسم المراحل، آخر عشرة أيام لكل يوم تاريخه (يوم وشهر) وكميته بوحدته وتحته مجموع السجل، أزرار الحالة، الملاحظات والروابط، سجل التغييرات.
- التنقل: خمسة تبويبات في الأسفل بهذا الترتيب (اليوم، الأهداف، الفترة، العادات، التقدّم)، والإعدادات زر في الرأس يفتحها كورقة لا تبويبًا سادسًا (§5).
- شاشة الفترة (§5.8): اسم الفترة وتاريخاها وشريطها وهدفها الرئيسي عرضًا وأهدافها في بطاقات ومجموع ما تحقق، وإدارة الفترات منها بثلاثة خيارات لأهداف الفترة المحذوفة.
- شاشة العادات (§5.9): كل الأفعال في مكان واحد ببحث وتصفية (مرتبطة، مستقلة، معطّلة، مؤرشفة) وترتيب بالسحب، ولكل فعل صف باسمه ووحدته وحصته وتكراره ووزنه وهدفه، وضغطة تفتح خياراته في مكانها، وزر «فعل جديد» و«من قالب».
- النماذج كصفحات كاملة لا ألواح منبثقة (§5.10).
- الربط بتاريخ يختاره المستخدم مع معاينة «سيبدأ الاحتساب من…»، وفكّ الربط بمعاينة «ستنقص النسبة من ٦٢٪ إلى ٤٠٪».
- الإعدادات (ورقة من رأس الشاشة لا تبويبًا): اللغة، والمنطقة الزمنية بحقل بحث فوق قائمة المناطق وخيار «لا نتيجة»، ويوم الراحة الأسبوعي، وإظهار المعدل، وتصدير JSON، واستيراد متحقق.
- كل النصوص في `ar.json` و`en.json`، والاتجاه ينقلب كاملًا.

**معيار القبول القابل للقياس:**
- مسار أول استخدام (§6) يُنجز في أقل من دقيقتين: من فتح التطبيق إلى أول تسجيل، بلا بريد ولا فترة.
- ٤٠ اختبار واجهة (Playwright) تمر: تسجيل، تراجع، تصحيح، إلغاء، ربط، فك ربط، إيقاف هدف بسؤال الموعد، أرشفة، استثناء فعل، علامة يوم، تبديل لغة.
- كل رقم معروض يأتي من `lib/calc`: قاعدة ESLint تمنع العمليات الحسابية في `app/` و`components/`، ولا استثناء.
- إعادة تحميل الصفحة تحفظ كل شيء، وإغلاق المتصفح لا يفقد صفًا.
- تصدير ثم استيراد يعيد نفس الحالة حرفيًا (تجزئة SHA-256 للحالة القانونية متساوية).
- لا تجاوز أفقي من ٣٢٠ إلى ١٢٨٠ بكسل في اللغتين، بفحص آلي.

**ما لا يُبنى فيها:** لا حساب ولا مزامنة، ولا شاشة تقدّم، ولا مؤقّت، ولا سؤال تعثّر، ولا شاشة عوائق، ولا CSV، ولا قوالب.

### المرحلة 3: الحساب والمزامنة والترحيل

**الهدف:** أن تُحفظ البيانات في الحساب، وتظهر على جهازين، وتُستورد بيانات النموذج بلا فقد.

**المخرجات:**
- مصادقة برابط بريد، ومُشغّل ينشئ `profiles` عند أول دخول.
- رفع البيانات المحلية إلى الحساب في خطوة واحدة عند أول دخول (§6، الخطوة 5).
- محرّك المزامنة: طابور صادر، سحب تزايدي، تماثيل حذف، مؤشرات حالة، زر «زامن الآن».
- دالة `log_correction` مربوطة بالواجهة، وسطر التعارض في الإعدادات.
- مستورد `v10/v11` كما في (4) و§11.5، مع `goal_week_snapshots` والملاحظات والسبب «الآخر»، وشاشة استيراد بمعاينة وتقرير.
- اختبار مستخدمين على جهازين.

**معيار القبول القابل للقياس:**
- جهازان بحساب واحد يعرضان نفس البيانات بعد المزامنة، بما فيه صفوف سُجّلت بلا اتصال.
- فصل الشبكة، ثم عشرة تسجيلات، ثم وصل: تُزامن كلها بلا فقد، ويظهر «بانتظار الاتصال، ١٠ تغييرات» قبل الوصل.
- تصحيحان لليوم نفسه من جهازين: صفان في `sync_conflicts`، والأحدث بوقت الخادم هو المعروض، ولا تُجمع القيمتان.
- ترحيل بيانات `v10` الحقيقية: كل مستويات التحقق (4.6) تمر، وصفر فرق في الأعداد والمجاميع.
- مستخدم ثانٍ لا يقرأ صفًا واحدًا من بيانات الأول، لا بجدول ولا بعلاقة.

**ما لا يُبنى فيها:** لا شاشة تقدّم بعد، ولا مؤقّت، ولا سؤال تعثّر، ولا CSV.

### المرحلة 4: التقدّم، الأسابيع المجمّدة، والعوائق

**الهدف:** أن تُعرض الأسابيع الماضية كما كانت، وأن تُفصل المؤشرات الثلاثة فصلًا كاملًا.

**المخرجات:**
- شاشة التقدّم بمبدّل مدى (هذا الأسبوع، الماضي، آخر أربعة، الفترة الحالية).
- خريطة الأيام: أعمدة أسابيع، وفيها قاعدة عناوين الشهور الحتمية: شهر من كل شهر فوق ٣٠ أسبوعًا، وشهر من كل شهرين فوق ٦٠، والعنوان يأخذ خانة الشهرين أو الثلاثة معًا فلا يحتاج قياسًا بعد الرسم، ولا يُكتب عنوان لشهر لا يبلغ خانتين.
- النقاط مع سطر التفكيك «أفعال ٣٤ − سلبيات ٦ = ٢٨ من ٣٦»، وجدول رقمي لآخر ثمانية أسابيع (الأسبوع، النقاط قبل الخصم، الهدف، النسبة الصافية، عدد الأفعال المكتملة)، والانتظام في آخر ٣٠ يومًا، والسلاسل الثلاث، وخريطة الأيام، وفرق نسبة كل هدف عن بداية المدى.
- لقطات `week_targets` تُكتب عند أول كتابة في الأسبوع (الحصة والوزن والنقاط المطلوبة والأيام) وتُجمَّد عند إغلاقه، وتُقرأ قبل أي حساب حيّ. ومعها `goal_week_snapshots` لهدف الأسبوع كما كان.
- `goal_completions` يُسجَّل عند كل بلوغ ١٠٠٪، ويبقى بعد النزول.
- شاشة العوائق بمبدّل مداها وجدولها ورسمها، بلا جملة استنتاج واحدة.
- نتيجة الأسبوع بالخصم والأرضية صفر، وسلسلة الأيام النظيفة مع تغطية التسجيل.

**معيار القبول القابل للقياس:**
- تعديل علامة راحة في أسبوع مغلق لا يغيّر نقاطه (اختبار صريح).
- لكل أسبوع فيه سجل صف لقطة، وعدد اللقطات يساوي عدد (فعل × أسبوع فيه سجل).
- نسبة أسبوع ١١٨٪ تُعرض كما هي، ولا يوجد `Math.min` واحد في مسار النقاط.
- الانتظام يُحسب لكل فعل ثم يُرجَّح بالوزن، واختبار بحالة «انتظام ١٠٠٪ وأهداف ٠٪» يعرض الرقمين بلا سطر تفسير.
- شاشة العوائق لا تحتوي جملة استنتاج واحدة (فحص نصي آلي).

**ما لا يُبنى فيها:** لا مؤقّت، ولا سؤال تعثّر، ولا قوالب، ولا CSV.

### المرحلة 5: الإضافات الأربع والبيانات

**الهدف:** أن تُغلق نقاط الانقطاع الأربع التي تعالجها الوثيقة: ضياع البيانات، والتقدير بدل القياس، والعادة التي تتوقف بلا تفسير، والانقطاع بلا سبب معروف.

**المخرجات:**
- مؤقّت كامل لوحدتَي الساعة والدقيقة: بدء وإيقاف يكتب الكمية بوحدة الفعل، عدّاد، جلسات ظاهرة قابلة للتعديل والحذف، مؤقّت واحد يعمل، تأكيد عند تجاوز ثماني ساعات، مراجعة جلسة تجاوزت ثلاثة أيام، ونسبة الجلسة إلى يوم بدايتها.
- سؤال العادة المتعثّرة بشرطه الحسابي (أقل من ٥٠٪ في ثلاثة أسابيع متتالية)، سطرًا داخل الصف، بأزراره الثلاثة وإغلاقه، ومرة واحدة لكل فعل.
- النسخ: نسخة خادمية قبل كل ترحيل مخطط في المعاملة نفسها، وتصدير JSON وCSV، واستيراد متحقق، وتذكير تصدير داخل الشاشة، وسجل نسخ.
- القوالب الشخصية: حفظ واستخدام وحذف، بلا مكتبة جاهزة.
- اختبار استعادة شهري موثّق بخطواته.

**معيار القبول القابل للقياس:**
- جلسة تعبر منتصف الليل تُنسب إلى يوم بدايتها، والاختبار يثبت ذلك.
- بدء مؤقّت ثانٍ يعرض سؤالًا واحدًا ولا يترك مؤقّتين يعملان.
- فشل النسخة يوقف الترقية، ويُعرض سطر واحد، وتبقى البيانات مقروءة.
- استيراد ملف تالف يُرفض بلا كتابة، ويُسمّى أول حقل خطأ بمساره.
- CSV يفتح في جدول بلا تشويه، ويحمل BOM، وفيه صف لكل سجل وصف لكل لقطة.
- سؤال التعثّر لا يظهر في الأسبوع الأول من حياة الفعل، ولا لفعل معطّل، ولا بعد إغلاقه مرة.

**ما لا يُبنى فيها:** لا ميزة جديدة خارج هذه القائمة.

### المرحلة 6: الصقل والتحقق والنشر

**الهدف:** أن تُثبت النسخة أنها تطابق الوثيقة، وتُنشر.

**المخرجات:**
- قائمة القبول الكاملة (القسم 9) منفَّذة كاختبارات آلية حيث يمكن، وموثّقة يدويًا حيث لا يمكن.
- مراجعة RTL وLTR على ٣٢٠ و٣٦٠ و٣٩٠ و٤٣٠ و٧٦٨ و١٢٨٠.
- مراجعة وصول: تباين الألوان، وأحجام اللمس، وأسماء الأزرار لقارئ الشاشة.
- أداء: أول رسم مفيد تحت ٢٫٥ ثانية على شبكة بطيئة.
- نشر على `main`، وبيئة تجريبية منفصلة، وتوثيق للمستخدم في `docs/`.

**معيار القبول القابل للقياس:**
- كل بند في القسم 9 أخضر.
- تغطية اختبارات الوثيقة كاملة: كل قسم في `manifest` له اختبار، وصفر اقتباس غير موجود في الوثيقة.
- صفر نص مكتوب خارج ملفات الترجمة (فحص آلي على شجرة المكوّنات).
- صفر كلمة محظورة في نصوص الواجهتين (فحص آلي على `ar.json` و`en.json`).
- اختبار استعادة نُفّذ مرة على الأقل، ونتيجته مسجَّلة في `export_snapshots`.

**ما لا يُبنى فيها:** لا ميزة جديدة. أي طلب يظهر هنا يُكتب في `docs/deferred.md` ولا يُنفَّذ.

---

---

## 6. ما يُنقل كما هو، وما يُعاد بناؤه، وما يُهمل

**أولًا، توضيح يحكم القسم كله:** لا ينتقل سطر كود واحد من النموذج إلى التطبيق الجديد، لأن الحزمة مختلفة تمامًا (ملف HTML واحد مقابل Next.js وسوبابيس). الذي ينتقل هو **السلوك والقرار واللغة البصرية**، لا الشيفرة. لذلك كلمة «كما هو» هنا تعني «يُعاد تنفيذه بنفس السلوك حرفيًا»، وكلمة «يُعاد بناؤه» تعني «السلوك نفسه لا يصلح لأن يُنقل، فيُعاد تصميمه».

### 6.1 ينتقل كما هو (سلوكًا)

| ما ينتقل | لماذا | ملاحظة التنفيذ |
| --- | --- | --- |
| قاموس النصوص العربي والإنجليزي | نحو ثلاثمئة مفتاح صيغت وصُححت على مدى إحدى عشرة نسخة، وهي أصلح بداية لـ`ar.json` و`en.json` | يُنقل نصًّا نصًّا، ويُراجع كل مفتاح مقابل الوثيقة |
| اللغة البصرية: خلفية داكنة، لون واحد للتأكيد، بلا أحمر، بلا رسوم تحفيزية | مطابقة §1.2 و§2.3، ومُختبرة على المستخدم | تُحوَّل إلى رموز تصميم في `tailwind.config` |
| تفاعل شاشة اليوم: صف واحد لكل فعل، والفتح في المكان، وزيادة بضغطة، وتراجع عشر ثوانٍ | جوهر §5.1، وأنجح ما في النموذج | يُعاد بناؤه كمكوّنات، والتفاعل نفسه |
| بنية الدفتر: `kind`، `scope`، `supersedes`، `voided`، `source`، و`seq` | مطابقة §3.4 حرفًا بحرف، وهي أساس المزامنة | يُنقل المفهوم إلى `logs` وإلى `dayTotal` |
| حساب الحصة المعدّلة بالأيام المتاحة | مطابق §7.6، ومُتحقق منه في التقرير | يُنقل كقاعدة لا كدالة |
| نسبة الهدف الأب بالمقام الصحيح (هدف الأب لا مجموع الأبناء) | مطابق §7.9، وهو خطأ شائع | يُنقل كمبدأ ويُختبر برقم ٦٠٠ و٦٣ |
| النقاط لكل وحدة بلا سقف | مطابق §1.7 و§7.6 | يُنقل، ويُمنع أي `Math.min` في مساره |
| معدل الوصول من أول سجل، ويُخفى قبل سبعة أيام | مطابق §7.5 | يُنقل بشرط عرضه الأربعة |
| الانتظام لكل فعل ثم متوسط مرجّح | مطابق §7.7 | يُنقل، ويُختبر بحالة ١٠٠٪ مع أهداف ٠٪ |
| لقطات الأسبوع وقراءتها قبل الحساب الحيّ | مطابق §7.6 | يُنقل المبدأ، ويُزاد عليه تجميد الوزن والنقاط المطلوبة (3.6) |
| شرط سؤال التعثّر: أقل من ٥٠٪ لثلاثة أسابيع، مرة واحدة لكل فعل | مطابق §8.3، وقد صُحّح في v11 إلى ٥٠٪ | يُنقل الشرط وتاريخ إغلاقه (`stalled_ack_on`) |
| ملاحظة اليوم بحد ٢٠٠ حرف، والسبب «الآخر» | جديد في v11، ومطابق §3.5 في 1.14: الملاحظة اختيارية مع كل سبب | يُنقل إلى `day_marks.note` كما هو، ولا يُشترط مع «سبب آخر» |
| الاستيراد المتحقق بأول حقل خطأ | مطابق §10.18، وأفضل مما في كثير من التطبيقات | يُنقل، ويُوسَّع لكل الحقول الجديدة |
| تصدير CSV مع BOM | مطابق §8.1 | يُنقل شكله وأعمدته، ويُزاد له صفوف الجداول الجديدة |
| الأرقام لاتينية في اللغتين، والتواريخ حسب اللغة | مطابق §1.4 | يُنقل كقاعدة تنسيق |
| واجهة طبقة الحساب (`Calc` بمجموعاته الست) | عُزلت في v11 أول مرة، وهي أنسب خريطة لـ`lib/calc` | تُنقل الأسماء والمجموعات، وتُعاد كتابتها نقية (2.2) |
| اختبارات قواعد الوثيقة | بدأت في v11، وكل اختبار يقتبس نص القاعدة ورقم قسمها | تُنقل، وتُشدّ خطوة: `doc.test.ts` يقرأ الوثيقة نفسها |
| مبدّل المدى في التقدّم، وسجل العشرة أيام في صفحة الهدف، ونسبة الهدف بتاريخ | ظهرت في v11، ومطابقة §5.3 و§5.4 | تُنقل كسلوك، وتُبنى في المرحلة 4 |

### 6.2 يُعاد بناؤه، ولماذا

| ما يُعاد بناؤه | السبب |
| --- | --- |
| **البنية**: من ملف واحد وأربعة آلاف سطر في دالة واحدة إلى وحدات | §11.1 يوجب طبقة حساب نقية منفصلة. الملف الواحد يجعل كل تغيير مخاطرة، ولا يمكن اختبار قاعدة بمعزل عن الشاشة |
| **الحالة**: من كائن واحد في `localStorage` إلى مخازن مفهرسة وجداول | `localStorage` سقفه خمسة ميغابايت، ويكتب الكائن كله عند كل ضغطة، ولا يفهرس. وهذا سبب بنيوي لا تفصيل |
| **الربط**: من `goalId` و`goalSince` إلى `action_goal_links` بفترات | §7.12 و§10.21 و§10.22 تحتاج فتح فترة وإغلاقها وحساب النسبة داخل الفترات، وحقل واحد لا يحمل تاريخًا كاملًا |
| **النماذج**: من ألواح منبثقة إلى صفحات كاملة | §5.7 يمنع النموذج فوق النموذج صراحةً، والألواح تُنتج لوحًا داخل لوح عند التعديل من داخل التفصيل |
| **النصوص**: من كائن داخل الملف إلى ملفات ترجمة | §1.4 يوجب ملفات ترجمة، وهو شرط أي لغة ثالثة لاحقًا |
| **الاختبارات**: من كتلة اختبار داخل الملف إلى مشروع اختبار يقرأ الوثيقة | الاختبار داخل الملف لا يعمل في CI، ولا يعرف إن تغيّر نص الوثيقة. والنسخة الجديدة تقرأ الوثيقة نفسها (2.2) |
| **الوقت والتاريخ**: من `at` بصيغة `HH:MM` إلى `logged_at` لحظة كاملة | الترتيب والتدقيق والمزامنة تحتاج لحظة لا ساعة ودقيقة، والوثيقة تطلب `logged_at` صريحًا (§3.4) |
| **الوحدة**: من مصدرين متعارضين (`unit` و`unitKey` على الهدف والفعل معًا) إلى نص واحد حرّ ومفتاح مشتق | تقرير التقييم أثبت أن المصدرين يتعارضان فيُسقطان فعل القالب من نسبة الأب. القاعدة الآن: `unit` نص حرّ يكتبه المستخدم وهو القيمة الوحيدة، و`unit_key` يُشتق عند التطابق ولا يُعتمد عليه، والفارغ «مرة» (§3.3) |
| **الحالة**: من أربع حالات بلا تاريخ بلوغ إلى الحالات الخمس مع `goal_completions` | §3.2 يوجب تاريخ كل بلوغ ١٠٠٪، وهو غير موجود في النموذج |
| **التبويبات**: خمسة كما في النموذج (اليوم، الأهداف، الفترة، العادات، التقدّم)، والإعدادات زر في الرأس لا تبويبًا سادسًا | §5 في 1.14 أثبت الخمسة بهذا الترتيب، وهي تصميم المستخدم لا اختيار المطوّر |
| **المزامنة والحساب** | غير موجودين في النموذج أصلًا، وهما المرحلة الثالثة كلها |

### 6.3 يُهمل، ولماذا

| المُهمل | السبب |
| --- | --- |
| `period.nameKey` | مفتاح ترجمة لاسم فترة مولّدة (`q1..q4`)؛ التطبيق الجديد يولّد الاسم بلغة المستخدم وقت الإنشاء، والاسم المنطوق محفوظ نصًّا |
| `actions.carried` | علم ترحيل داخلي من `habits-tracker-v1`، لا معنى له في القاعدة. يُذكر في تقرير الترحيل بوصفه فعلًا ناقلًا، ويُنقل الفعل نفسه بوزنه صفر وتعطيله |
| `meta.lastTab`، `meta.lastDay`، `meta.corrupt` | حالة عرض عابرة أو علم إصلاح داخلي، لا بيانات. و`meta.seq` وحده يبقى لأنه انتقل إلى `logs.seq` |
| `alert` و`confirm` النظامية | تكسر الاتجاه وتخرج عن اللغة البصرية، وتُستبدل بحوارات التطبيق نفسه |
| كائن `S` العام الذي تقرأه كل دالة | حالة عامة مشتركة تمنع الاختبار والوضع المتعدد الأجهزة. تُستبدل بسياق يُمرَّر مدخلًا (2.2) |
| الحالة «مكتمل» كقيمة محفوظة | مشتقة من النسبة عند العرض (§3.2) |
| النقاط والنسب والانتظام والسلاسل المحسوبة لحظيًا بلا لقطة | كلها مشتقة، وحفظها بلا تجميد يخلق رقمين متعارضين (§10.13) |

**ما لا يُهمل، وإن كان يبدو زائدًا:** `periods.main_goal_id`، و`periods.is_archived`، و`periods.title`، و`goals.unit_key`، و`actions.unit_key`، و`actions.is_archived`، و`actions.stalled_ack_on`، و`meta.backups`، و`meta.migration`. هذه كلها تُنقل إلى أعمدة أو صفوف كما في (4.3)، لأن §11.2 في 1.14 أثبتها، وحذفها يعني فقد بيانات موجودة عند المستخدم.

---

## 7. المخاطر الخمسة، وتخفيف كل واحدة

### 7.1 فقدان البيانات أثناء النقل أو الترقية

**الخطر:** أسوأ ما يمكن أن يحدث، وأقل ما يستدعيه: ترحيل يكتب نصف صفوف ثم يفشل، أو ترقية مخطط بلا نسخة، أو مستورد يُشغَّل مرتين فيُضاعف السجل.

**التخفيف، أربع طبقات لا واحدة:**
1. الملف المصدَّر من `v11` يُحفظ أبديًا ببصمة SHA-256، ومفتاح `localStorage` لا يُحذف ولا يُكتب فوقه (§11.5، الخطوة ٧).
2. كل ترحيل مخطط في المنتج يحدث مع نسخة خادمية في المعاملة نفسها: إما الاثنان أو لا شيء (§8.1).
3. المستورد داخل معاملة واحدة، وببصمة تكرار تمنع التشغيل الثاني (4.5).
4. اختبار استعادة شهري فعلي: تُستعاد نسخة على بيئة اختبار وتُقارن أعداد الصفوف ومجاميعها، والنتيجة تُسجَّل في `export_snapshots`. اختبار الإنشاء وحده لا يكفي، لأن نسخة لا تُستعاد ليست نسخة.

**ما يُقاس:** صفر فرق في مستويات التحقق الستة (4.6)، وسطر «آخر نسخة» يحمل تاريخًا لا يزيد على ثلاثين يومًا.

### 7.2 انحراف حسابي عن الوثيقة

**الخطر:** أخطر من فقدان البيانات في الأثر، لأن الفقد ظاهر والانحراف صامت. تقرير التقييم وجد في نسخة سابقة رقم انتظام يعرض ١٠٠٪ أمام أيام مفوّتة، ونقاطًا بقاعدة أخرى غير الموثقة. الرقم الذي يطمئن كذبًا هو نقيض وعد «مرآة».

**التخفيف:**
1. كل قاعدة في `lib/calc` دالة نقية، وفي تعليقها رقم القسم، ولها اختبار باسم القسم نفسه يقتبس نص القاعدة. اختبار لا يذكر رقم قسمه يُرفض في المراجعة.
2. لا حساب في مكوّنات الواجهة، بقاعدة ESLint تمنع العمليات على أرقام التطبيق خارج `lib/calc`.
3. الأمثلة الرقمية المحسومة في الوثيقة تُحوَّل إلى اختبارات حرفية: ٦٠٠/٦٣، ٤ مراحل/٢، ٨ ساعات×٢ مع ١٠ مسجّلة، ١١٨٪، معدل بعد سبعة أيام، حصة معدّلة ٥ من ٧.
4. منع صريح لأي سقف: اختبار يبحث عن `Math.min` في مسار النقاط ويفشل إن وُجد.
5. **حراسة النص نفسه:** `doc.test.ts` يقرأ ملف الوثيقة ويتحقق من أن اقتباس كل اختبار موجود حرفيًا في قسمه. فإن غُيّر نص قاعدة في الوثيقة ولم يُقرأ، سقط الاختبار. هذه أول مرة تصير الوثيقة ملفًا يُقرأ في CI، لا وصفًا يُقرأ مرة.
5. مراجعة الفروق المتوقعة (4.6، المستوى الخامس) قبل القياس لا بعده، حتى لا يُفسَّر الفرق بعد رؤيته.

**ما يُقاس:** تغطية ١٠٠٪ لبند في §7 لكل دالة، وصفر استثناءات في قاعدة ESLint.

### 7.3 تعقيد المزامنة

**الخطر:** المزامنة هي المكان الذي تُولد فيه الأرقام المتعارضة. وأسوأ تصميم هو محاولة «حل تعارض القيمة» في دفتر إضافي، أو بناء CRDT بلا حاجة.

**التخفيف:**
1. الشكل نفسه يمنع معظم التعارض: معرّف يُولَّد على الجهاز، ودفتر إضافي، وتماثيل حذف. الإضافة لا تتعارض لأنها وقعت فعلًا (§10.19).
2. التعارض محصور في التصحيح، وله مسار واحد هو `log_correction`، وهي التي تكتب `sync_conflicts`. لا تُترك الواجهة تكتب تصحيحًا بـ`insert` مباشر.
3. الترتيب بوقت الخادم (`server_updated_at`) لا بساعة الجهاز، لأن ساعات الأجهزة تنحرف.
4. ثلاثة سيناريوهات اختبار فقط تُغطي الحالة كلها: إضافتان من جهازين، تصحيحان لليوم نفسه، وفصل شبكة ثم وصل. تُكتب قبل كتابة المحرّك.
5. لا Realtime ولا مزامنة في الخلفية في الإصدار الأول. المزامنة عند الفتح والعودة والكتابة وكل خمس دقائق.

**ما يُقاس:** اختبار الانقطاع يعيد كل الصفوف، وصفر صفوف مفقودة في اختبار الجهازين.

### 7.4 التكلفة

**الخطر:** أن يتحول مشروع شخصي إلى فاتورة شهرية بلا حاجة، أو أن يُقيَّد التصميم بالخوف من الفاتورة.

**التخفيف:**
1. **تقدير الحجم:** مستخدم واحد، ٢٠ فعلًا، صفّان في اليوم لكل فعل، ٣٦٥ يومًا ← نحو ١٥ ألف صف في السنة، أي ميغابايتات لا غيغابايتات. الجداول كلها نصوص وأرقام صغيرة، ولا ملفات ولا صور ولا صوت.
2. لا تخزين ملفات (لا Supabase Storage)، ولا Realtime، ولا Edge Functions تتكرر. تصدير JSON يمر في المتصفح لا في الخادم.
3. الطبقة المجانية في سوبابيس وفيرسل تكفي مستخدمًا واحدًا بفارق كبير. ولا حاجة لأي خطة مدفوعة قبل عشرات المستخدمين.
4. **الأسعار تُقرأ من صفحة سوبابيس وقت التنفيذ لا من هذا الملف**، لأنها تتغير. هذا الملف يثبت الحجم لا السعر.
5. حدّ استهلاك واضح: أي ميزة تحتاج خادمًا دائمًا أو تخزينًا كبيرًا تُرفض أو تُؤجل، لا تُبنى ثم تُقاس.

**ما يُقاس:** حجم القاعدة يبقى تحت ١٠٠ ميغابايت بعد سنة استخدام، وصفر دوال حافة تعمل دوريًا.

### 7.5 تضخّم النطاق

**الخطر:** أن يدخل التطبيق ميزة تُخرجه عن مبدئه، أو أن يتحول إلى تطبيق مهام وإشعارات ومشاركة. كل ميزة من هذه ليست زيادة، بل تغيير هوية (§9، §2.5).

**التخفيف:**
1. قائمة المستبعدات في §9 منقولة إلى قائمة فحص في طلب الدمج، ولا يُدمج طلب يخالفها بندًا.
2. كل مرحلة فيها «ما لا يُبنى فيها» صريحًا، فلا مساحة تفسير.
3. أي طلب جديد يُكتب في `docs/deferred.md` بسبب رفضه، ولا يُنفَّذ في الجلسة نفسها.
4. فحص نصي آلي يرفض كلمات محظورة في ملفات الترجمة، وفحص آخر يرفض وجود قسم مهام أو إشعارات في الشاشات.
5. قاعدة الحسم عند الشك: هل يخدم «ماذا أريد، ماذا فعلت، أين وصلت»؟ إن لا، فليس من المنتج.

**ما يُقاس:** صفر بند من §9 في الكود، وصفر كلمة محظورة في الترجمة.

---

---

## 8. تسلسل الأوامر لـAntigravity

### 8.1 كيف تُستخدم هذه المهام

1. **قبل المهمة الأولى:** ضع في المستودع ملف الوثيقة `docs/spec-ar-v1.14.md` وهذا الملف `docs/antigravity-handoff.md`، و`AGENTS.md` بنص (2.8). Antigravity يقرأ `AGENTS.md` و`.agents/rules/*.md` ويحقنها في كل مهمة، فلا تُعيد شرح المبدأ ولا المحظورات.
2. **مهمة واحدة في كل محادثة.** لا تجمع مهمتين، ولا تطلب «أكمل كل المراحل». كل مهمة تنتهي ببناء ناجح والتزام (commit) باسم واضح.
3. **بعد كل مهمة:** نفّذ أوامر التحقق المذكورة في «يُنجز عندما» بنفسك، ثم ابدأ التالية. المهمة التي لا تمر لا تُترك للتالية.
4. **عند أي تعارض:** الوثيقة تسبق هذا الملف، وهذا الملف يسبق أي اجتهاد. وإن لم يوجد نص، اسأل صاحب المنتج ولا تختر.
5. **لا تُعدّل هجرة نُشرت** ولا ملفًا خارج نطاق المهمة.

### المهمة 1: تأسيس المستودع والقواعد

**الصق هذا:**

```
أنشئ مستودعًا باسم mirror لتطبيق «مرآة» وفق docs/spec-ar-v1.14.md و docs/antigravity-handoff.md و AGENTS.md.

النطاق: التأسيس فقط، بلا ميزة واحدة.
1. Next.js 15 (App Router) + TypeScript صارم + Tailwind. مسار [locale] للغتين ar و en، و next-intl، و dir="rtl" لعربية و"ltr" للإنجليزية، وخط عربي واحد.
2. الهيكل كما في §2.7 من ملف التسليم، بمجلدات فارغة مع index أو README قصير لكل واحدة، ومنها tests/rules و lib/calc بمجموعاته الست.
3. lib/i18n/ar.json و en.json، وفيهما الآن المفاتيح الأساسية فقط (اسم التطبيق، التبويبات الخمسة، أزرار عامة).
4. .agents/rules/: invariants.md (المبدأ والمحظورات)، calculation.md (كل رقم من lib/calc، ولا حساب في مكوّن)، sql.md (RLS على كل جدول، ولا تعديل هجرة نُشرت)، ui.md (لا نموذج فوق نموذج، ولا لون إنذاري، وكل نص من الترجمة).
5. GitHub Actions: typecheck, lint, test, build على كل دفع.
6. ESLint: قاعدة تمنع العمليات الحسابية في app/ و components/ على أرقام التطبيق، وقاعدة تمنع النص العربي أو الإنجليزي الحرفي في المكوّنات.
7. tests/rules/manifest.ts و tests/rules/doc.test.ts: الأول يسرد الأقسام الملزمة، والثاني يقرأ docs/spec-ar-v1.14.md ويستخرج نص كل قسم، ويفشل إن أشار اختبار إلى قسم غير موجود. (الاختبارات نفسها في المهمة 3.)
7. صفحة رئيسية واحدة تعرض اسم التطبيق بالعربية والإنجليزية تبادليًا، لإثبات أن الاتجاه ينقلب.
8. README بخطوات التشغيل، وملف .env.example بمتغيرين فقط.

لا تنشئ جداول، ولا شاشات تطبيق، ولا مزامنة.
يُنجز عندما: npm run typecheck && npm run lint && npm test && npm run build كلها نظيفة، والصفحة تنقلب بين الاتجاهين.
التزم في النهاية برسالة "chore: scaffold mirror app".
```

**المخرجات:** مستودع يبني، وقواعد مكتوبة، وCI يعمل.
**يُنجز عندما:** الأوامر الأربعة نظيفة، و`/ar` و`/en` يعرضان الاتجاهين.
**ممنوع فيها:** أي جدول أو شاشة أو منطق عمل.

### المهمة 2: مخطط سوبابيس والحرّاس وسياسات الصفوف

**الصق هذا:**

```
طبّق مخطط قاعدة البيانات في مشروع سوبابيس.

1. انسخ الملفات الثلاثة كما هي من docs/antigravity-handoff.md، القسم 3.3 و3.4 و3.5، إلى supabase/migrations/ بأسماء 0001_schema.sql و0002_guards.sql و0003_rls.sql. لا تعدّل حرفًا.
2. أضف هجرة 0004 تنشئ مُشغّلًا على auth.users يُدخل صفًا في public.profiles عند أول تسجيل، بقيم افتراضية: locale='ar', timezone='Africa/Cairo', week_start=6. والدالة security definer، وإلا منعته RLS في أول دخول.
3. ولّد الأنواع: npx supabase gen types typescript --local > lib/supabase/types.ts.
4. اكتب اختبار تكامل tests/integration/rls.test.ts بمستخدمين اثنين: يُنشئ صفوفًا للمستخدم أ، ثم يستعلم بحساب المستخدم ب، ويتوقع صفر صفوف في الجداول الثلاثة والعشرين. ويكتب أيضًا اختبارًا يتوقع رفض سجل على فعل لا يملكه المستخدم بخطأ cross_user_reference، ورفض تغيير measure_type بعد أول سجل، ورفض فترة متقاطعة، ورفض فتح فترتَي ربط لفعل واحد.
5. شغّل supabase db reset وتأكد أن الهجرات الأربع تُطبَّق على قاعدة فارغة بلا خطأ، وأن server_updated_at يُضبط بمُشغّل عند كل كتابة، وأن `day_marks.note` يقبل `null` مع أي سبب، فلا قيد يمنع «سبب آخر» بلا ملاحظة.

يُنجز عندما: كل اختبارات التكامل تمر، و db reset نظيف، وعدد الجداول ٢٢.
لا تنشئ شاشات ولا دوال حساب.
التزم برسالة "feat(db): schema, guards, rls".
```

**المخرجات:** قاعدة كاملة بقيودها، وأنواع مولّدة، واختبارات RLS.
**يُنجز عندما:** `supabase db reset` نظيف، واختبارات التكامل كلها خضراء.
**ممنوع فيها:** تعديل السكربتات، أو إضافة جدول غير مذكور.

### المهمة 3: طبقة الحساب النقية

**الصق هذا:**

```
اكتب طبقة الحساب كاملة في lib/calc، بلا React وبلا شبكة وبلا وقت حقيقي (التاريخ واليوم مدخلان).

الواجهة مأخوذة من كائن Calc في النموذج v11، والمجموعات ست كما في §2.2 من ملف التسليم:
- ratio: goal, at, sum, ownSum, sumAt, ownSumAt, remaining, total, period  (§7.2، §7.9، §7.12)
- points: week, target, pct, score, day, deduction  (§7.6، §12.5)
- streak: action, best, habit  (§7.8)
- consistency: value, detail, dayStatus  (§7.7)
- rate: of, days  (§7.5)
- snap: closed, of, targetLive, target, weight, goalTotal, write, onWrite, freeze  (§7.6)
ومعها day-total (§3.4)، و expected-days (§7.6، §10.15)، و stages (§4.3، §10.9)، و negatives (§12.5، §12.6).

قواعد ملزمة:
- كل دالة تأخذ السياق مدخلًا: الصفوف، والأفعال، والحصص، والإعدادات، وتاريخ اليوم. ولا تقرأ حالة عامة.
- نقاط الفعل = الكمية × الوزن بلا سقف، ونسبة الأسبوع قد تتجاوز ١٠٠ ولا تُقصّ.
- الحصة المعدّلة = الأصلية × المتاح ÷ المتوقع، وصفر يستثني الفعل من المقام.
- dayTotal بقاعدة §3.7: تصحيح اليوم يسبق، ثم الإدخالات مع استبدال المصحَّح، والملغى لا يدخل.
- المعدل من أول سجل، ويُخفى قبل سبعة أيام بلا رقم بديل، ويُخفى كليًا من الإعدادات.
- الانتظام لكل فعل ثم متوسط مرجّح بالوزن في آخر ٣٠ يومًا، وتعريفه في سطر صغير تحت العنوان، و«عدد مرات أسبوعيًا» يُقاس بالأسابيع لا بأيام مفترضة.
- السلاسل ثلاث منفصلة ولا تُحوَّل.
- المراحل: المقام = كل المراحل غير المحذوفة، ومنها الملغاة؛ والبسط = المنجزة غير الملغاة. إلغاء مرحلة مكتملة ينقص البسط ويُبقي المقام، فهدف من أربع مراحل أُتمت واحدة وأُلغيت أخرى يعرض ٢٥٪ لا ٣٣٪.
- snap: أسبقية القراءة اللقطة ثم القيمة المؤرخة ثم الحالية، وتجميد الحصة والوزن والنقاط المطلوبة.

اختبارات في tests/rules/، ملف لكل مجموعة، وكل اختبار: اسمه يحمل رقم القسم، ويقتبس نص القاعدة كما هو في الوثيقة داخل ثابت quote، ويؤكد النتيجة برقم.
ألزم الأمثلة الحرفية: ٦٠٠ و٦٣ ← ١١٪؛ ٤ مراحل أُتمت اثنتان ← ٥٠٪؛ حصة معدّلة ٨ ووزن ٢ مع ١٠ مسجّلة ← ٢٠ مقابل ١٦؛ نسبة ١١٨٪ تُعرض كما هي؛ معدل مخفي قبل ٧ أيام؛ تصحيح لا يُجمع مع ما يصحّحه؛ الصف الملغى يبقى في الجدول.
واختبار حارس: لا Math.min في مسار النقاط.
و doc.test.ts: لكل اختبار، اقتباسه موجود حرفيًا في قسمه من docs/spec-ar-v1.14.md؛ وكل قسم في manifest له اختبار؛ واختبار مضاد يثبت أن تغيير كلمة في الوثيقة يُسقط الاختبار.
يُنجز عندما: npm test أخضر، وعدد التأكيدات ≥ ١٢٠، ولا استيراد لـ React في lib/calc، و doc.test.ts يمر.
التزم برسالة "feat(calc): pure calculation layer with doc-reading rule tests".
```

**المخرجات:** طبقة حساب كاملة ومختبرة.
**يُنجز عندما:** كل الأمثلة الحرفية تعطي أرقامها، والتغطية تشمل كل بند في §7.
**ممنوع فيها:** قراءة الوقت من `Date.now()` داخل دالة حسابية، أو استيراد أي مكتبة تواريخ تعتمد على المنطقة الزمنية الجهازية بلا تمريرها.

### المهمة 4: التخزين المحلي والمستودعات

**الصق هذا:**

```
ابنِ طبقة البيانات المحلية.

1. lib/db/schema.ts: مخطط Dexie بكل المخازن في §2.4 من ملف التسليم، وكل مخزن مطابق لجدوله في 0001_schema.sql، بفهارس على updated_at و user_id.
2. lib/db/outbox.ts: طابور صادر، كل كتابة تُحفظ محليًا وتُضاف إليه في المعاملة نفسها (db.transaction).
3. lib/data/repositories/: مستودع لكل كيان، بواجهة موحّدة: list, get, create, update, softDelete. كل كتابة تُولّد uuid v4 على الجهاز وتضع updated_at محليًا وتضيف صفًا في outbox.
4. lib/data/mappers.ts: محوّلات بين صفوف القاعدة ونماذج الواجهة، بلا أي منطق عمل.
5. بذرة تطوير (dev seed) تُنشئ بيانات اختبار واقعية: ٣ أهداف بمقاييس مختلفة، ٦ أفعال، ٣٦ يومًا من السجل، عادتان سلبيتان، فترة واحدة. تُستدعى بأمر واحد فقط.
6. اختبارات: كل كتابة تُنتج صفًا في outbox؛ والحذف ناعم ولا يحذف الصف؛ وإعادة الكتابة على المعرّف نفسه لا تُنشئ صفًا ثانيًا.

يُنجز عندما: npm test أخضر، وفتح التطبيق مرتين يحفظ البيانات، وكل مستودع يعمل بلا شبكة.
لا تبنِ مزامنة ولا مصادقة ولا شاشات.
التزم برسالة "feat(data): dexie stores, repositories, outbox".
```

**المخرجات:** طبقة بيانات محلية جاهزة، مع بذرة اختبار.
**يُنجز عندما:** البيانات تبقى بعد إعادة التحميل، وكل كتابة تُسجَّل في الطابور.
**ممنوع فيها:** منطق حساب، أو كتابة مباشرة إلى سوبابيس.

### المهمة 5: شاشة اليوم

**الصق هذا:**

```
ابنِ شاشة اليوم كاملة وفق §5.1، وهي أهم شاشة في التطبيق.

1. الرأس: التاريخ المحلي بلغة الواجهة، وأسهم اليوم السابق والتالي، ولا انتقال إلى مستقبل.
2. شريط ثلاث خانات مفصولة: سلسلة الأيام، سلسلة الأسابيع، انتظام الدورات (§7.8). الخانة التي لا معنى لها تُخفى ولا تُعرض صفرًا.
3. نقاط الأسبوع مقابل هدفه، وعدد الأفعال المكتملة من المتاح.
4. صف لكل فعل متاح اليوم: الاسم، اسم هدفه، الكمية المستهدفة اليوم، المسجّل، الحالة، الوزن. فتح الصف يعطي زيادة ونقصان وكتابة مباشرة بلا نموذج منفصل.
5. زر تراجع بنص واضح يبقى عشر ثوانٍ، ويعيد الحالة كلها لا الإجمالي وحده (هذا شرط، لأن التراجع الناقص يُنتج رقمين متعارضين في اليوم).
6. قسم «أفعال غير متاحة اليوم» مطويّ بثلاثة أسباب (ليس من أيامه، معطّل، مستثنى)، مع الكمية المسجّلة وزر تسجيل.
7. قسم «سلبيات اليوم»: صف لكل عادة سلبية بزرّي «وقعت» و«لم تقع»، وبعد «وقعت» حقل سبب اختياري. الضغط مرة أخرى يلغي التسجيل.
8. زر «سبب تعطّل» بخياراته الخمسة، و«سبب آخر» يفتح حقل ملاحظة اختياريًا، وحقل «ملاحظة اليوم» بحد ٢٠٠ حرف يظهر مع أي سبب ويُحفظ في day_marks.note (§3.5).
9. الحالات الفارغة بجملة واحدة وزر واحد.

كل الأرقام من lib/calc. كل النصوص من ar.json و en.json. لا لون إنذاري.
اختبارات Playwright: تسجيل بضغطة، تراجع كامل، تصحيح، إلغاء، استثناء فعل، علامة يوم، تبديل لغة، وحالة يوم بلا أفعال.
يُنجز عندما: الاختبارات تمر، ولا تجاوز أفقي من ٣٢٠ إلى ١٢٨٠ في اللغتين.
التزم برسالة "feat(ui): today screen".
```

**المخرجات:** شاشة اليوم كاملة، بالإضافات التي تخص اليوم.
**يُنجز عندما:** التسجيل بضغطة واحدة، والتراجع كامل، واللغتان سليمتان.
**ممنوع فيها:** حساب في المكوّنات، أو نصوص مكتوبة داخل الكود.

### المهمة 6: الأهداف والهدف والفترات والنماذج

**الصق هذا:**

```
ابنِ التنقل بخمسة تبويبات (اليوم، الأهداف، الفترة، العادات، التقدّم) والإعدادات كورقة من الرأس، ثم شاشات الأهداف وفق §5.2 و§5.3، وشاشة الفترة §5.8، وشاشة العادات §5.9، والنماذج كصفحات كاملة لا ألواح منبثقة (§5.10).

1. شاشة الأهداف: بحث، تصفية (الحالة، الفترة، الوحدة)، ترتيب (يدوي، بالموعد، بالنسبة، الأحدث)، مفتاح «المفضلة فقط»، مبدّل «حسب الفترة / الكل»، وقسم مستقل لـ«بلا فترة».
2. شريط تقدم لكل فترة: نسبة مجموع ما أُنجز إلى مجموع الأهداف بالوحدة نفسها، لا متوسط نسب؛ والفترة بوحدات مختلفة تُعرض بأشرطة أهدافها بلا شريط موحّد.
3. بطاقة لكل هدف: الاسم، نوع المقياس، شريط، النسبة، المتبقي، الموعد، النجمة، وحالته الفارغة مستطيل رمادي وسطر واضح.
4. قسم «أفعال بلا هدف» ظاهر دائمًا مع زر «اربطه بهدف»، ولا يظهر الفعل مكررًا بعد ربطه.
5. أقسام مطوية: الموقوفة (بتواريخها وعدد أيام الإيقاف وزر استئناف)، والمؤرشفة، والمتروكة بلا أي كلمة تقييم.
6. شاشة الهدف: الأرقام الأربعة، شريط واحد محايد، الأفعال المرتبطة فقط، الأبناء، قسم المراحل (إضافة، ترتيب بالسحب، إتمام بتاريخ، إلغاء)، آخر عشرة أيام لكل يوم تاريخه وكميته بوحدته، وسطر «أهداف الأبناء: مجموع أهدافهم من هدف الأب» لا مجموع تقدّمهم، أزرار الحالة (إيقاف بسؤال الموعد، أرشفة، ترك)، الملاحظات والروابط، وسجل التغييرات مقروءًا.
7. الربط: قائمة الأهداف المطابقة في المقياس والوحدة فقط، وتاريخ افتراضي اليوم، ومعاينة نصها قبل التأكيد. وفكّ الربط بمعاينة «ستنقص النسبة من كذا إلى كذا».
8. الفترات: إنشاء وتعديل وحذف، ومنع التقاطع برسالة واحدة، وزر «أنشئ أربع فترات للسنة» كخيار لا كخطوة.
9. النماذج: صفحة كاملة لكل نموذج، بخطوات كما في §6، وبلا نموذج فوق نموذج.

يُنجز عندما: الاختبارات تمر، وكل نص من الترجمة، ولا حساب في المكوّنات.
التزم برسالة "feat(ui): goals, goal detail, periods, forms".
```

**المخرجات:** شاشات الأهداف والفترة والنماذج.
**يُنجز عندما:** الربط وفكّه بمعاينة يعملان، والفترة تمنع التقاطع، والنماذج صفحات.
**ممنوع فيها:** أي شاشة مهام، أو شاشة مستقلة للمراحل.

### المهمة 7: التقدّم والعوائق والنتيجة الأسبوعية

**الصق هذا:**

```
ابنِ شاشة التقدّم وفق §5.4 وشاشة العوائق وفق §8.4، ونتيجة الأسبوع وفق §12.5.

1. مبدّل مدى: هذا الأسبوع (افتراضي)، الماضي، آخر أربعة، الفترة الحالية.
2. ثلاثة أقسام مفصولة بترتيب ثابت: النقاط، ثم الانتظام، ثم السلاسل. لا دمج في رقم واحد.
3. النقاط: المكتسبة مقابل الهدف بخانتين عشريتين، وسطر التفكيك «أفعال ٣٤ − سلبيات ٦ = ٢٨ من ٣٦»، وجدول رقمي لآخر ثمانية أسابيع بخمسة أعمدة: الأسبوع، والنقاط قبل الخصم، والهدف، والنسبة، وعدد الأفعال المكتملة. عمود النسبة يقرأ **الصافي** بعد الخصم، وعمود النقاط يقرأ الخام، فيظهر الفرق بينهما في الصف نفسه. والنسب أعداد صحيحة بعلامة ٪.
4. لقطات الأسبوع: تُكتب في week_targets عند أول كتابة في الأسبوع (الحصة الأصلية والمعدّلة والوزن والأيام)، ومعها في week_snapshots الخصم المثبّت وأوزان السلبيات في العمود `negatives`. تُجمَّد عند إغلاقه، وتُقرأ قبل أي حساب حيّ: الأسبوع المغلق يقرأ خصمه من لقطته لا من وزن العادة الحالي. الأسبوع الجاري يُحسب حيًّا.
5. goal_completions: يُسجَّل صف عند كل بلوغ ١٠٠٪ بتاريخه ونسبته، ولا يُحذف إن نزلت النسبة بعدها.
6. الانتظام في آخر ٣٠ يومًا لكل فعل، ثم متوسط مرجّح بالوزن، مع «لا توقع في هذه المدة» عند مقام صفر، وسطر صغير تحت العنوان يعرّف القاعدة. واليوم يُعدّ محقّقًا فقط ببلوغ **حصة اليوم كاملة**، والجزئي لا يُحتسب، وأيام الراحة والمبرَّرة واستثناء الفعل مستثناة.
7. السلاسل الثلاث منفصلة، وأطول سلسلة لكل نوع.
8. سجل الأيام: شبكة شهر بحالات محايدة (مكتمل، جزئي، مبرَّر، راحة، بلا توقع).
9. شاشة العوائق: مبدّل مدى، جدول الأسباب (عدد الأيام، النسبة، عدد الأسابيع، المتوسط، آخر ظهور)، رسم أعمدة بسيط، وصف مستقل لـ«أيام بلا سبب». أرقام فقط، ولا جملة استنتاج واحدة.
10. سلاسل الأيام النظيفة للسلبيات مع تغطية التسجيل.

اختبار صريح: تعديل علامة راحة في أسبوع مغلق لا يغيّر نقاطه.
يُنجز عندما: الاختبار يمر، ونسبة أسبوع ١١٨٪ تُعرض كما هي، وشاشة العوائق بلا جملة استنتاج.
التزم برسالة "feat(ui): progress, weeks, obstacles, negatives result".
```

**المخرجات:** شاشة التقدّم والعوائق والأسابيع المجمّدة.
**يُنجز عندما:** الأسبوع المغلق لا يتغيّر، والمؤشرات الثلاثة مفصولة.
**ممنوع فيها:** أي رقم مدموج، أو متوسط عام، أو جملة تفسير.

### المهمة 8: المصادقة والمزامنة

**الصق هذا:**

```
أضف الحساب والمزامنة وفق §11.3 و§11.4، بلا تغيير في أي شاشة قائمة.

1. مصادقة برابط بريد عبر Supabase Auth، بلا كلمة مرور، وجلسة تبقى ٣٠ يومًا. شاشة حساب في الإعدادات فيها البريد وتسجيل الخروج.
2. ربط الحساب بعد أول تسجيل كبطاقة لا كحجب (§6، الخطوة 5): «بياناتك محفوظة على هذا الجهاز. أنشئ حسابًا…» بزرّي «أنشئ حسابًا» و«لاحقًا». «لاحقًا» تُعيد البطاقة في التشغيل التالي ثم تسكت أسبوعًا.
3. عند أول دخول: رفع البيانات المحلية إلى الحساب في خطوة واحدة، مع شريط تقدم ورسالة نجاح، وبلا فقد صف واحد.
4. محرّك المزامنة في lib/db/sync.ts: دفع الطابور بالترتيب، سحب تزايدي لكل جدول بمؤشر محفوظ، تماثيل حذف، ومعالجة الأخطاء بإعادة محاولة محدودة.
5. التصحيح يمر بـ rpc('log_correction') لا بـ insert مباشر. وسطر التعارض يُعرض في الإعدادات بقيمتيه.
6. مؤشرات: «متزامن»، «بانتظار الاتصال، N تغييرات»، «تعارض حُلّ في تاريخ». وزر «زامن الآن»، وزر «تحميل البيانات من الخادم» لجهاز جديد.
7. اختبارات: جهازان بحساب واحد، وفصل شبكة ثم وصل، وتصحيحان لليوم نفسه من جهازين.

يُنجز عندما: اختبارات الثلاثة تمر، وصفر صفوف مفقودة، وسطر التعارض يظهر مرتين في sync_conflicts.
التزم برسالة "feat(sync): auth, outbox push, incremental pull, conflicts".
```

**المخرجات:** حساب ومزامنة يعملان على جهازين.
**يُنجز عندما:** الكتابة بلا اتصال تُزامن كلها، والتعارض يُعلن ولا يُجمع.
**ممنوع فيها:** مفتاح خدمة في الواجهة، أو Realtime، أو مزامنة في الخلفية.

### المهمة 9: المستورد من النموذج والتحقق

**الصق هذا:**

```
ابنِ مستورد ملف v10/v11 وفق §11.5 (أ) من الوثيقة 1.14 والقسم 4 من ملف التسليم، بكاملهما.

1. lib/import/validate.ts: تحقق من v (١٠ أو ١١)، ومن goals و actions كمصفوفتين، ومن تفرد المعرّفات، ومن وجود كل actionId في rows، ومن صحة التواريخ. أول حقل خطأ يُسمّى بمساره، ولا يُكتب شيء قبله.
2. lib/import/map.ts: جدول المفاتيح في 4.3 بكل صفوفه، مع القواعد الحسّاسة في 4.4: المدة × معامل وحدتها (ساعة ٣٦٠٠، دقيقة ٦٠، وغير ذلك يُرفض ويُذكر)، والمعرّف يُحفظ إن كان uuid وإلا يُولَّد مع خريطة، والتكرار إلى recurrence مع interval_anchor = since، والربط بفترة واحدة بتاريخ محسوب.
3. ما يخصّ v11: notes إلى day_marks.note (وإن وُجدت ملاحظة بلا سبب تُنشأ علامة justified بسبب none)، و«سبب آخر» بملاحظة اختيارية تُنقل إن وُجدت ولا تُخترع إن غابت، وtired إلى fatigue.
4. اللقطات: weekSnaps.actions إلى week_targets (بـ weight_snapshot و required_points و snapshot_at)، و weekSnaps.goals إلى goal_week_snapshots، و weekSnaps.deduction و weekSnaps.negatives إلى week_snapshots. ولقطة بلا الحقلين **تُكمَّل**: يُحسب الخصم من وقائع ذلك الأسبوع بأوزانها المحفوظة، وتُكتب أوزان السلبيات الحيّة، ويُذكر في التقرير أنها حُسبت. والرفض لحالة واحدة فقط: لقطة بتاريخ ليس بداية أسبوع بحسب weekStart.
5. صفحة /import: رفع الملف أو لصق محتواه، ومعاينة بالأعداد، ثم تأكيد، ثم نقل داخل معاملة واحدة بالترتيب في 4.5.
6. بصمة تكرار في export_snapshots: (v، عدد الأفعال، آخر تاريخ سجل). إعادة الترحيل نفسه تُرفض برسالة واحدة.
7. تقرير الترحيل كما في 4.7: ما نُقل بالأعداد، وما أُهمل وبسببه، والفروض التي أُخذت، وما يحتاج مراجعة، ونتيجة التحقق. يُعرض ويُحفظ في docs/migration-report-<date>.md.
8. اختبارات: ملف عيّنة v11 يُنقل، ثم تُقارن الأعداد والمجاميع المتوقعة، ويُتحقق أن مجموع ساعات فعل مدة يساوي sum(quantity)/3600؛ وملف تالف يُرفض؛ وإعادة الترحيل تُرفض.

يُنجز عندما: كل مستويات التحقق الستة في 4.6 تمر على ملف حقيقي، وصفر فرق في الأعداد والمجاميع.
التزم برسالة "feat(import): v10/v11 importer with verification report".
```

**المخرجات:** مستورد كامل مع تقرير تحقق.
**يُنجز عندما:** الملف الحقيقي يُنقل، والأعداد مطابقة، وإعادة التشغيل مرفوضة.
**ممنوع فيها:** الاستيراد من CSV، أو تخمين حقل غير معروف.

### المهمة 10: الإضافات والنسخ والنشر

**الصق هذا:**

```
أغلق النسخة الأولى بالإضافات والنسخ والصقل.

1. المؤقّت وفق §8.2: زر بدء/إيقاف لفعول المدة التي وحدتها ساعة أو دقيقة فقط، عدّاد في الصف وفي شريط أعلى، صف سجل عند الإيقاف بمصدر timer، وجلسة في timer_sessions. مؤقّت واحد يعمل (بدء ثانٍ يسأل سؤالًا واحدًا)، وتأكيد عند تجاوز ٨ ساعات، ومراجعة جلسة تجاوزت ٣ أيام، ونسبة الجلسة إلى يوم بدايتها، وقائمة جلسات ظاهرة قابلة للتعديل والحذف، وفرق واضح بين «عدّلت جلسة» و«صححت إجمالي اليوم».
2. سؤال العادة المتعثّرة وفق §8.3: يظهر سطرًا داخل الصف عند أقل من ٥٠٪ في ثلاثة أسابيع متتالية، بثلاثة أزرار وإغلاق، ومرة واحدة لكل فعل، ويُسجَّل في action_adjustments.
3. النسخ والتصدير: نسخة خادمية قبل كل ترحيل مخطط في المعاملة نفسها؛ تصدير JSON و CSV (بـ BOM، صف لكل سجل وصف لكل لقطة)؛ استيراد متحقق؛ تذكير تصدير داخل الشاشة فقط؛ وسجل export_snapshots.
4. القوالب: حفظ من نموذج الهدف أو الفعل، واستخدام من «من قالب»، وحذف من الإعدادات، بلا مكتبة جاهزة.
5. الصقل: مراجعة RTL/LTR على ٣٢٠ و٣٦٠ و٣٩٠ و٤٣٠ و٧٦٨ و١٢٨٠؛ وصول (تباين، أحجام لمس، أسماء أزرار)؛ أداء (أول رسم مفيد تحت ٢٫٥ ثانية)؛ وكل بند في القسم 9 من ملف التسليم أخضر.
6. النشر على Vercel من الفرع main، وبيئة تجريبية منفصلة، و docs/deferred.md لما رُفض.

يُنجز عندما: قائمة القبول كاملة، وصفر كلمة محظورة في ملفات الترجمة، وصفر نص خارجها.
التزم برسالة "feat: timer, struggling prompt, backups, polish, deploy".
```

**المخرجات:** النسخة الأولى كاملة ومنشورة.
**يُنجز عندما:** القسم 9 كله أخضر، والاستعادة نُفّذت مرة.
**ممنوع فيها:** أي ميزة من §9 من الوثيقة، أو أي بند في (1.4).

---

---

## 9. معايير القبول النهائية

قائمة فحص تُثبت أن النسخة الحقيقية تطابق الوثيقة. كل بند له نتيجة متوقعة مكتوبة، فإن اختلفت النتيجة فهو عيب لا اختلاف رأي. البنود التي تحتمل الأتمتة تُكتب اختبارًا، والباقي يُفحص يدويًا ويُسجَّل في `docs/acceptance.md`.

### 9.1 الحساب

- [ ] نسبة هدف عددي = مجموع السجل داخل فترات الربط ÷ الهدف الكلي، مقرّبة لعدد صحيح، والقيمة الدقيقة محفوظة في الحساب.
- [ ] نسبة ١١٢٪ تُعرض كما هي، ولا سقف في أي مسار.
- [ ] المتبقي لا يُعرض سالبًا، والتجاوز يُذكر نصًّا: «تجاوزت الهدف بمقدار ١٢ صفحة».
- [ ] هدف بلا موعد: يُخفى سطر الوقت المتبقي وسطر المعدل، ويبقى النسبة والمتبقي.
- [ ] المعدل = A ÷ D من أول سجل داخل الربط، ولا يُستبدل بنافذة متحركة.
- [ ] المعدل يُخفى قبل سبعة أيام ويُعرض نصًّا «المعدل يظهر بعد أسبوع من أول سجل · مرّ ٣ أيام» بلا رقم بديل.
- [ ] المعدل عند A=0 يعرض «لا معدل بعد»، وعند R=0 يعرض «اكتمل الهدف».
- [ ] صيغة المعدل قسمة فقط: «بمعدلك الحالي… تُتم ما بقي في… بحلول…»، وبلا كلمة تقييم واحدة.
- [ ] هدف بمراحل بأربع مراحل أُتمت اثنتان يعرض ٥٠٪ لا ١٠٠٪.
- [ ] إلغاء مرحلة يخرجها من البسط ويُبقيها في المقام، نشطة كانت أو مكتملة: أربع مراحل أُتمت واحدة وأُلغيت أخرى ← ٢٥٪ لا ٣٣٪.
- [ ] إلغاء كل المراحل بلا مكتملة يوقف الحساب برسالة «لا مراحل محسوبة» ولا يقسم على صفر.
- [ ] هدف أب هدفه ٦٠٠ وسجل أبناؤه ٦٣ يعرض ١١٪، ومعها «أهداف الأبناء ١٨٠ من ٦٠٠»: السطر يجمع **أهداف** الأبناء لا تقدّمهم.
- [ ] أب بلا أبناء متحدين يعرض «لا أبناء متحدون في الوحدة» لا ٠٪.
- [ ] ابن بوحدة مختلفة لا يدخل نسبة الأب، ويُذكر عدده في سطر واحد.
- [ ] الحصة المعدّلة = الأصلية × المتاح ÷ المتوقع، وتُعرض مع الأصلية: «١٢ ساعة، المعدّلة هذا الأسبوع ٨٫٥٧ (٥ أيام متاحة من ٧)».
- [ ] حصة معدّلة صفر تُخرج الفعل من مقام الأسبوع ولا تكسر سلسلته.
- [ ] نقاط الفعل = الكمية × الوزن بلا سقف، والنقاط المطلوبة = الحصة المعدّلة × الوزن.
- [ ] حصة معدّلة ٨ ووزن ٢ مع تسجيل ١٠ ← ٢٠ نقطة مقابل ١٦ مطلوبة.
- [ ] نسبة أسبوع ١١٨٪ تُعرض كما هي، ولا `Math.min` في مسارها.
- [ ] فعل بوزن صفر يظهر في المقام صفرًا، ولا يؤثر في نسبة الأسبوع، ويبقى أثره في نسبة الهدف.
- [ ] الانتظام = الأيام المحققة ÷ الأيام المتوقعة لكل فعل، ثم متوسط مرجّح بالوزن، واليوم المحقق هو الذي بلغت فيه الكمية حصة اليوم كاملة.
- [ ] فعل «عدد مرات أسبوعيًا» يُقاس بالأسابيع لا بأيام مفترضة.
- [ ] حالة «انتظام ١٠٠٪ وأهداف ٠٪» تُعرض بلا سطر حكم أو تفسير.
- [ ] السلاسل ثلاث منفصلة، ولا تُحوَّل من نوع إلى آخر، وتُعرض في ثلاث خانات لا رقم واحد.
- [ ] نتيجة الأسبوع = max(0, النقاط − أوزان الوقائع)، والمقام لا يتغيّر بالخصم.
- [ ] سطر التفكيك ظاهر: «أفعال ٣٤ − سلبيات ٦ = ٢٨ من ٣٦».
- [ ] العادة السلبية لا تدخل نسبة أي هدف، ولا معدله، ولا انتظام أفعاله، ولا حصة اليوم.
- [ ] تعديل وزن عادة لا يعيد كتابة أسابيع مضت (`weight_applied` محفوظ).
- [ ] تعديل واقعة قديمة يعيد حساب أسبوعها وحده.
- [ ] سلسلة الأيام النظيفة تُعرض مع تغطية التسجيل: «سجّلت قرارك في ١٢ من ١٤ يومًا».
- [ ] الكميات تُحفظ بأربع منازل وتُعرض كما هي، وما عداها (النسبة، النقاط، الحصة المعدّلة، الوزن، المعدل، الانتظام) بمنزلتين، ولا يُقرَّب مجموع يوم إلى منزلتين.
- [ ] الوحدة نص حرّ في الهدف والفعل، والفارغ يصير «مرة»، و`unitKey` يُشتق عند التطابق فقط وقد يكون null، ولا يعتمد أي حساب عليه.
- [ ] شاشة الفعل تعرض وحدة هدفه بجانب الرقم، فلا يُقرأ «١٤» بلا وحدة.
- [ ] لا يُعرض رقم بلا وحدته في أي شاشة: قائمة اليوم، وسطر الهدف، والتقدّم الأسبوعي، واللقطة، وتقرير التصدير (§4.4).
- [ ] نموذج الفعل فيه وسم وحدة الهدف وزر يفتح شاشة الهدف، ووحدة الفعل حقل نص حرّ ٢٤ حرفًا (§5.6).
- [ ] صف الفعل في شاشة اليوم يعرض حصة اليوم المعدّلة لا الحصة الأسبوعية، بخانتين عشريتين، وشريطًا ممتلئًا بلا تقطيع (§5.1).
- [ ] النقاط تُعرض بخانتين عشريتين، وجدول الأسابيع يقرأ النسبة الصافية بعد الخصم لا الخام (§7.13).

### 9.2 الحالات

- [ ] «مكتمل» مشتقة عند ١٠٠٪ أو أكثر، ولا تُحفظ، وتعود مفتوحة إن نزلت النسبة بعد تصحيح.
- [ ] تاريخ البلوغ يُحفظ في `goal_completions` ويبقى بعد النزول.
- [ ] الإيقاف يسأل سؤالًا واحدًا عن تأجيل الموعد، ويُسجَّل الجواب في `goal_changes`.
- [ ] «نعم» يزحزح الموعد بعدد أيام الإيقاف، و«لا» يتركه، وكلاهما يُكتب بقيمتيه.
- [ ] `paused_from` مملوء عند الإيقاف، و`paused_until` يقبل الفراغ.
- [ ] قسم «الموقوفة» يعرض تاريخ البداية، و«بلا نهاية» أو تاريخ النهاية، وعدد أيام الإيقاف، وزر استئناف.
- [ ] الموقوف لا يُعرض في القسم النشط، ولا تُعرض نسبته ولا معدله، وتعود كما هي عند الاستئناف.
- [ ] إيقاف هدف أو أرشفته لا يوقف أفعاله، وتبقى في شاشة اليوم.
- [ ] «متروك» يخرج من العرض النشط، ولا يدخل أي متوسط أو مقارنة، ويُعرض بلا لون مختلف، ويعود نشطًا بضغطة.
- [ ] حذف هدف له سجل ممنوع، والمتاح أرشفة أو ترك.
- [ ] حذف فعل له سجل ممنوع، والمتاح تعطيل.
- [ ] حذف عادة سلبية لها سجل ممنوع، والمتاح أرشفة.
- [ ] تغيير نوع المقياس أو الوحدة بعد أول سجل مرفوض، ويُعرض شرح من سطرين وثلاثة خيارات.
- [ ] تغيير الوحدة بعد وجود أبناء مرفوض.
- [ ] هدف بلا أفعال يعرض ٠٪ و«لم تُضف أفعالًا بعد» وزرًا واحدًا، ولا معدل.
- [ ] الملاحظة اختيارية مع كل سبب ومنها «سبب آخر»، وتُقصّ عند ٢٠٠ حرف، وتُعرض مع علامة اليوم.
- [ ] المؤقّت يظهر لوحدتَي الساعة والدقيقة فقط، ويكتب الكمية بوحدة الفعل (ساعة ÷ ٣٦٠٠٠٠٠، دقيقة ÷ ٦٠٠٠٠)، ولا يظهر لفعل وحدته غير ذلك.

### 9.3 السجل

- [ ] كل زيادة صف مستقل بمعرّفه ووقته، ولا صف مجموع لليوم.
- [ ] كل جلسة مؤقّت صف مستقل بمصدر `timer`.
- [ ] التصحيح صف مستقل بنطاق `row` أو `day` ويشير إلى ما يلغيه في `supersedes`.
- [ ] الإلغاء يضع `voided` ووقته، ولا يحذف الصف.
- [ ] التراجع بعد تسجيل يترك صفًا ملغى، ويعيد الحالة كلها لا الإجمالي وحده.
- [ ] الكمية صفر تُقبل ومعناها «لم أفعل شيئًا»، وتختلف عن غياب الصف.
- [ ] السجل بتاريخ مستقبلي مرفوض برسالة واحدة.
- [ ] السجل بتاريخ قبل إنشاء الهدف مرفوض، وقبل إنشاء الفعل مسموح إن كان الهدف موجودًا.
- [ ] مجموع اليوم يُقرأ بقاعدة واحدة: تصحيح اليوم يسبق، ثم الإدخالات مع استبدال المصحَّح، ولا يُجمع تصحيح مع ما يصحّحه.
- [ ] المرحلة لا تُعلَّم مرتين، والرجوع عن الإكمال يُلغي الصف ولا يحذفه.
- [ ] استثناء فعل ليوم يُخرجه من التوقعات ولا يكسر سلسلته، وينقص حصته المعدّلة، ولا يمسّ بقية أفعال اليوم.
- [ ] استثناء يغطي كل أيام الأسبوع يجعل الحصة صفرًا، ويُخرج الفعل من المقام.
- [ ] استثناء يتقاطع مع يوم راحة يُحسب مرة واحدة، بلا خصم مزدوج.
- [ ] يوم الراحة ويوم المبرَّر لا يكسران السلسلة، ويُستثنيان من الانتظام، ويبقيان في الأيام المنقضية للمعدل.
- [ ] تصحيحان لليوم نفسه من جهازين يُعلنان في `sync_conflicts`، ويُطبَّق الأحدث بوقت الخادم، ولا تُجمع القيمتان.
- [ ] إضافتان لليوم نفسه من جهازين تُجمعان ولا تتعارضان.
- [ ] ترتيب الصفوف عند التعارض بـ`server_updated_at`، وساعة الجهاز لا تُستخدم للحكم بين كتابتين.

### 9.4 اللقطات والأسابيع

- [ ] لقطة تُكتب لكل فعل في أول كتابة في الأسبوع، بالحصة الأصلية والمعدّلة والوزن والأيام.
- [ ] الأسبوع المغلق لا يتغيّر بعد انتهائه، وتعديل علامة راحة قديمة لا يغيّر نقاطه.
- [ ] عرض الأسبوع الماضي يعرض هدفه ونسبته كما كانا، لا كما صارا بعد تعديل حصة أو وزن.
- [ ] أسبقية القراءة: اللقطة، فإن غابت فالقيمة المؤرخة السارية، فإن غابت فالقيمة الحالية.
- [ ] الأسبوع بلا أي سجل يظهر في جدول الأسابيع بهدفه وصفر نقاطه، ولا يُخفى.
- [ ] فعل أُضيف في منتصف الأسبوع يدخل بمقامه الكامل من تاريخ إضافته، ويُذكر تاريخ الإضافة.
- [ ] تغيير التكرار في منتصف الأسبوع لا يغيّر حساب الأسبوع الماضي.
- [ ] لقطة هدف الأسبوع محفوظة في `goal_week_snapshots`، فتعديل الهدف الكلي اليوم لا يغيّر نسبة أسبوع ماضٍ.
- [ ] اللقطة تحمل الخصم المثبّت وأوزان السلبيات في `week_snapshots` (العمود `negatives`)، فتعديل وزن عادة سلبية لا يغيّر أسبوعًا مغلقًا، ويبقى كذلك بعد إعادة تحميل الصفحة.
- [ ] الأسبوع المفتوح وحده يتبع الوزن الحالي للسلبيات.

### 9.5 الاستيراد والتصدير

- [ ] تصدير JSON يُنتج ملفًا كاملًا يُستورد ويُعيد نفس الحالة (تجزئة متساوية).
- [ ] تصدير CSV يحمل BOM، ويفتح في جدول بلا تشويه، وفيه صف لكل سجل وصف لكل لقطة وصف لكل هدف وفعل.
- [ ] استيراد ملف أحدث من التطبيق مرفوض برسالة «الملف من إصدار أحدث».
- [ ] استيراد ملف تالف مرفوض بلا كتابة، ويُسمّى أول حقل ناقص بمساره.
- [ ] استيراد صالح يخيّر بين استبدال ودمج، ويأخذ نسخة قبل أي منهما.
- [ ] ترحيل `v10/v11` يمر بمستويات التحقق الستة، وصفر فرق في الأعداد والمجاميع.
- [ ] المدة تُنقل بالثواني بمعامل وحدتها: ساعة ×٣٦٠٠، دقيقة ×٦٠، وأي وحدة أخرى مع مقياس المدة تُرفض وتُذكر.
- [ ] المعامل يسري على الهدف الكلي والحصة وتاريخها وكمية كل صف ولقطة الأسبوع والقالب وخطوة الإدخال، ولا يسري على الأوزان ولا أعداد المراحل.
- [ ] تحقق المدة بوابة إلزامية: أي فرق، ولو صف واحد، يوقف الاستيراد ويُذكر اسم الفعل وفرقه.
- [ ] صفوف المؤقّت تُنقل بالمعامل نفسه، لأن `11g` يكتبها بوحدة الفعل، والمؤقّت القديم العالق على وحدة أخرى يُعرض صفه قبل التنفيذ.
- [ ] كمية الصف تُنقل بأربع منازل، فلا ينحرف مجموع اليوم عن مجموع النموذج بعد التقريب.
- [ ] الوحدات تُنقل نصًّا، والربط بتاريخه، و`startedAt` و`accumMs` يُحوَّلان من المللي ثانية، و`rows[].at` يُدمج مع تاريخه، و`goals[].deadline` الفارغ يصير null.
- [ ] إعادة الترحيل نفسه مرفوضة ببصمة التكرار.
- [ ] تقرير الترحيل يعرض ما نُقل وما أُهمل وما يحتاج مراجعة.
- [ ] مفتاح `localStorage` القديم لم يُحذف ولم يُكتب فوقه.
- [ ] ملاحظات اليوم تُنقل إلى `day_marks.note`، ويُذكر في التقرير أن CSV لا يحملها فلا تصلح للتحقق منها.
- [ ] «سبب آخر» بلا ملاحظة يُنقل كما هو (الملاحظة اختيارية في 1.14)، ولا تُكتب ملاحظة من عندنا. وملاحظة بلا علامة يوم تُرفض.
- [ ] لقطة أسبوع ناقصة الحقلين تُكمَّل عند الاستيراد: خصمها يُحسب من وقائع أسبوعها بأوزانها المحفوظة، وأوزان السلبيات تُكتب من العادات الحيّة، والتقرير يذكر أي لقطة حُسب خصمها. والرفض الوحيد: لقطة بتاريخ ليس بداية أسبوع.
- [ ] بعد الاستيراد: خصم كل أسبوع مغلق في القاعدة يساوي `deduction` في لقطته بفرق صفر، ووزن كل عادة سلبية في اللقطة يساوي وزنه في `negatives`. أي فرق يوقف الاستيراد ويُسمّى الأسبوع.
- [ ] خصم الأسبوع المغلق يبقى كما هو بعد تعديل وزن العادة وإعادة تحميل الصفحة.

### 9.6 اللغتان

- [ ] كل شاشة تعمل بالعربية والإنجليزية، بلا نص ناقص ولا نص مكتوب خارج ملفات الترجمة.
- [ ] الاتجاه ينقلب كاملًا: التخطيط، والأشرطة، وأسهم التاريخ، وموضع زر الرجوع.
- [ ] الأرقام لاتينية في اللغتين، والتواريخ منسّقة حسب اللغة.
- [ ] لا تجاوز أفقي من ٣٢٠ إلى ١٢٨٠ بكسل في أي شاشة بأي لغة.
- [ ] لا اقتطاع نص في النسخة الإنجليزية على أضيق عرض.
- [ ] صفر كلمة محظورة («متأخر»، «ممتاز»، «على المسار»، «تحتاج أن تزيد») في الملفين.

### 9.7 الوصول والبيانات

- [ ] مستخدم ثانٍ لا يقرأ صفًا واحدًا من بيانات الأول بأي استعلام مباشر إلى سوبابيس، في كل جدول.
- [ ] مُشغّل الملكية يرفض سجلًا على فعل مستخدم آخر.
- [ ] لا مفتاح خدمة في أي كود يصل إلى المتصفح.
- [ ] RLS مُفعَّل على الجداول الثلاثة والعشرين، ولكل واحد سياسة صاحبه.
- [ ] التنقل خمسة تبويبات بالترتيب المحدد، والإعدادات ورقة من الرأس، ولا تبويب سادس.
- [ ] خريطة الأيام بعناوين شهورها: صفر تقاطع وصفر فيض عند ٣٢٠ و٣٦٠ و٣٩٠ و٤٣٠ بكسل، بعرض ٣٢ و٤٦ و٦٤ و٨٠ أسبوعًا.
- [ ] حذف الحساب يمر بتصدير إلزامي ثم حذف متسلسل من `profiles`، بتأكيد كتابي.
- [ ] تغيير البريد يمر بتأكيد من القديم والجديد.

### 9.8 التشغيل

- [ ] `main` ينشر تلقائيًا، والبيئة التجريبية منفصلة بمشروع سوبابيس ثانٍ.
- [ ] CI يمنع الدمج عند فشل `typecheck` أو `lint` أو الاختبارات أو البناء.
- [ ] اختبار استعادة نُفّذ مرة على الأقل، ونتيجته مسجَّلة في `export_snapshots`.
- [ ] أول رسم مفيد تحت ٢٫٥ ثانية على شبكة بطيئة.
- [ ] صفر خطأ في الكونسول في مسار الاستخدام الكامل، في اللغتين.
- [ ] لا شاشة مهام، ولا صندوق مهام، ولا إشعار، ولا ذكاء اصطناعي، ولا مشاركة، ولا تقويم، ولا PDF في الشيفرة.
- [ ] `doc.test.ts` يمر: كل اختبار يقتبس نصه من الوثيقة ويجده فيها، وكل قسم ملزم له اختبار، وتغيير كلمة في الوثيقة يُسقط الاختبار.

---

---

## 10. فروق يجب مطابقتها مع v11

الوثيقة 1.14 ملأت «فروق v11» في §11.5 بجدول من ستة بنود، وأضافت في 1.14 قاعدة الوحدات إلى §11.5 نفسه. وهذا القسم يوسّع ذلك إلى جدول يغطي الترحيل كله، لا فروق `v11` وحدها، ويقارن كل بند بالوثيقة: حيث يتفقان لا تكرار، وحيث يزيد جدولي يُقال إنه زيادة، وحيث يبقى نقص يُقال صراحة.

**ما يتغيّر بهذه الفروق:** جدول المفاتيح (4.3)، وقواعد التحويل (4.4)، وجدول الفروق المتوقعة (4.6)، وأعمدة المخطط (3.3 و3.6). **وما لا يتغيّر:** المعمارية، ولا المراحل، ولا معايير القبول، لأن كل فرق هنا يقع في طبقة النقل وحدها.

| # | البند | ما في `v11` | ما في الوثيقة 1.14 | الأثر | القرار |
| --- | --- | --- | --- | --- | --- |
| ١ | إصدار البيانات والمفتاح | `v = 11`، والمفتاح `mirror-v11`، ويقرأ `mirror-v10` حتى `mirror-v4` و`habits-tracker-v1` | §11.5 تفترض v10 وv11 معًا | لا أثر | المستورد يقبل ١٠ و١١، ويسجّل الإصدار في التقرير |
| ٢ | المدة | تُخزَّن **بوحدة الهدف**: «ساعة» أو «دقيقة»، وخطوة ٠٫٢٥ من الوحدة في الحالتين | §4.2 يوجب الثواني، و§11.5 في 1.14 أوجب المعامل الشرطي (ساعة ×٣٦٠٠، دقيقة ×٦٠، وغير ذلك يُرفض) | نقل بلا معامل صحيح يُفسد كل رقم مدة، بضخم أو صغر ستين مرة | يُطبَّق المعامل الشرطي على الهدف والحصة وتاريخها والسجل ولقطة الأسبوع والقالب وخطوة الإدخال، والتحقق بوابة إلزامية بفرق صفر (4.3، 4.4، 4.6) |
| ٢ب | المؤقّت ووحدته | في `11g` يكتب الكمية **بوحدة الفعل**: ÷ ٣٦٠٠٠٠٠ لساعة، ÷ ٦٠٠٠٠ لدقيقة، ولا يظهر إلا لهما | 1.14 §11.5 («قاعدة المؤقّت في النموذج»): النص نفسه | في `v11` كان يكتب الساعات دائمًا، فصف «دقيقة» كان يُقرأ ستين مرة أصغر | مطابق بلا عمل: يُنقل بالمعامل نفسه كأي إدخال (4.4)، ومؤقّت قديم عالق على وحدة أخرى يُصفّى بالساعات ويُعرض صفه قبل التنفيذ |
| ٢ج | الوحدة | **نص حرّ** يكتبه المستخدم (٢٤ حرفًا)، و`unitKey` مشتق عند التطابق أو null، والفارغ «مرة» | 1.14 §4.2 و§11.5: الوحدة نص حرّ، والكلمة غير المعروفة تُعامل عدًّا لا مدة، وإن ظهرت مع مقياس duration في ملف استيراد تُرفض وتُذكر في التقرير بلا تخمين | هدف مدة بوحدة مثل «حصة» يوجد في ملف قديم ولا معامل له إلى الثواني | مطابق: يُرفض ويُعرض في التقرير قبل التنفيذ ليختار المستخدم وحدة معروفة أو يترك الهدف (4.4) |
| ٢د | دقة التقريب | مسار الكميات **بأربع منازل**، وباقي الحساب بمنزلتين | 1.14 §11.5 («قاعدة الدقة») و§11.2: الكميات `numeric(14,4)` وخطوة الإدخال `numeric(8,4)` | `numeric(14,2)` كان سيقصّ الكمية عند النقل، وينحرف مجموع اليوم | مطابق: `logs.quantity` و`total_target` و`weekly_target` و`original_target` و`adjusted_target` و`required_points` كلها `(14,4)`، و`actions.input_step` `(8,4)`، والمستورد لا يقرّب (4.4) |
| ٢هـ | لقطة الأسبوع والخصم | اللقطة تحمل `deduction` و`negatives{id:{weight}}`، ويُحمَلان في `normalize`. و`11h` يكمل الناقص عند الاستيراد وعند التحميل: `completeSnapDeductionsIn` تحسب الخصم من وقائع ذلك الأسبوع وتكتب أوزان السلبيات | 1.14 §11.2 أثبتت `week_snapshots` بأعمدة `snapshot_at` و`reason` (log/close/test) و`deduction numeric(14,2)` و`negatives jsonb` | بلا النقل أو الإكمال يعيد التطبيق حساب خصم الأسبوع المغلق بوزن العادة الحالي، فيتغيّر تاريخه بأول تعديل وزن | جدول واحد `week_snapshots` بأعمدة الوثيقة، والاستيراد يكمل الناقص ويذكر ما حُسب، والرفض لقطة بتاريخ ليس بداية أسبوع (4.5، 9.5) |
| ٢و | مقام المراحل | الملغاة تخرج من البسط وتبقى في المقام (`goalAllStages` تعدّها، و`goalDoneStages` تستثني `off`) | 1.14 §7.2 ما زالت تقول «النشطة + المكتملة»، والملحق و في 1.14 يسجّلها **فرقًا باقيًا** بين الوثيقة والتطبيق (البند ٦) | هدف من أربع مراحل يُلغى بعضه يعرض نسبة أعلى من حقيقته إن خرجت الملغاة من المقام | الخطة تتبع التطبيق: المقام = كل المراحل غير المحذوفة. واختبار القبول: ٤ مراحل أُتمت واحدة وأُلغيت أخرى ← ٢٥٪. ويُنتظر حسمها في 1.15 |
| ٢ز | ستة فروق عرض وحساب بعد `11c` | سطر «أهداف الأبناء» يجمع أهدافهم لا تقدّمهم؛ وعمود نسبة الأسبوع يقرأ الصافي بعد الخصم؛ والنقاط بخانتين؛ وصف الفعل بحصة اليوم؛ والانتظام لا يعدّ اليوم محقّقًا إلا ببلوغ حصة اليوم كاملة؛ ولا «−٠» ولا شريط مقطّع ولا قائمة بلا بحث | 1.14 أثبتت الستة في §5.1 و§5.4 و§7.6 و§7.7 و§7.9 و§7.13، وسجّلتها في ملحقها (و) بنودًا ١ و٤ و٨ و٩ و١٠ و١١ و١٨ و١٩ | كانت أرقامًا تُقرأ خطأً في المراجعة اليومية، وأخصّها حصة الأسبوع في صف اليوم | لا عمل: مطابقة. تُختبر بندًا بندًا (9.1، 9.4) |
| ٣ | ملاحظات اليوم | `notes{}` خريطة تاريخ ← نص بحد ٢٠٠، مستقلة عن السبب | §3.5 و§11.2 و§11.5 (فروق v11): `day_marks.note` | عمود موجود، لكن لا صف يحملها إن لم يكن لليوم علامة | تُنقل مع صف اليوم نفسه. والملاحظة بلا علامة يوم تُرفض وتُذكر بتاريخها، ولا تُنشأ لها علامة من عندنا |
| ٤ | «سبب آخر» | مضاف إلى `REASONS` في الواجهة، والحفظ لا يشترط ملاحظة | 1.14 §3.5 و§11.5: الملاحظة **اختيارية مع كل سبب**، وأُبطل شرط الملاحظة الذي كان في 1.13 | لا فرق بعد 1.14، ولا صف يُرفض | لا قيد على `day_marks.note`، والمستورد ينقل الصف كما هو ولا يكتب نصًّا من عنده |
| ٥ | `periods.title` و`mainGoalId` و`archived` | ثلاثة حقول يحملها النموذج للفترة | §11.2 في 1.14 أثبتت `periods.note` و`main_goal_id` و`is_archived` | لا فقد | تُنقل كما في (4.3 ب) |
| ٦ | `goals.unitKey` و`actions.unitKey` | قيمة مشتقة من نص الوحدة عند التطابق، أو null | عمود `unit_key` في 1.14 | لا فقد | يُنقل بجانب `unit` ككاش، ولا يُستخدم بديلًا عنه، ويُعاد اشتقاقه من النص عند أي تعديل |
| ٧ | `actions.archived` و`stalledAck` | أرشفة الفعل، وتاريخ إغلاق سؤال التعثّر | `is_archived` و`stalled_ack_on` | لا فقد | يُنقلان كعمودين مستقلين، ولا يُخلط أحدهما بالتعطيل |
| ٨ | لقطة الأسبوع | `{quota, weight}` فقط، بلا أيام متاحة ولا نقاط مطلوبة | `week_targets` فيها `weight_snapshot` و`required_points` والأيام | الأسابيع المنقولة تُحسب بحصة مجمّدة وأيام فارغة، فتظهر معدّلة تساوي الأصلية | `required_points = quota × weight`، والأيام تبقى فارغة، والفرق مكتوب صراحة في (4.6) |
| ٩ | هدف الأسبوع لكل هدف | `weekSnaps[].goals{total}` | جدول `goal_week_snapshots` جديد في 1.14 | نسبة أسبوع قديم كانت تتغيّر بتعديل الهدف الكلي | يُنقل إلى الجدول الجديد، فتصير ثابتة، وهذا تحسين مقصود |
| ١٠ | ملاحظة الاستثناء | الاستثناء بلا حقل ملاحظة | `action_exceptions.note` موجود | الحقل يبقى فارغًا | يُنقل فارغًا ويُذكر في التقرير، ولا يُخترع نص |
| ١١ | أسباب الوقائع السلبية | `tired` | §11.2 يسمّيها `fatigue` | تعارض قيمة | تُحوَّل `tired` إلى `fatigue` عند النقل |
| ١٢ | وزن الواقعة | لا يحفظ وزنًا لحظة التسجيل | `weight_applied` إلزامي | خصم أسبوع قديم يُحسب بالوزن الحالي | يُنقل الوزن الحالي، ويُذكر في التقرير أن الأسابيع السابقة للنقل قد تختلف بعد أول تعديل وزن |
| ١٣ | ترتيب الدفتر ووقت التسجيل | `rows[].n` و`rows[].at` بصيغة `HH:MM` | `logs.seq` و`logged_at` لحظة كاملة | لا فقد | `n` إلى `seq`، و`at` يُدمج مع التاريخ بالتوقيت المحلي، و12:00 عند غيابه |
| ١٤ | بيانات التصدير | `meta.lastExportAt` و`exportReminder` و`migration` و`backups[]` | `profiles.last_export_at` و`export_reminder`، و`export_snapshots.note` | لا فقد | تُنقل كما في (4.3 أ) |
| ١٥ | `deadlineShifted` | غير موجود في النموذج | عمود إلزامي في §3.2 | قد يفقد أثر تأجيل سابق | القيمة `false` إلا إن أثبت `goals[].hist` تأجيلًا، ويُذكر في التقرير |
| ١٦ | سجل تغييرات الهدف | يحفظ تغيير الهدف والموعد والحالة والملاحظة، ولا يحفظ ربط فعل أو فكّه ولا إضافة مرحلة | §5.3 يوجب عرض الربط والمراحل في السجل | تاريخ الربط قبل النقل غير مسجَّل | التطبيق يسجّل كل ذلك من الآن؛ وما قبل النقل لا يُخترع، ويُذكر في التقرير |
| ١٧ | شكل الربط | `goalId` و`goalSince` حقلان مفردان | `action_goal_links` بفترات، والمنتج يفتح ويغلق | النقل ينشئ فترة واحدة مفتوحة | بعد النقل، فكّ الربط وإعادته يُنشئان فترتين، وهذا أوسع من النموذج لا أضيق |
| ١٨ | CSV | عشرون عمودًا، **لم تتغيّر عن v10**، ولا عمود للملاحظات | §8.1 يوجب JSON وCSV | CSV لا يثبت الملاحظات ولا المراحل ولا القوالب | يبقى ورقة تدقيق للأرقام فقط، ويُقال ذلك في التقرير |
| ١٩ | ما أضافه v11 في الواجهة والحساب | `Calc` بمجموعاته، و`progressRange`، و`goalLogTail`، و`goalPctAt`، و`fixEnPlural`، وترتيب المراحل بالسحب، واختبارات قواعد الوثيقة | §5.3 و§5.4 و§7.13 توجبها سلوكًا | لا أثر على المخطط | تُنقل كسلوك: المخطط في (2.2)، ومبدّل المدى وسجل العشرة أيام وفرق النسبة في المرحلة 4، واختبارات الوثيقة في المرحلة 1 |
| ٢٠ | فهرس المرحلة الواحدة | النموذج لا يمنع تعليم مرحلة مرتين في القاعدة لأنه ملف واحد | §11.2 يكتب الشرط `deleted_at is null` | الشرط وحده يمنع إعادة التعليم بعد الرجوع | أُضيف `and voided = false` إلى الشرط، فبقي المعنى وبقي الرجوع ممكنًا (3.6) |

**مطابقة جدول الوثيقة 1.14 بندًا ببند.** جدول §11.5 (فروق v11) فيه ستة بنود: `notes`، وسبب `other`، ومبدّل المدى، وطبقة `Calc`، وسجل العشرة أيام، وترتيب المراحل بالسحب. الستة كلها في جدولي (٣، ٤، ١٩)، ولا يختلف واحد منها في القرار. وقاعدة الوحدات التي أضافتها 1.14 هي البند ٢ عندي بالحرف. وما زاد في جدولي على الوثيقة أحد عشر بندًا، كلها من قراءة الملف لا من اجتهاد: سلوك المؤقّت (٢ب)، وحرّية الوحدة (٢ج)، ودقة التقريب (٢د)، ولقطة الأسبوع وخصمها (٢هـ)، ومقام المراحل (٢و)، وستة فروق عرض وحساب (٢ز)، وCSV الذي لم يتغيّر ولا يحمل الملاحظات، وشكل الربط المفرد، و`deadlineShifted` الغائب، وسجل التغييرات الذي لا يحفظ الربط ولا المراحل، وفهرس المرحلة مع `voided`.

**مطابقة 1.14، والفرق الذي بقي:** 1.14 أثبتت ما كان فرقًا في الستة التي رصدها `11g` (الحصة اليومية، وسطر أهداف الأبناء، والنقاط بخانتين، وجدول آخر ثمانية أسابيع بعمود نسبة صافٍ، والانتظام بشرط الحصة، واللقطة بالخصم وأوزان السلبيات)، وأبطلت شرط الملاحظة مع «سبب آخر»، وأثبتت التبويبات الخمسة، وأضافت `week_snapshots` بأعمدتها. فبقي فرق واحد صريح، وهو نفسه الذي يسجّله ملحق 1.14 (و) بند ٦: مقام المراحل. الوثيقة تُخرج الملغاة من المقام، والتطبيق يُبقيها فيه، والخطة تتبع التطبيق حتى يُحسم النص. ولا تعارض آخر: قاعدة الوحدات في 1.14 §11.5 هي نصّ 4.4 هنا حرفًا.

**ما بقي بلا فرق، ويستحق التنبيه لأنه كان يُظن فرقًا:** نقاط الأسبوع (الكمية × الوزن بلا سقف)، والحصة المعدّلة، والانتظام المرجّح، والمعدل من أول سجل بشرط سبعة أيام، ونسبة الهدف الأب بمقام هدف الأب. هذه كلها في `v11` مطابقة للوثيقة، فلا يُعاد بناؤها بحجة أنها كانت مخالفة في نسخة أقدم.

