# البرومبت التقني التنفيذي — Milestone v1.1.5: قفزة التصميم التقني اللامع والطباعة العربية (`ADR-19`)

> **الإصدار:** v1.1.5-LOCKED | **المسار:** `i:\Mirror` | **الموديل التنفيذي:** `Gemini Helium (XHigh)` على 3 دفعات صغيرة متسلسلة (`Chunks A → B → C`)
> **المراجع الملزمة (بالأسبقية — ADR-17):**
> 1. `docs/decisions.md` (`ADR-01..ADR-19` — خاصة **`ADR-19`**)
> 2. `AGENTS.md` و`.agents/rules/ui.md`
> 3. مهارات التصميم: `ui-ux-architect` · `ui-design-craft` · `ui-visual-qa`
> 4. `docs/spec-ar-v1.15.md` (`§1.2`, `§5.1–§5.9`) و`HANDOFF_SPEC.md`

---

## فلسفة الترقية البصرية (`ADR-19`)

- **الهوية:** تطبيق «مرآة – Mirror» بطابع **حديث تقني لامع ومريح** (بروح `Linear` + `Apple Health` + `Vercel`) مع الالتزام المطلق بـ **«مرآة لا مستشار»**: صفر ألوان حمراء تحذيرية، صفر كلمات حكمية، صفر تدرجات بنفسجية/نيون عشوائية، وصفر `box-soup` (لا بطاقات داخل بطاقات بحدود ثقيلة متكررة).
- **أهم 4 مشاكل تُعالج جذريًا في هذه الترقية:**
  1. **خروج النصوص العربية عن إطاراتها:** استبدال `Noto Sans Arabic` بخط **`IBM Plex Sans Arabic`** المدمج محليًا (`400, 500, 600, 700`)، وفرض `letter-spacing: 0` و`line-height: 1.7 / 1.38` و`min-w-0` + `break-words` ومساحات تنفّس أوسع (`outer padding > inner gap`) على كل بطاقة وزر وشارة وتبويب.
  2. **الأخضر الغامق المنطفئ في الثيم الفاتح:** استبدال `#18794e` بأخضر زمردي مشرق ولامع **`#10b981`** (مع `--acc-fg: #022c22` تباين `6.08:1`، و`--acc-text: #047857` للنصوص والأيقونات بتباين `≥ 5.0:1`، وتوهّج ناعم `--acc-glow`)، وفي الداكن **`#34d399`** مع حواف مضاءة شعرية وعمق سطوح متدرّج.
  3. **الأيقونات والبدائيات اليدوية:** توحيد كل الأيقونات في كامل التطبيق بمكتبة **`lucide-react`** (`strokeWidth={1.75}`) وبناء بدائيات `components/ui/*` نظيفة بأسلوب `shadcn/ui` (`cn()` عبر `clsx` + `tailwind-merge`).
  4. **اللمسة التقنية اللامعة المنضبطة (`Magic UI` + `Uiverse`):**
     - `components/ui/shine-border.tsx` (من `Magic UI` — CSS mask نقي بلا `motion/react`!) يُستخدم بتحفّظ راقٍ على الأهداف المكتملة (`100%+`) وبطاقة مسار أول استخدام.
     - `components/ui/theme-toggle.tsx` (مبدّل شمس/قمر متحرك سلس يحترم `prefers-reduced-motion` ويدعم `document.startViewTransition` عند توفره).
     - `components/ui/progress-bar.tsx` (شريط تقدّم سلس بلمعة سطحية خفيفة وحالة فارغة رمادية صلبة واضحة).
     - رءوس وأشرطة تنقل زجاجية ناعمة (`backdrop-blur-xl`) وظلال طبيعية مزدوجة (`ambient + contact`) في الفاتح وإضاءة حافة علوية شعرية في الداكن.

---

## قواعد هندسية لا تُخترق في كل الدفعات (A / B / C)
- **الحفاظ الكامل على كل `data-testid` القائمة!** (لا تحذف ولا تُغيّر أي `data-testid` تعتمد عليه اختبارات Playwright الـ49 الحالية؛ فقط حدّث توكنات الفحص في `tests/e2e/07-v1.1-theme-auth-import.spec.ts` في الدفعة C لتطابق `ADR-19`!).
- **الحراس الأربعة بلا أي `eslint-disable`:**
  1. صفر `/`, `*`, `%`, `**`, `Math.*` داخل `app/` و`components/`.
  2. صفر نصوص عربية/إنجليزية حرفية داخل JSX أو خصائص الوصول (`placeholder`, `title`, `alt`, `label`, `aria-label`, `aria-description`).
  3. صفر كلمات حكمية في `ar.json`/`en.json`، وصفر ألوان حمراء (`text-red-*`, `bg-red-*`, `border-red-*`, `#ef4444`, `#dc2626`).
  4. صفر `dangerouslySetInnerHTML`, `eval`, `new Function`, أو طلبات خطوط خارجية.
- **ممنوع المساس بـ:** `lib/calc/*`, `lib/db/*`, `lib/import/*`, `supabase/migrations/*`, وأي ملف محمي في `docs/`.
- **ممنوع إظهار تبويب `التقدّم`** (يبقى 4 تبويبات مكتملة حتى `v1.2`).
- **التوقف المحلي (`HARD STOP`):** التزامات نظيفة على `main` فقط، بلا `git push`.

---

## تقسيم التنفيذ إلى 3 دفعات صغيرة (`Chunks A → B → C`)

### الدفعة A (`Chunk A`): الحزم، التوكنات، الخط العربي `IBM Plex Sans Arabic`، بدائيات `ui/`، الغلاف `AppShell`، `SettingsSheet`، و`Onboarding`
1. **التبعيات النظيفة (بلا `--legacy-peer-deps`):**
   - تثبيت `@fontsource/ibm-plex-sans-arabic` و`lucide-react` و`clsx` و`tailwind-merge` في `dependencies`، والتحقق من `npm ci` النظيف (إزالة استيراد `@fontsource-variable/noto-sans-arabic` من `app/[locale]/layout.tsx` مع الإبقاء على `@fontsource-variable/inter`).
2. **التوكنات والطباعة ومنع الوميض (`ADR-19`):**
   - تحديث `app/globals.css` بجميع توكنات `ADR-19` للداكن (`#080c12` / `#101722` / `#34d399` / `#022c22` / `#fbbf24`) والفاتح (`#f8fafc` / `#ffffff` / `#10b981` / `#022c22` / `--acc-text: #047857` / `#b45309`)، مع متغيرات الظلال والزجاج (`--shadow-card`, `--shadow-elevated`, `--glass-bg`, `--acc-glow`, `--acc-soft`, `--amber-soft`) و`@keyframes shine` من `Magic UI` مع احترام `prefers-reduced-motion`.
   - فرض `letter-spacing: 0` و`line-height: 1.7` (و`1.38` للعناوين `h1..h3`) على `html[lang="ar"]` و`html[dir="rtl"]`، وإضافة فئة مساعدة `.card-surface` و`.btn-primary-luminous` و`.glass-bar` في `globals.css`.
   - تحديث `app/[locale]/layout.tsx` لاستيراد `@fontsource/ibm-plex-sans-arabic/{400,500,600,700}.css` و`@fontsource-variable/inter` وتحديث `viewport.themeColor` إلى `#080c12`.
   - تحديث `public/theme-init.js` و`lib/theme/theme.ts` لتحديث `theme-color` إلى `#f8fafc` (فاتح) و`#080c12` (داكن).
   - ترقية `CACHE_NAME` في `public/sw.js` إلى `'mirror-shell-v3'`.
3. **طبقة المكوّنات الموحّدة (`lib/utils.ts` + `components/ui/*`):**
   - `lib/utils.ts`: دالة `cn(...inputs: ClassValue[])` باستخدام `clsx` و`tailwind-merge`.
   - `components/ui/button.tsx`: أزرار موحّدة بأسلوب `shadcn/ui` (`primary` بلمعة الزمرد `--acc` + `--acc-fg` + `--acc-glow`، `secondary`، `ghost`، `subtle-amber`) مع `min-h-12` و`min-w-0` و`break-words` وحلقة تركيز `focus-visible:ring-2`.
   - `components/ui/card.tsx`: بطاقة موحّدة بتقنية العمق المزدوج (`--card` + `--shadow-card` + حدود شعرية رقيقة `border-[var(--line)]`) مع `overflow-hidden` و`min-w-0` لمنع خروج أي نص عربي.
   - `components/ui/badge.tsx`: شارات ناعمة ملوّنة بتدرّج `--acc-soft`/`--acc-text` و`--amber-soft`/`--amber` و`--card2`/`--mut` مع `whitespace-normal break-words` عند الحاجة.
   - `components/ui/shine-border.tsx`: مكوّن `ShineBorder` المقتبس من `Magic UI` (CSS mask نقي، `motion-safe:animate-shine`، بلا `motion/react`).
   - `components/ui/theme-toggle.tsx`: مبدّل مظهر متحرك ناعم بأيقونتي `Sun` و`Moon` من `lucide-react` يدعم `document.startViewTransition` عند توفره مع تراجع فوري عند `prefers-reduced-motion`.
   - تحديث `components/ui/progress-bar.tsx` (شريط سلس بلمعة سطحية، حالة فارغة رمادية واضحة)، `empty-state.tsx`، `confirm-dialog.tsx`، `skeleton-blocks.tsx`.
4. **الغلاف التفاعلي (`AppShell`) و`SettingsSheet` و`UndoToast` و`Onboarding`:**
   - استبدال كل أيقونات SVG اليدوية في `app-shell.tsx` و`settings-sheet.tsx` و`onboarding-flow.tsx` بأيقونات **`lucide-react`** الموحّدة (`CheckCircle2`, `Target`, `CalendarRange`, `ListChecks`, `Settings`, `Languages`, `WifiOff`, `Download`, `Upload`, `RefreshCw`, `Globe`, `LogOut`, `Sparkles`, إلخ — `strokeWidth={1.75}`).
   - ترقية `AppShell`: شريط علوي وسفلي زجاجي (`backdrop-blur-xl`), مؤشر تبويب نشط لامع وأنيق في الهاتف وسطح المكتب، مساحات داخلية رحبة تمنع تزاحم الكلمات العربية على `320px–390px`، واستبدال زر المظهر بـ`ThemeToggle`.
   - ترقية `SettingsSheet` و`UndoToast` و`OnboardingFlow`: بطاقات واضحة بـ`outer padding > inner gap` و`ShineBorder` ناعم على بطاقة الخطوة الترحيبية في `Onboarding`، وصفر خروج لنص عربي عن إطاره.
5. **تحقق الدفعة A:** `npm run typecheck; npm run lint; npm run security:check; npm run build` + التزام محلي `feat(v1.1.5-ui): luminous tech tokens, IBM Plex Sans Arabic, lucide/shadcn primitives & shell (ADR-19)`.

### الدفعة B (`Chunk B`): ترقية شاشة اليوم (`Today`) وشاشات الأهداف (`Goals`, `Goal Detail`, `Goal Form`, `Stages`, `Sheets`)
1. **شاشة اليوم (`components/today/*`):**
   - `today-view.tsx`:
     - بطاقة شريط التاريخ بتصميم هوائي متوازن (أسهم `ChevronLeft`/`ChevronRight` من `lucide-react` مع `rtl:rotate-180`، أزرار يوم الراحة وسبب التعطّل متناسقة العرض بلا قصّ أو تزاحم على `320px–390px`).
     - شريط الملخص المضغوط (`today-summary-strip`): شبكة مرنة نظيفة (`grid-cols-2 sm:flex`) ببطاقات ناعمة تعطي القيمة الرقمية الصدارة البصرية (`text-base font-bold`) وتُخفّت التسمية (`text-xs text-[var(--mut)]`)، وصفر تكسّر أو خروج للنص العربي.
     - قائمة أفعال اليوم فوق الطيّة بوضوح تام وهرمية بصرية مريحة.
   - `habit-row.tsx`:
     - زر الإضافة السريع `+step` بارز ولامع (`bg-[var(--acc)] text-[var(--acc-fg)] shadow-[var(--acc-glow)] active:scale-95 transition-all`)، الشارة المكتملة بـ`CheckCircle2` من `lucide-react` و`--acc-soft` + `--acc-text`، وشريط التقدّم السلس، والفتح المضمّن مرتّب دون `box-soup` وبحماية كاملة (`min-w-0 break-words`) لأسماء الأفعال والوحدات الطويلة.
   - `day-mark-sheet.tsx` و`account-prompt-card.tsx`: توحيد الأسلوب الزجاجي والظلال وأيقونات `lucide-react`.
2. **شاشات الأهداف (`components/goals/*`):**
   - `goals-list-view.tsx` و`goal-card.tsx`: شريط أدوات بحث وتصفية أنيق ومتنفس بلا زحام، بطاقات أهداف حديثة بظلال عمق مزدوجة و`ShineBorder` زمردي رقيق عند بلوغ `100%+` (`isCompleted`)، شرائط تقدّم سلسة، أيقونات `Star`, `Plus`, `Link2`, `Pause`, `Archive`, `ChevronDown` من `lucide-react`.
   - `goal-detail-view.tsx`: إبراز **الأرقام الأربعة** في بطاقات KPI حديثة عالية الوضوح (القيمة بارزة أولًا، التسمية خافتة تحتها)، `ShineBorder` خفيف عند الاكتمال، وتنظيم أنيق للأفعال المرتبطة والمراحل المضمّنة وآخر 10 أيام وسجل التغييرات.
   - `stages-manager.tsx`, `goal-form.tsx`, `link-action-sheet.tsx`, `goal-pause-sheet.tsx`: أيقونات `lucide-react` (`ArrowUp`, `ArrowDown`, `Check`, `X`, `GripVertical`) وتنسيق نماذج نظيف (`max-w-2xl`) بلا حقول ممتدة عشوائيًا.
3. **تحقق الدفعة B:** `npm run typecheck; npm run lint; npm run security:check; npm run build` + التزام محلي `feat(v1.1.5-ui): redesign Today and Goals screens with luminous tech hierarchy & crisp RTL`.

### الدفعة C (`Chunk C`): ترقية الفترات (`Periods`) والعادات (`Habits`) و`Auth` و`Import` + اختبار احتواء النصوص العربية + البوابة الكاملة
1. **ترقية الشاشات المتبقية:**
   - `components/periods/periods-view.tsx` و`period-form.tsx`
   - `components/habits/habits-list-view.tsx` و`habit-form.tsx`
   - `components/auth/auth-view.tsx`
   - `components/import/v11-import-view.tsx`
   - جميعها موحّدة ببدائيات `components/ui/*` وأيقونات `lucide-react` وظلال العمق وتنسيق RTL الخالي من أي خروج للنص العربي عن إطاره.
2. **تحديث وتوسيع اختبارات `Playwright` و`Vitest`:**
   - تحديث قيم التوكنات الفاتحة في `tests/e2e/07-v1.1-theme-auth-import.spec.ts` لتطابق `ADR-19` (`--bg: #f8fafc`, `--card: #ffffff`, `--acc: #10b981`, `--acc-fg: #022c22`, `--acc-text: #047857`, `--amber: #b45309`, `--amber-fg: #ffffff`, `metaTheme: #f8fafc`).
   - **إضافة اختبار احتواء النصوص العربية (`RTL Text Containment Audit`)** في `tests/e2e/07-v1.1-theme-auth-import.spec.ts` (الاختبار #50): يفحص عبر `page.evaluate` على `/ar/today`, `/ar/goals`, `/ar/periods`, `/ar/habits`, `/ar/import`, `/ar/auth` بمقاس `320×568` و`390×844` وفي **كلا المظهرين الفاتح والداكن** أن:
     - الخط المحمّل هو `IBM Plex Sans Arabic` (صفر طلبات خطوط خارجية)،
     - `document.documentElement.scrollWidth <= window.innerWidth + 1`،
     - ولا يوجد أي زر أو رابط أو شارة أو بطاقة ظاهرة يتجاوز فيها `el.scrollWidth > el.clientWidth + 2` أو يخرج فيها مستطيلها خارج حدود الشاشة (`rect.left < -1 || rect.right > window.innerWidth + 1`)!
3. **البوابة الكاملة الإلزامية بعد الدفعة C:**
   - `npm run typecheck` (`0`)
   - `npm run lint` (`0` أخطاء، `0` تحذيرات، `0` `eslint-disable`)
   - `npm run security:check` (`0` مخالفات، تطابق `i18n` `100%`)
   - `npm test` (`88/88` نجاح `100%`)
   - `npm run build` (`0` تحذيرات)
   - `npm run test:e2e` (**`50/50`** اختبار Playwright إنتاجي ناجح شاملًا `PWA Offline Reload` على `mirror-shell-v3` واختبار احتواء النصوص العربية في الفاتح والداكن!)
   - تحديث `HANDOFF_SPEC.md` القسم 7 + التزام محلي نظيف (`HARD STOP` بلا `git push`).
