# قواعد الواجهة والوصول (UI/UX & WCAG 2.2 AA — ADR-08, ADR-10, ADR-13, ADR-18, ADR-19)

1. **نظام المظهر التقني اللامع الثنائي (`ADR-19`: `dark` / `light` / `system`):**
   - **الوضع الداكن (`html[data-theme="dark"]` — افتراضي):** `--bg: #080c12`, `--card: #101722`, `--card2: #161f2e`, `--line: rgba(148,163,184,0.14)`, `--txt: #f1f5f9`, `--mut: #94a3b8`, `--dim: #7c8da3` (`5.2:1`), `--acc: #34d399` مع `--acc-fg: #022c22` (`10.8:1`), `--acc-text: #34d399`, `--amber: #fbbf24` مع `--amber-fg: #080c12`.
   - **الوضع الفاتح (`html[data-theme="light"]`):** `--bg: #f8fafc`, `--card: #ffffff`, `--card2: #f1f5f9`, `--line: #e2e8f0`, `--txt: #0f172a`, `--mut: #475569`, `--dim: #526071` (`≥ 5.7:1`), `--acc: #10b981` مع `--acc-fg: #022c22` (`6.08:1`), `--acc-text: #047857` (`≥ 5.0:1`), `--amber: #b45309` مع `--amber-fg: #ffffff` (`≥ 5.1:1`).
   - صفر أحمر تحذيري، وتطبيق المظهر قبل الرسم عبر `public/theme-init.js` بلا `dangerouslySetInnerHTML`.
2. **ثنائية الاتجاه والطباعة العربية (`IBM Plex Sans Arabic` + `Inter`):**
   - العربية `dir="rtl"` بخط `@fontsource/ibm-plex-sans-arabic` (`400,500,600,700`، `letter-spacing: 0`، `line-height: 1.7` للنصوص و`1.38` للعناوين)، والإنجليزية `dir="ltr"` بخط `@fontsource-variable/inter` — خطوط محلية مدمجة بلا طلبات خارجية.
   - منع خروج أي نص عربي خارج إطاره عبر `min-w-0` و`break-words` ومساحات تنفّس كافية (`outer padding > inner gap`).
   - استخدام الخصائص المنطقية فقط (`ms-*`, `me-*`, `ps-*`, `pe-*`, `text-start`, `text-end`) وأيقونات `lucide-react` الموحّدة (`strokeWidth={1.75}`).
   - عزل الأرقام الصرفة بـ `.num-iso` (`dir="ltr" tabular-nums unicode-bidi: isolate`) واستخدام `tabular-nums` فقط على الجمل العربية المختلطة.
3. **النقاء والعرض:**
   - صفر عمليات حسابية على بيانات التطبيق داخل `app/` و`components/`.
   - صفر نصوص عربية/إنجليزية حرفية في JSX (باستثناء `app/global-error.tsx` وفق `ADR-13`).
   - لا نموذج منبثق فوق نموذج (`§5.7`)، أهداف لمس `≥ 48×48px`، دعم `prefers-reduced-motion`، وحالات Loading/Empty/Error/Offline صريحة.
