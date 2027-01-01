# برومبت التنفيذ التقني — Milestone v1.3.5: الهوية البصرية السويسرية الهادئة (`Quiet Minimal Swiss-Obsidian UI/UX Overhaul` — `ADR-20`)

> **الإصدار المستهدف:** `Milestone v1.3.5` (ترقية طبقة العرض وتجربة الاستخدام فقط فوق `v1.3` المكتمل وظيفيًا `c72582c`، وقبل بوابة التدقيق النهائي والإطلاق `v1.3` / تغليف `v1.4 Capacitor APK`)  
> **المنفّذ المعتمد:** `mirror-executor` على **`Gemini Helium (XHigh)`** عبر **دفعتين صغيرتين متسلسلتين (`Chunk 1 → Chunk 2`)**  
> **الفحص البصري المعتمد بعدها:** `browser` (`ui-visual-qa`) على **`Gemini Helium (High)`** بمقارنة مباشرة مع الصور المرجعية الخمس (`390×844` و`1280×800` · داكن وفاتح · `AR RTL / EN LTR`)  
> **المراجع الحاكمة بالأسبقية:** `ADR-20` (مقترح للاعتماد في `docs/decisions.md`) ← `docs/decisions.md` (`ADR-01..ADR-19`) ← `docs/spec-ar-v1.15.md` ← `HANDOFF_SPEC.md` · ومهارات `ui-ux-architect` + `ui-design-craft` + `dashboard-analytics-craft` + `ui-visual-qa`.

---

## 0. الثوابت والمناطق المحمية (Non-Negotiables)
1. **ترقية طبقة العرض وحقول عرض نقية فقط:**
   - **ممنوع تعديل** `lib/calc/*`، `supabase/migrations/*`، `lib/db/*`، `lib/auth/*`، `lib/import/*`، `docs/spec-ar-v1.15.md`، `docs/antigravity-handoff-v2.6.md`، `docs/legacy-mvp/habits-11h.html`.
   - أي قيم عرض جديدة (مثل أعمدة الأيام السبعة في بطاقة «نتيجة الأسبوع» أو شريط أيام الأسبوع السبعة في «اليوم») تُحسب **حصريًا داخل `lib/data/progress-view-models.ts` و`lib/data/view-models.ts`** عبر `lib/calc/*` — **صفر عمليات حسابية في `app/` أو `components/`**.
2. **التبويبات الخمسة فقط (`ADR-10` & `§9`):**
   - تبقى التبويبات الخمسة بالترتيب المعتمد: `اليوم` · `الأهداف` · `الفترة` · `العادات` · `التقدّم` (صورة «المهارات» مرجع أسلوبي فقط — **ممنوع** إضافة تبويب سادس أو «المهارات»).
3. **إتاحة الوصول والتباين الثنائي (`WCAG 2.2 AA ≥ 4.5:1`):**
   - الحفاظ على الثيم الثنائي الكامل (`Quiet Obsidian` الداكن افتراضيًا + `Quiet Paper/Slate` الفاتح النقي) بتباين `≥ 4.5:1` لجميع النصوص (بما فيها `--dim` في ضوء النهار!).
   - بقاء `IBM Plex Sans Arabic` + `Inter` محليًا (`letter-spacing: 0` للعربية)، أيقونات `lucide-react` (`strokeWidth={1.75}` — صفر `<svg>` يدوية)، مكوّن `<Select>` المخصّص المضيء (صفر `<select>` أصلي)، أهداف لمس `≥ 48×48px` بفاصل `≥ 8px`، صفر لون أحمر تحذيري، صفر كلمات حكمية، صفر `eslint-disable`، وصفر نصوص JSX صلبة.
   - سلامة BiDi العربي: `.num-iso` للأرقام/الساعات/النسب الخالصة فقط، و`tabular-nums` للتواريخ والنصوص العربية.
   - **الحفاظ على جميع `data-testid` القائمة** حتى تمر اختبارات `Playwright` (`01..09`) بلا كسر.

---

## 1. مسودة القرار المعماري `ADR-20` — توكنات السكون السويسري (`Quiet Minimal Swiss-Obsidian & Quiet Paper`)

يُحدّث `ADR-20` الطبقة اللونية والظلالية في `ADR-19` نحو سطوح مسطّحة أنيقة وحدود شعرية وانضباط للأخضر الزمردي مع الإبقاء الكامل على `IBM Plex Sans Arabic` و`lucide-react` و`<Select>` المخصّص و`WCAG 2.2 AA ≥ 4.5:1`:

| التوكن | الوضع الداكن (`Quiet Obsidian` — افتراضي) | التباين | الوضع الفاتح (`Quiet Paper/Slate`) | التباين |
| :--- | :--- | :---: | :--- | :---: |
| `--bg` | `#080c10` | أساس | `#f8fafc` | أساس |
| `--card` | `#0e141b` | سطح 1 | `#ffffff` | سطح 1 |
| `--card2` | `#131b24` | سطح 2 | `#f1f5f9` | سطح 2 |
| `--line` | `rgba(255, 255, 255, 0.07)` | حد شعري | `rgba(15, 23, 42, 0.08)` | حد شعري |
| `--line-strong` | `rgba(255, 255, 255, 0.14)` | حد متوسط | `rgba(15, 23, 42, 0.16)` | حد متوسط |
| `--txt` | `#f1f5f9` | `16.7:1` | `#0f172a` | `18.0:1` |
| `--mut` | `#94a3b8` | `7.2:1` | `#475569` | `7.5:1` |
| `--dim` | `#7f91a6` | `5.3:1` فوق `--card2` | `#526071` | `5.8:1` فوق `--card2` |
| `--acc` / `--acc-hover` | `#34d399` / `#10b981` | — | `#10b981` / `#059669` | — |
| `--acc-fg` | `#022c22` | `8.5:1` فوق `--acc` | `#022c22` | `6.08:1` فوق `--acc` |
| `--acc-text` | `#34d399` | `10.4:1` فوق `--card` | `#047857` | `5.4:1` فوق `--card` |
| `--acc-soft` | `rgba(52, 211, 153, 0.10)` | خافت هادئ | `rgba(16, 185, 129, 0.09)` | خافت هادئ |
| `--acc-border` | `rgba(52, 211, 153, 0.28)` | إطار هادئ | `rgba(16, 185, 129, 0.28)` | إطار هادئ |
| `--acc-glow` | `none` | صفر توهّج نيون | `none` | صفر توهّج نيون |
| `--amber` / `--amber-fg` | `#fbbf24` / `#080c10` | `11.5:1` | `#b45309` / `#ffffff` | `5.58:1` |
| `--amber-soft` | `rgba(251, 191, 36, 0.10)` | هادئ | `rgba(245, 158, 11, 0.12)` | هادئ |
| `--glass-bg` | `rgba(8, 12, 16, 0.96)` | بلا تسرّب خلف الشريط | `rgba(248, 250, 252, 0.97)` | بلا تسرّب خلف الشريط |
| `--shadow-card` | `none` | ارتفاع مسطّح بالسطح | `0 1px 2px rgba(15, 23, 42, 0.04)` | ظل تلامس خفيف |
| `theme-color` | `#080c10` | موحّد في `theme-init.js` و`theme-provider.tsx` و`layout.tsx` | `#f8fafc` | موحّد |

---

## 2. مخطط تجربة المستخدم قبل الكود (`ui-ux-architect` + `ui-design-craft` + `dashboard-analytics-craft`)

1. **مبدأ الصندوق الواحد (`Zero Box-in-Box`):** استبدال تكديس البطاقات المتداخلة بحاوية قائمة واحدة مقسّمة بخطوط شعرية (`divide-y divide-[var(--line)]`) في «اليوم» و«العادات» وقوائم المراحل والإعدادات.
2. **انضباط اللون الأخضر (`Quiet Accent Restraint`):** إضافة نمط زر `'quiet-accent'` (`text-[var(--acc-text)]` أو إطار خفيف `bg-[var(--acc-soft)] border-[var(--acc-border)]`) للإجراءات المتكررة (`+ هدف جديد`, `+ فعل جديد`, `من قالب`, `احفظ كقالب`, والفلاتر)، وحصر الزر الزمردي الممتلئ فقط في الإجراء الرئيسي الوحيد في النماذج («حفظ» / «إنشاء»).
3. **شريط سفلي نقي مهيّأ لـ `v1.4 APK`:** إزالة الصندوق والخط المتوهّج من التبويب النشط في شريط الهاتف السفلي؛ الاكتفاء بتلوين الأيقونة والنص بـ`text-[var(--acc-text)]` فوق خلفية `--glass-bg` صافية وخط علوي رفيع `border-t border-[var(--line)]` مع `env(safe-area-inset-bottom)`.
4. **وضوح لوحة البيانات (`dashboard-analytics-craft`):** كل مؤشّر في `التقدّم` يستخدم الشكل الأنسب لبياناته دون تكديس: KPI كبير + 7 أعمدة يومية لنتيجة الأسبوع، مصفوفة خريطة أيام مضغوطة بعناوين شهور حتمية، جدول طباعي نظيف لآخر 8 أسابيع، جدول 3 أعمدة للانتظام، أزواج مفاتيح/قيم لتفكيك النتيجة، وأشرطة أفقية محايدة للأهداف والعوائق.

---

## 3. الدفعة 1 (`Chunk 1`): التوكنات والغلاف + شاشات `التقدّم` وتفاصيل الأسبوع والعوائق

### الملفات المستهدفة:
- Modify: `app/globals.css`, `app/layout.tsx`, `public/theme-init.js`, `components/providers/theme-provider.tsx`
- Modify: `components/ui/card.tsx`, `components/ui/button.tsx`, `components/ui/progress-bar.tsx`, `components/ui/badge.tsx`
- Modify: `components/layout/app-shell.tsx`, `components/today/active-timer-bar.tsx`
- Modify: `lib/data/progress-view-models.ts`
- Modify: `components/progress/progress-view.tsx`, `components/progress/period-heatmap.tsx`, `components/progress/week-detail-view.tsx`, `components/progress/obstacles-view.tsx`
- Modify: `lib/i18n/ar.json`, `lib/i18n/en.json` *(مفاتيح مختصرة لحروف أيام الأسبوع أو تسميات مدمجة فقط إن لزمت، بتطابق 100% وصفر كلمات حكمية)*
- Modify Tests: `tests/unit/progress-view-models.test.ts`

### المتطلبات الدقيقة للدفعة 1:
1. **توكنات `ADR-20` والبدائيات (`globals.css`, `ui/*`, `theme-init.js`, `theme-provider.tsx`, `layout.tsx`):**
   - تطبيق جدول توكنات `ADR-20` أعلاه في الداكن والفاتح وتحديث `theme-color` إلى `#080c10` / `#f8fafc`.
   - `ProgressBar`: تقليل السماكة إلى `h-1.5` (`6px`) مع خيار `size?: 'thin' | 'default'` (`h-1` `4px` للبطاقات والقوائم المضغوطة)، مسار هادئ `bg-[var(--card2)]` بلا حدود سميكة، وتعبئة زمردية صافية `bg-[var(--acc)]` بلا توهّج نيون.
   - `Button`: إضافة `variant="quiet-accent"` (نص زمردي هادئ `text-[var(--acc-text)] font-medium hover:bg-[var(--acc-soft)]`) وتهدئة `primary` (إزالة التوهّج الثقيل مع الإبقاء على `bg-[var(--acc)] text-[var(--acc-fg)]`).
   - `Card`: إزالة الظلال الداكنة الثقيلة والاكتفاء بـ`bg-[var(--card)] border border-[var(--line)]` (مع ظل التلامس الخفيف جدًا في الفاتح).
2. **الغلاف (`AppShell`) ومؤشّر المؤقّت (`ActiveTimerBar`):**
   - شريط الهاتف السفلي (`mobile-bottom-nav`): خلفية `--glass-bg` الصافية، `border-t border-[var(--line)]`، **صفر خلفية صندوقية أو خط علوي متوهّج خلف التبويب النشط** — فقط أيقونة ونص بلون `text-[var(--acc-text)] font-semibold` (مع `min-h-12` و`safe-area-inset-bottom` الجاهز لـ`v1.4 APK`).
   - الشريط الجانبي للحاسوب (`desktop-nav`): التبويب النشط بـ`bg-[var(--acc-soft)] text-[var(--acc-text)] font-semibold` بدل الكتلة الخضراء الصلبة الثقيلة.
   - `ActiveTimerBar`: شريط/كبسولة مضغوطة أنيقة أسفل الرأس مباشرة بخط سفلي شعري ونقطة زمردية هادئة وعدّاد `.num-iso` وزر إيقاف مدمج دون دفع الرأس أو كسر `390×844`.
3. **حساب أعمدة الأيام السبعة النقي (`lib/data/progress-view-models.ts`):**
   - إضافة `heroWeekDayBars: ProgressWeekDayBarVM[]` (`7` عناصر لأيام أسبوع البطاقة البطل بترتيب `weekStart`): `{ date, weekdayIndex, earnedPoints, barHeightPct, isToday, isFuture, hasActivity }` محسوبة عبر `Calc.dayTotal` و`toUserUnits` ووزن الفعل الساري — صفر math في JSX!
   - إضافة اختبار وحدة في `tests/unit/progress-view-models.test.ts` يتحقّق من `heroWeekDayBars` (`7` أيام، نسب `0..100`، اليوم النشط، وأيام صفرية).
4. **شاشة `التقدّم` (مطابقة لروح الصورة المرجعية 1) + `PeriodHeatmap` + `WeekDetailView` + `ObstaclesView`:**
   - **مبدّل المدى `2×2` هادئ على كل المقاسات (`grid grid-cols-2 gap-2`)** (`هذا الأسبوع` · `الأسبوع الماضي` · `آخر أربعة أسابيع` · `الفترة الحالية`) مع الإبقاء على `data-testid="progress-range-${key}"` (وضبط `progress-range-group` ليكون مرئيًا على الجوال والحاسوب بوضوح)؛ وتحته سطر التاريخ النظيف (`26 ديسمبر – 1 يناير`).
   - **بطاقة «نتيجة الأسبوع» البطل:** نسبة كبيرة جريئة (`text-3xl sm:text-4xl font-bold num-iso`) + `X / Y نقطة` (`tabular-nums`) + شريط نحيف (`h-1`) + **شريط أعمدة الأيام السبعة (`س ح ن ث ر خ ج`)** داخل البطاقة (أيام بلا سجل بخط أفقي خافت، وأيام السجل بأعمدة زمردية نظيفة مع تمييز اليوم الحالي).
   - **خريطة الأيام المدمجة (`PeriodHeatmap`):** مساحة مضغوطة أنيقة + سطر الكثافة («أقل ■■■■ أكثر») + حروف أيام الأسبوع الـ7، مع الإبقاء الكامل على عناوين الشهور الحتمية (`ADR-09`) ومعاينة اليوم والفتح المباشر `/today?date=...`.
   - **جدول «آخر ثمانية أسابيع» الطباعي الصافي:** صفوف `divide-y divide-[var(--line)]/60` بلا حدود شبكية أو بطاقات ثقيلة، أعمدة `الأسبوع | نقطة | الهدف | النسبة | أفعال مكتملة`، وأيقونة `Lock` `12px` فقط للأسابيع المجمّدة.
   - **بطاقات الأقسام التالية بنفس الهدوء السويسري:** الانتظام (جدول 3 أعمدة + سطر القاعدة)، تفكيك النتيجة (`نقاط مكتسبة` · `خصم السلبيات` بـ`--amber` · `النتيجة` بـ`--acc-text`) + السلاسل الثلاث المنفصلة + السلاسل النظيفة للسلبيات، نسبة الأهداف خلال المدى (`بداية المدى X% · الآن Y% · الفرق +Z%`)، وقسم العوائق المطويّ ← شاشة العوائق وتفاصيل الأسبوع بنفس لغة الخطوط الشعرية.

### بوابة التحقق والالتزام المحلي للدفعة 1:
- `npm run typecheck` (`0`) · `npm run lint` (`0 / 0`) · `npm run security:check` (`0`) · `npm test` (`100%`)
- التزام محلي فقط: `style(v1.3.5): chunk 1 — quiet obsidian tokens, pure nav shell & swiss progress dashboard`

---

## 4. الدفعة 2 (`Chunk 2`): شاشات `اليوم` و`العادات` و`الأهداف` و`الإعدادات` + البوابة السداسية الكاملة

### الملفات المستهدفة:
- Modify: `lib/data/view-models.ts` (إضافة `weekStripDays` و`weekRangeStartLabel` / `weekRangeEndLabel` / `weekEndsOnLabel` و`todayLoggedCount` / `todayDueCount` و`consistencyPct` في `TodayViewModel` بلا أي math في JSX)
- Modify: `components/today/today-view.tsx`, `components/today/habit-row.tsx`, `components/today/stalled-habit-strip.tsx`, `components/today/timer-sessions-panel.tsx`, `components/today/today-negatives-section.tsx`
- Modify: `components/habits/habits-list-view.tsx`, `components/habits/negative-habits-section.tsx`
- Modify: `components/goals/goals-list-view.tsx`, `components/goals/goal-card.tsx`, `components/goals/goal-detail-view.tsx`, `components/goals/stages-manager.tsx`
- Modify: `components/layout/settings-sheet.tsx`
- Modify: `lib/i18n/ar.json`, `lib/i18n/en.json` *(إن لزم أي مفتاح جديد، بتطابق 100%)*
- Modify Tests: `tests/unit/view-models.test.ts`, `tests/e2e/06-pwa-offline-and-responsive-audit.spec.ts` (تحديث `#080c12` → `#080c10` ليتوافق مع `ADR-20`)، `tests/e2e/08-v1.2-progress-heatmap-negatives.spec.ts` *(فقط إن تطلّب مبدّل المدى `2×2` على الجوال تحديث محدّد الاختبار)*

### المتطلبات الدقيقة للدفعة 2:
1. **شاشة `اليوم` (`TodayView` + `HabitRow` + عناصر `v1.3` — مطابقة لروح الصورة المرجعية 2):**
   - **بطاقة ملخص أسبوعي مدمجة وأنيقة:** نسبة الأسبوع الكبيرة (`num-iso`) + `X من Y نقطة · ينتهي <date>` + شريط نحيف (`h-1`) + 3 خلايا داخلية ناعمة (`bg-[var(--bg)]/55 border border-[var(--line)] rounded-xl`): `سجّلتها اليوم` (`X من Y`) · `الانتظام` (`%`) · خانات السلاسل النشطة فقط (`ADR-08`: إخفاء الفئات غير المستخدمة!).
   - **شريط أيام الأسبوع السبعة التفاعلي (`7-Day Week Strip`):**
     - صف علوي: أسهم `<` / `>` (مع الحفاظ على `data-testid="today-prev-day"` / `today-next-day` أو نقل أسبوع/يوم بوضوح متوافق مع اختبارات E2E!) + نطاق الأسبوع (`26 ديسمبر – 1 يناير`) + زرّي `راحة` و`سبب تعطّل` الهادئين (`data-testid` محفوظة).
     - صف 7 أزرار يومية مضغوطة (`grid-cols-7 gap-1.5`، `س 26` .. `ج 1`): اليوم المختار بإطار زمردي خفيف `bg-[var(--acc-soft)] border-[var(--acc-border)]` ونقطة سفلية `size-1.5 rounded-full bg-[var(--acc)]`؛ الأيام المستقبلية معطّلة بهدوء؛ الضغط على أي يوم متاح يبدّل `selectedDate` فورًا.
   - **حاوية قائمة واحدة لـ «عادات اليوم» (`Card className="p-0 divide-y divide-[var(--line)]"`):**
     - كل صف فعل مضغوط وأنيق بلا صندوق خارجي مستقل: مربع `+` هادئ `48×48px` (`bg-[var(--card2)] border border-[var(--line)] text-[var(--acc-text)]`) يتحوّل بهدوء لـ`bg-[var(--acc-soft)] border-[var(--acc-border)]` مع رقم/علامة الإنجاز عند الاكتمال، بجانبه اسم الفعل + شريط `4px` نحيف + سطر واحد خافت (`وزن X · Y نقطة` / الحصة)، وعلى الطرف الآخر العداد `مسجّل/حصة وحدة` (`tabular-nums`).
     - **توحيد عناصر `v1.3` في نفس اللغة الهادئة:** زر المؤقّت المضغوط `Play`/`Square` + العدّاد الحي، قائمة «الجلسات» مقسّمة بخطوط شعرية، شريط العادة المتعثّرة (`§8.3`) كشريط رفيع هادئ بحد شعري وأزرار نصية/حدود خفيفة بلا أي لون تحذيري، وقسم «سلبيات اليوم» في حاوية موحّدة بخطوط شعرية ونبرة `--amber` عند `وقعت`.
2. **شاشة `العادات` (`HabitsListView` + `NegativeHabitsSection` — مطابقة لروح الصورة المرجعية 3):**
   - حاوية قائمة واحدة بخطوط شعرية (`divide-y divide-[var(--line)]`) مع مقبض/أزرار ترتيب هادئة، اسم العادة بوضوح، وسطر تفاصيل واحد (`هدف X وحدة · Y نقطة لكل وحدة`)، مع فتح الخيارات في مكانها عند النقر — تعرض 8–12 عادة بوضوح على شاشة هاتف واحدة.
   - زرّا `+ فعل جديد` و`من قالب` بـ`variant="quiet-accent"` في رأس الشاشة، ونفس الحاوية الموحّدة لقسم العادات السلبية.
3. **شاشة `الأهداف` والقوالب والإعدادات (`GoalsListView`, `GoalCard`, `GoalDetailView`, `StagesManager`, `SettingsSheet` — مطابقة لروح الصورة المرجعية 4):**
   - شريط بحث مدمج + صف فلاتر مدمج أنيق (`كل الحالات` · `كل الفترات` · `الوحدة/الترتيب` بـ`<Select>` المخصّص) + زر `+ هدف جديد` بـ`variant="quiet-accent"` في سطر عنوان القسم.
   - بطاقة الهدف وتفاصيله: شريط `4px` نحيف، شريط مقاييس ثلاثي هادئ (`المنجز` · `المتبقي` · `الوقت المتبقي`)، حبوب حالة هادئة (`نشط | موقوف | متروك | مؤرشف`)، زر `احفظ كقالب` الهادئ، وقائمة مراحل بخطوط شعرية ناعمة بلا صناديق متداخلة.
   - `SettingsSheet`: تنسيق قسم القوالب الشخصية وتصدير `CSV`/`JSON` وتمرين الاستعادة بنفس الخطوط الشعرية والهدوء البصري.

### البوابة السداسية الكاملة والتوقف المحلي (`HARD STOP`):
1. `npm run typecheck` (`0` أخطاء)
2. `npm run lint` (`0` أخطاء، `0` تحذيرات، `0` `eslint-disable`)
3. `npm run security:check` (`0` مخالفات، تطابق `i18n` `100%`)
4. `npm test` (`100%` نجاح شاملًا الاختبارات الجديدة لـ`heroWeekDayBars` و`weekStripDays`)
5. إعادة بناء نظيفة (`Remove-Item -Recurse -Force .next; npm run build` — `0` أخطاء/تحذيرات)
6. `npm run test:e2e` (`100%` نجاح across `01..09` — كل الـ`62` اختبارًا!)
- التزام محلي فقط: `style(v1.3.5): chunk 2 — unified quiet lists, 7-day today strip, calm goals & settings`
- **توقف محلي تام:** صفر `git push`، صفر لمس لـSupabase الحي، وصفر خوادم عاملة على المنفذ `3000`.

---

## 5. بوابة التحقق البصري المقارن والتدقيق النهائي (بعد Chunk 2 — بالتسلسل لا بالتوازي!)
1. تشغيل خادم الإنتاج النظيف (`127.0.0.1:3000`) ← جلسة **`ui-visual-qa`** عبر `browser` (**`Gemini Helium High`**) على `390×844` و`1280×800` بالوضعين الداكن والفاتح (`AR RTL / EN LTR`) بمقارنة بصرية مباشرة مع الصور الخمس المرفقة (تباين `≥ 4.5:1`، صفر قص عربي، صفر تجاوز أفقي، شريط سفلي بلا صندوق، شريط 7 أيام، أعمدة الأيام الـ7 في التقدّم، حاويات `divide-y` موحّدة) ← **إيقاف الخادم فورًا**.
2. جولة **`mirror-auditor`** النهائية (**`Gemini Neon High`**, وضع قراءة فقط) على كامل `v1.3 + v1.3.5` حتى توقيع **`GO ✅`** (`0 P0 / 0 P1`).
3. توقف محلي (`HARD STOP`) بانتظار موافقة المستخدم للخطوة التالية (`0006` + `git push` + Vercel Launch / أو الانتقال إلى `v1.4 Capacitor APK`).
