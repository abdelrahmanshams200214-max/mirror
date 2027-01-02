# برومبت ومواصفة التنفيذ المقفلة — `Milestone v1.4.5`: حرية الوحدات النصية الحرّة وحرفية التفاعل الموضعي (`Pure Free-Text Custom Units + habits-11h Interaction Craft`)

> **الإصدار المستهدف:** `v1.4.5` (`APP_VERSION = '1.4.5'`, `MIN_NATIVE_VERSION = '1.4.0'` — **تحديث ويب + OTA نقي يصل لأجهزة `v1.4.0/v1.4.1` دون إعادة تثبيت APK**)
> **المرجعية المعمارية:** `ADR-22` (`docs/decisions.md`) ← `ADR-20` / `ADR-21` ← `docs/spec-ar-v1.15.md` ← `AGENTS.md`
> **المسار الحصري:** `i:\Mirror`
> **آلية التنفيذ:** دفعتان صغيرتان متسلسلتان عبر `mirror-executor` (`Gemini Helium XHigh`) ← فحص بصري حي (`browser` / `ui-visual-qa` على `Gemini Helium High`) ← تدقيق مستقل (`mirror-auditor` على `Gemini Neon High`) ← توقّف محلي (`HARD STOP`) قبل أي `git push` أو وسم إطلاق.

---

## 0. مخطط التجربة والتصميم المسبق (`Pre-Code UX Blueprint` — `ui-ux-architect` + `ui-design-craft` + `impeccable Operate`)

1. **نمط المنتج والهدف (`Operate Mode`):** أداة التزام يومية تشغيلية سريعة (الويب + أندرويد)؛ معيار النجاح أن يختفي التصميم خلف المهمة ويسجّل المستخدم أو يعدّل وحدته الحرّة بأقل عدد نقرات دون قوائم مقيدة أو نوافذ متكررة.
2. **التسلسل الهرمي والإجراءات:** إجراء أساسي واحد بارز في النماذج وتفاصيل الفترة (`حفظ` / `+ أضف هدفًا لهذه الفترة`)، مقابل أسلوب هادئ (`quiet-accent`) للأزرار المتكررة (`+ هدف جديد`, `+ فعل جديد`, `احفظ كقالب`, `فك الربط`) وحبوب مقطّعة بلمسة واحدة للخيارات القصيرة.
3. **هيكلة التصفح والرجوع (`IA & Back Stack`):** بقاء التبويبات الخمسة المعتمدة فقط (`اليوم`, `الأهداف`, `الفترة`, `العادات`, `التقدّم`)، بقاء نماذج الهدف والفعل الطويلة كصفحات كاملة (`§5.7` وتفاديًا لاختناق لوحة المفاتيح)، وربط كل ورقة قصيرة (بما فيها `period-delete-sheet`) بمكدّس زر الرجوع `registerBackOverlay(..., 2, ...)` من `v1.4`.
4. **أنماط التفاعل المختارة:**
   - **`SegmentedPills`** (`role="radiogroup"`) بدل `<Select>` للخيارات القصيرة (3–5 خيارات: المقياس، التكرار، أسباب الاستثناء، وحالات الهدف).
   - **`Inline Accordion Expansion`** بخلفية غائرة هادئة (`--card3`) داخل قوائم `اليوم` و`الأهداف` و`العادات` لإتمام المهام الشائعة دون فقدان سياق القائمة.
   - **تجميع سياقي (`Goal-Grouped Habits`)** في `/habits` + **شريط زمني خطي (`Linear Period Timeline`)** في `/periods`.
5. **تغطية الحالات الخمس:** `Loading` (هياكل هادئة)، `Empty` (إرشاد غير حكمي للفترة الفارغة أو الأهداف/العادات الفارغة)، `Error + Retry` (تنبيه `--amber` هادئ)، `Offline/Stale` (أوفلاين أولًا بلا تعطّل)، و`Populated` (كثافة عرض مريحة تظهر 8–12 عنصرًا في شاشة الهاتف).
6. **الاستجابة و`RTL/BiDi` والوصول (`WCAG 2.2 AA`):** إعادة تدفق كاملة من `320px` و`390×844` حتى `1280×800`، خصائص CSS منطقية (`ms-*`, `me-*`, `start-*`, `end-*`), `letter-spacing: 0` للعربية، عزل `<bdi>` لكل وحدة مخصّصة (خاصة الوحدات اللاتينية داخل العربية)، `.num-iso` للأرقام الخالصة فقط، تباين `≥ 4.5:1` فوق `--card3` بالوضعين، أهداف لمس `≥ 44–48px`، وحركة هادئة `150–200ms` تحترم `prefers-reduced-motion`.

> **قاعدة التنفيذ الإلزامية قبل تعديل الواجهات (`impeccable` + `ui-design-craft`):** على `mirror-executor` قراءة `C:\Users\QQ  AA\.gemini\config\skills\impeccable\reference\craft-floor.md` قبل تنفيذ تعديلات JSX/CSS لضمان انضباط التباين والتدفق والانتقالات والوصول.

---

## 1. مصفوفة القرار المرجعي من اللقطات الـ11 (`✅ خذ هذا` مقابل `❌ اترك هذا`)

| المرجع في الصور الـ11 | القرار | التنفيذ المعتمد في `v1.4.5` |
|---|---|---|
| حقل الوحدة النصّي الحرّ + تلميح 24 حرفًا + حبوب المقياس الـ3 (صورة 10–11) | **✅ خذ وطوّر** | إزالة رقائق الوحدات الجاهزة نهائيًا + منع مسح النص عند تبديل المقياس + تنبيه `--amber` لطيف مع زر تحويل لـ`عدد` عند `duration` بوحدة غير زمنية. |
| حبوب التكرار الـ4 وأسباب الاستثناء الـ5 (صورة 2، 3، 6، 9) | **✅ خذ** | مكوّن `SegmentedPills` موحّد (`≥ 44px`) في `goal-form`, `habit-form`, `onboarding-flow`, `habit-row`, `habits-list-view`. |
| التوسيع الموضعي السلس في اليوم (`− [0] +` + استثناء 5 حبوب) ونقطة الحالة الدائرية (صورة 2–3) | **✅ خذ وطوّر** | خلفية غائرة `--card3` + شريط زيادة/نقصان عريض مريح + الحفاظ على المؤقّت وسجل الجلسات وشريط العادة المتعثّرة وبطاقة ملخص `v1.3.5` السليمة. |
| المعاينة الموضعية لبطاقة الهدف: 3 مقاييس + 4 حبوب حالة + `احفظ كقالب` + `فك الربط` (صورة 7) | **✅ خذ بلا أحمر** | توسيع موضعي في `goal-card.tsx` مع أزرار `تعديل` و`التفاصيل الكاملة` (عبر `goalEditHref`/`goalDetailHref`) و`أرشفة` هادئة بدل الحذف الأحمر. |
| تجميع العادات المرتبطة تحت هدفها + التعديل الموضعي `grid-cols-2` ومعادلة النقاط (صورة 6، 9) | **✅ خذ بلا أحمر** | تجميع مرئي هادئ في `habits-list-view.tsx` يحافظ على عدّاد `habits-list > li` وترتيب السحب/الأزرار، وحساب تلميح النقاط في `lib/data/` فقط. |
| الشريط الزمني الأفقي للفترات + حاوية الفترات الشعرية + تفاصيل الفترة الصافية (صورة 1، 5) | **✅ خذ** | شريط زمني خطي في `periods-active-strip` + تفاصيل الفترة (`الهدف الرئيسي` ← `الأهداف تحت الرئيسي` ← `العادات التي تخدمها` ← `+ أضف هدفًا لهذه الفترة`). |
| صف فلاتر الأهداف المدمج (`كل الحالات | كل الفترات | بالموعد`) (صورة 4) | **✅ خذ بلا `<select>` أصلي** | صف مدمج واحد بلا 3 سطور عناوين زائدة فوقه، مع `aria-label` لكل `<Select>` مخصّص مضيء. |
| الإضاءة العلوية الخفيفة في خلفية الداكن (صورة 1، 3، 5) | **✅ خذ بهدوء** | `radial-gradient` علوي فائق الهدوء (`rgba(52,211,153,0.06)`) فوق `--bg: #080c10` دون تعديل قيمة `--bg` المقروءة في `system-bars.ts`. |
| النافذة البيضاء لـ`<select>` الأصلي (صورة 4) | **❌ ممنوع** | الإبقاء الصارم على `components/ui/select.tsx` (تأكيد `locator('select') = 0`). |
| اللون الأحمر `--danger` وأزرار `حذف` الحمراء (صورة 6، 7، 9) | **❌ ممنوع** | التزام قطعي بـ`AGENTS.md`: صفر أحمر، وأرشفة/تعطيل هادئة فقط لمن له سجل. |
| أهداف اللمس المصغّرة `26–32px` (صورة 2، 6) | **❌ ممنوع** | جميع الأزرار والـPills بمساحة لمس فعلية `≥ 44–48px`. |
| حشر نموذج الهدف/الفعل الطويل في Bottom Sheet (صورة 10–11) | **❌ ممنوع** | تبقى نماذج الهدف والفعل صفحات كاملة (`§5.7`)؛ وأي ورقة قصيرة (`period-delete-sheet` إلخ) مربوطة بـ`registerBackOverlay`. |
| تداخل/عكس أرقام BiDi (`100 / 0`, `0 / 338`) وغموض `MM/DD/YYYY` (صورة 2، 3، 7، 8، 11) | **❌ ممنوع** | `<bdi>` و`tabular-nums` ومعاينة نصية مقروءة (`formatLocalDate`) بجانب كل `<input type="date">`. |

---

## 2. القيود والمناطق المحمية (Non-Negotiable Boundaries)

- **ممنوع تعديل هذه الملفات نهائيًا في `v1.4.5`:**
  - الطبقة الأصلية لأندرويد بالكامل: `android/**`, `capacitor.config.ts`, `.github/workflows/android-release.yml` (**شرط بقاء `v1.4.5` تحديثًا هوائيًا نقيًا `OTA-Safe` مع `MIN_NATIVE_VERSION = '1.4.0'`**).
  - طبقة الحساب والبيانات والهجرات: `lib/calc/*`, `lib/db/*`, `supabase/migrations/0001..0006`, `public/sw.js`, `app/manifest.ts`, `next.config.ts`.
  - الوثائق المحمية: `docs/spec-ar-v1.15.md`, `docs/decisions.md`, `docs/antigravity-handoff-v2.6.md`, `docs/legacy-mvp/habits-11h.html`, `HANDOFF_SPEC.md`.
- **صفر عمليات حسابية في `app/` و`components/`:** كل اشتقاق جديد (مثل: معاينة `الهدف الأسبوعي × الوزن`، تجميع عادات الهدف، `العادات التي تخدمها` داخل تفاصيل الفترة، وبطاقة الأفعال المرتبطة بالهدف) يُحسب حصريًا داخل `lib/data/` (`view-models.ts` أو دوال نقية تستند إلى `lib/calc/*`).
- **حفظ عقود `Playwright` (`62/62` + اختبارات جديدة):** الحفاظ على جميع `data-testid` والـ`data-action-name` و`habit-day-total-*` و`periods-active-strip` و`habits-list > li` و`[role="dialog"] = 0` على شريط العادة المتعثّرة و`select = 0`.
- **حظر صارم:** صفر `eslint-disable`، صفر `@ts-ignore`، صفر كلمات حكمية، صفر أحمر تحذيري، صفر `toISOString().slice(0, 10)`، صفر `Math.min` في النقاط أو نسبة الهدف.

---

## 3. خطة التنفيذ المقسّمة إلى دفعتين صغيرتين (`2 Sequential Chunks`)

### الدفعة 1 (`Chunk 1`): حرية الوحدات النصية الحرّة + `SegmentedPills` + معاينات التاريخ العربية + اختبارات الوحدات الحرّة
- **الهدف:** تمكين حرية كتابة أي وحدة قياس (1–24 حرفًا) بلا قيود عبر جميع النماذج والشاشات والتصدير والقوالب، وإطلاق مكوّن الحبوب المقطّعة ومعاينات التواريخ المقروءة.
- **الملفات والمهام الدقيقة:**
  1. **مكوّن الحبوب المقطّعة `components/ui/segmented-pills.tsx` (جديد):**
     - `role="radiogroup"` مع `aria-label`، أزرار `role="radio"` + `aria-checked` + `data-option-value={opt.value}` + `data-testid={`${testId}-${opt.value}`}` (مع دعم `optionTestIdPrefix` اختياري للحفاظ على `goal-measure-{count|duration|stages}` دون تغيير!).
     - أهداف لمس `min-h-[44px]`، دعم أسهم لوحة المفاتيح (`ArrowRight`/`ArrowLeft` مع احترام RTL)، انتقال `transition-colors duration-150`، وتمييز نشط `border-[var(--acc-border)] bg-[var(--acc-soft)] text-[var(--acc-text)] font-medium`.
  2. **مكوّن/مساعد معاينة التاريخ المقروء `components/ui/date-preview-hint.tsx` (جديد خفيف):**
     - يعرض بجانب/تحت أي `<input type="date">` سطر معاينة نصية واضحة عبر `formatLocalDate(value, locale)` (`2 يناير 2027` / `2 January 2027`) بـ `tabular-nums` ليُزيل غموض `MM/DD/YYYY` في كل النماذج (`goal-form`, `habit-form`, `period-form`, `habit-row` استثناءات، `habits-list-view` استثناءات/إيقاف، `stalled-habit-strip`).
  3. **حرية الوحدة الحرّة + الحبوب المقطّعة في النماذج الثلاثة:**
     - `components/goals/goal-form.tsx`:
       * استبدال بطاقات المقياس الـ3 بـ `SegmentedPills` مع الإبقاء التام على `data-testid="goal-measure-{count|duration|stages}"`.
       * **إزالة** بلوك رقائق الوحدات الجاهزة (`L711-733`) بالكامل.
       * إضافة علم `unitTouched` (`useState(mode === 'edit')`) لمنع استبدال/مسح وحدة المستخدم عند تبديل `measureType` (تُملأ افتراضيًا فقط إذا كان الحقل فارغًا أو لم يلمسه المستخدم).
       * تحديث `placeholder` إلى النص المفتوح وإضافة سطر التلميح الهادئ الموحّد (عبر `lib/i18n/{ar,en}.json`).
       * عند `measureType === 'duration'` و`unit` ليست `u_hour` أو `u_minute` (بفحص `deriveUnitKey(unit)`): عرض تنبيه `--amber` لطيف (`customDurationTimerNotice`) + زر نقرة واحدة `تحويل المقياس إلى عدد` (`data-testid="goal-switch-to-count-btn"`).
       * إضافة `DatePreviewHint` بجانب `goal-form-deadline`.
     - `components/habits/habit-form.tsx`:
       * تحويل `habit-form-measure` و`habit-form-recurrence` من `<Select>` إلى `SegmentedPills` (مع `testId="habit-form-measure"` و`testId="habit-form-recurrence"` و`data-option-value`).
       * تطبيق نفس قاعدة `unitTouched` (صفر مسح لما كتبه المستخدم)، ونفس النص المفتوح والتلميح الهادئ، ونفس تنبيه `duration` + زر `تحويل المقياس إلى عدد` (`habit-switch-to-count-btn`) عند كتابة وحدة غير زمنية مع مقياس مدة.
       * إضافة `DatePreviewHint` بجانب `habit-form-interval-anchor`.
     - `components/onboarding/onboarding-flow.tsx`:
       * **إزالة** بلوك رقائق الوحدات الجاهزة الـ5 (`L367-383`) بالكامل.
       * تحويل `onboarding-measure-type` و`onboarding-recurrence` إلى `SegmentedPills`، وتطبيق `unitTouched` + التلميح الهادئ + تنبيه `duration` مع زر التحويل لـ`عدد`.
     - `components/periods/period-form.tsx`: إضافة `DatePreviewHint` بجانب `period-form-starts-on` و`period-form-ends-on`.
  4. **سلامة عرض الوحدات الحرّة وBiDi عبر الشاشات والقوالب:**
     - فحص `components/layout/settings-sheet.tsx` (عرض الوحدة الحرّة داخل قائمة القوالب الشخصية بـ`<bdi>`)، والتأكد من عزل `<bdi>` للوحدة في `goal-card.tsx` و`habit-row.tsx` و`habits-list-view.tsx` و`progress-view.tsx` (`formatQuantityWithUnit` أو مواقع العرض المباشر) حتى لا تنقلب الوحدات اللاتينية أو العربية المخصّصة (`0 من 30 جزء`, `12 km`).
     - إضافة مفاتيح `lib/i18n/ar.json` و`lib/i18n/en.json` بتطابق 100% ولغة غير حكمية تمامًا.
  5. **تحديث مساعد E2E + اختبارات الوحدة والـE2E للوحدات الحرّة:**
     - تحديث `selectCustomOption` في `tests/e2e/helpers.ts` ليتعرف تلقائيًا على `role="radiogroup"` (`SegmentedPills`) وينقر `[data-option-value="..."]` داخله، ويبقي سلوك `[role="listbox"]` كما هو لـ`<Select>` المخصّص.
     - إضافة اختبار وحدة (مثلًا في `tests/unit/free-custom-units.test.ts` أو توسيع اختبار قائم): إنشاء هدف وفعل بوحدات حرّة غير موجودة في `KNOWN_UNIT_ALIASES` مثل `"جزء"` و`"حزب"` و`"ركعة"` و`"pomodoro"`، والتأكد من `unit_key === null`، وحفظها وتعديلها وربطها (`unitsMatch`) وحفظها/تطبيقها كقالب وتصديرها في JSON وCSV حرفيًا دون استبدال.
     - إضافة اختبار E2E جديد (في `tests/e2e/09-v1.3-timer-stalled-templates-csv.spec.ts` أو `10-v1.4.5-free-units-and-craft.spec.ts`): ينشئ هدفًا بوحدة `"جزء"` وفعلًا بوحدة `"بيت"` (غير موجودة/حرّة)، يثبت عدم مسح الوحدة عند تبديل المقياس، يختبر تنبيه `duration` + زر التحويل لـ`عدد`، يسجّل إنجازًا في «اليوم»، ويؤكد ظهور `"جزء"` و`"بيت"` حرفيًا في اليوم والأهداف والعادات والتقدّم وتصدير JSON/CSV.
- **بوابة الدفعة 1 قبل الالتزام المحلي:** `npm run typecheck`, `npm run lint`, `npm run security:check`, `npm test`, وتشغيل الاختبارات المتأثرة في Playwright ← التزام محلي `feat(v1.4.5): chunk 1 — pure free-text custom units, segmented pills & date previews` (`HARD STOP`).

---

### الدفعة 2 (`Chunk 2`): التوسيع الموضعي السلس + تجميع العادات + الشريط الزمني للفترات + فلاتر الأهداف + الإضاءة الهادئة + البوابة الكاملة
- **الهدف:** تطبيق حرفية التفاعل الموضعي المأخوذة من `habits-11h` على الشاشات الأربع (`اليوم`, `الأهداف`, `العادات`, `الفترات`) مع الحفاظ الصارم على صفر حسابات في المكوّنات وصفر أحمر وصفر تغييرات أندرويد أصلية.
- **الملفات والمهام الدقيقة:**
  1. **التوكنات والإضاءة الهادئة (`app/globals.css`):**
     - إضافة `--card3: #0b1016` للداكن و`--card3: #eef2f6` للفاتح (مع ضمان تباين النصوص `--txt`/`--mut`/`--dim` `≥ 4.5:1` فوقها).
     - إضافة لمسة الإضاءة العلوية الفائقة الهدوء في الثيم الداكن على `body`:
       `background-image: radial-gradient(ellipse 80% 38% at 50% -6%, rgba(52, 211, 153, 0.06), transparent 72%);` (مع `background-repeat: no-repeat;` وبقاء `--bg: #080c10` صلبًا كما هو لضمان توافق `lib/platform/system-bars.ts`).
  2. **حسابات العرض النقية في `lib/data/` (`lib/data/view-models.ts` — صفر حسابات في JSX):**
     - إضافة دوال/حقول عرض نقية:
       * `computeWeeklyPointsPreview(weeklyTarget, pointsWeight)` (يستدعي `lib/calc/` أو تقريبًا نقيًا منضبطًا داخل `lib/data/` فقط) لعرض تلميح النقاط في التعديل الموضعي للعادة.
       * `linkedActions` لكل بطاقة هدف في `GoalCardViewModel` (الاسم، الإنجاز بالوحدة، المعرّف لزر `فك الربط`) + سطر المعدل المنسّق.
       * `groupedHabits` في نموذج عرض `/habits` (مجموعات الأفعال المرتبطة حسب الهدف مع عنوان الهدف ونسبته + قائمة الأفعال المستقلة).
       * `servingActions` داخل `PeriodDetailViewModel` (العادات المرتبطة بأهداف الفترة المختارة لعرض قسم «العادات التي تخدمها» في تفاصيل الفترة).
  3. **شاشة `اليوم` (`components/today/habit-row.tsx` + `today-view.tsx`):**
     - إضافة نقطة الحالة الدائرية المصغّرة (`dot`: فارغة / نصف مملوءة جزئيًا / زمردية مكتملة) بجانب عنوان الفعل في صف الفعل المضغوط مع شريط تقدّم شعري وزر `+` (`48×48px`) وعداد واضح (`habit-day-total-*` بترتيب سليم يحفظ اختبارات `02` و`06`).
     - تلميع التوسيع الموضعي (`habit-inline-panel-${id}`) بخلفية `--card3` غائرة هادئة: شريط زيادة/نقصان عريض مريح (`− [ الإنجاز ] +` بأهداف لمس `≥ 48px`) + سطر إجمالي الأسبوع (`X / Y وحدة هذا الأسبوع`) + صندوق «استثناء هذا الفعل» باستخدام **`SegmentedPills` للخمسة أسباب** (`سفر | مرض | انشغال | آخر | بدون سبب`) مع `DatePreviewHint` لتاريخَي البداية والنهاية، مع الإبقاء التام على جلسات المؤقّت وسجل اليوم وشريط العادة المتعثّرة (`[role="dialog"] = 0`).
     - الحفاظ على بطاقة ملخص `v1.3.5` السليمة وشريط الأيام السبعة دون أي كسر BiDi أو دفع لأفعال اليوم لأسفل الشاشة.
  4. **شاشة `الأهداف` (`components/goals/goals-list-view.tsx` + `components/goals/goal-card.tsx`):**
     - دمج صف فلاتر الأهداف (`goals-filter-status`, `goals-filter-period`, `goals-sort-select` و`goals-filter-unit` عند وجود وحدات متعددة) في صف مدمج واحد نظيف تحت البحث **بلا 3 سطور عناوين زائدة فوقها**، مع الحفاظ الصارم على `aria-label` لكل `<Select>` مخصّص وجميع `data-testid` القائمة (خاصة `goals-filter-status` بنص `'النشطة'`/`'Active'`).
     - إضافة **التوسيع الموضعي السلس في `goal-card.tsx`** (زر توسيع موضعي `goal-card-expand-${id}` بجانب بقاء `goal-card-link-${id}` رابطًا مباشرًا لـ`goalDetailHref(locale, id)` حتى لا ينكسر أي اختبار E2E!):
       * عند التوسيع بخلفية `--card3`: المقاييس الثلاثة (`المنجز | المتبقي | الوقت المتبقي`) + سطر المعدل + **حبوب الحالة الأربع** (`نشط | موقوف | متروك | مؤرشف` باستخدام `SegmentedPills`/أزرار `≥ 44px` واستدعاء `GoalPauseSheet` عند اختيار `موقوف`) + زر `احفظ كقالب` الهادئ + قائمة الأفعال المرتبطة مع زر `فك الربط` الزمردي الهادئ + شريط أزرار سفلي: `تعديل` (`goalEditHref`) و`التفاصيل الكاملة` (`goalDetailHref`) و`أرشفة` هادئة (**صفر زر حذف أحمر!**).
  5. **شاشة `العادات` (`components/habits/habits-list-view.tsx`):**
     - تجميع الأفعال المرتبطة بنفس الهدف داخل كتلة واحدة هادئة فوقها رأس الهدف ونسبته (`goalName` + `pct%`)، تليها كتلة العادات المستقلة — مع الحفاظ على بنية `<div data-testid="habits-list">` بحيث تكون عناصر `<li>` داخلها هي صفوف العادات `habits-row-${id}` فقط (يحفظ `04:187` بدقة!) وبقاء السحب وأزرار الترتيب `habits-move-up/down-*` تعمل بسلاسة.
     - ترقية التوسيع الموضعي (`habits-inline-panel-${id}`) بخلفية `--card3`:
       * صف مضغوط `grid-cols-2` يجمع `الهدف الأسبوعي` و`وزن النقاط`.
       * **حبوب التكرار الأربع (`SegmentedPills`)** قابلة للتعديل الموضعي المباشر (مع الحقول الشرطية للأيام/المرات/الفاصل + `DatePreviewHint`).
       * سطر تلميح النقاط الحيّ المحسوب من `lib/data/` («الهدف الأسبوعي: X وحدة · الهدف الأسبوعي بالنقاط = الهدف × الوزن»).
       * استخدام `SegmentedPills` لأسباب الاستثناء الـ5 + `DatePreviewHint` داخل نموذج استثناء العادة، والإبقاء التام على أزرار `تعطيل` / `أرشفة` الهادئة (صفر أحمر تحذيري!).
  6. **شاشة `الفترات` (`components/periods/periods-view.tsx`):**
     - **الشريط الزمني الأفقي الخطي:** تحويل `periods-active-strip` إلى شريط زمني أفقي خطي أنيق يعرض الفترات النشطة جنبًا إلى جنب (تمييز الفترة المختارة/الحالية بالزمردي وشريط علوي رفيع، وبقاء عدد الـ`<button>` داخله مساويًا لعدد الفترات النشطة بالضبط لحفظ `04:46, 146`).
     - عرض قائمة الفترات تحت الشريط داخل حاوية واحدة بخطوط شعرية (`divide-y`) وزر تعديل قلم هادئ (`44×44px` عبر `periodEditHref`).
     - ترتيب بطاقة تفاصيل الفترة المختارة (`period-detail-card`) بالصفاء المرجعي: رأس متمركز بالاسم والتاريخ ← `الهدف الرئيسي` ← `الأهداف تحت الرئيسي` (مع العدد) ← `العادات التي تخدمها` (من `lib/data/view-models.ts` مع العدد) ← زر أساسي عريض واحد `+ أضف هدفًا لهذه الفترة` (يربط إلى `/${locale}/goals/new?periodId=${selected.id}` مع قراءة `periodId` الاختياري في `goal-form.tsx` إن لم يكن مقروءًا بالفعل!).
     - **إصلاح Android Back Stack:** ربط `deleteSheetOpen` في `periods-view.tsx` بـ `registerBackOverlay('period-delete-sheet', 2, () => setDeleteSheetOpen(false))` مع دعم `safe-area-inset-bottom`.
  7. **ترقية الإصدار الهوائي (`v1.4.5`) بدون مساس `android/`:**
     - تحديث `lib/data/constants.ts`: `APP_VERSION = '1.4.5'` مع بقاء `MIN_NATIVE_VERSION = '1.4.0'` كما هو تمامًا.
     - تحديث `package.json` (`"version": "1.4.5"`) و`package-lock.json` (حقل `version` فقط) و`tests/unit/export-import.test.ts` (يفضّل استيراد `APP_VERSION` ديناميكيًا بدل السلسلة الثابتة).
- **البوابة السداسية الكاملة + التحقق المزدوج (`Web + Capacitor OTA`) قبل الالتزام المحلي:**
  1. `npm run typecheck` (`0` أخطاء)
  2. `npm run lint` (`0` أخطاء، `0` تحذيرات، `0` `eslint-disable`)
  3. `npm run security:check` (`0` مخالفات، تطابق i18n 100%)
  4. `npm test` (`100%` نجاح)
  5. `npm run build:capacitor` ← إثبات `WOFF2_COUNT=9`، `0` `sw.js`/`manifest.webmanifest`/`rel="manifest"`، وصفر تعديلات على `android/`
  6. `node scripts/generate-ota-manifest.mjs --dry-run` ← إثبات `version=1.4.5`, `minNativeVersion=1.4.0`
  7. إعادة بناء الويب النظيفة (`Remove-Item -Recurse -Force .next` ثم `npm run build`) ← إثبات `/manifest.webmanifest`
  8. `npx playwright test --workers=2` ← `100%` نجاح (كل الـ`62` السابقة + اختبارات `v1.4.5` الجديدة!) وتأكيد `PORT_3000_FREE`
  9. التحقق من `git diff --name-only` لعدم لمس أي ملف محمي (`android/`, `lib/calc/*`, `lib/db/*`, `supabase/migrations/*`)
  10. التزام محلي فقط: `feat(v1.4.5): chunk 2 — inline accordions, goal-grouped habits, period timeline & OTA 1.4.5` (`HARD STOP` — صفر `git push`).

---

## 4. بوابة ما بعد التنفيذ (قبل أي دفع أو إطلاق `v1.4.5`)
1. تشغيل معاينة إنتاج محلية (`next start`) وجلسة **`ui-visual-qa`** حيّة (`browser` على `Gemini Helium High`) على `390×844` و`1280×800` بالوضعين الداكن والفاتح وباللغتين `AR RTL / EN LTR`:
   - اختبار إنشاء هدف وفعل بوحدات حرّة (`جزء`، `بيت`) وعدم مسحها عند تبديل المقياس، والتحقق من تنبيه `duration` + زر التحويل لـ`عدد`.
   - فحص `SegmentedPills`، التوسيع الموضعي (`--card3`) في اليوم والأهداف والعادات، تجميع العادات، الشريط الزمني للفترات، معاينة التواريخ العربية، فلاتر الأهداف المدمجة، الإضاءة العلوية الخفيفة، تباين `≥ 4.5:1`، أهداف اللمس `≥ 44–48px`، وصفر `<select>` أصلي أو لون أحمر أو أخطاء Console/CSP.
2. إيقاف خادم المعاينة بالكامل (`PORT_3000_FREE`) ← إطلاق **`mirror-auditor`** (`Gemini Neon High`, `STRICT READ-ONLY MODE`) للحصول على **`GO ✅`**.
3. توقّف محلي (`HARD STOP`) وعرض النتائج الكاملة على المستخدم قبل أي `git push` أو نشر `Vercel` أو إطلاق وسم OTA **`v1.4.5`**.
