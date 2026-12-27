# قواعد الواجهة والوصول (UI/UX & WCAG 2.2 AA — ADR-08, ADR-10, ADR-13)

1. **الثيم الداكن الهادئ:**
   - `--bg: #0a0d11`, `--card: #12171f`, `--card2: #0f141a`, `--line: #1e2631`, `--txt: #e9eff7`, `--mut: #94a1b1`, `--dim: #7b8798` (تباين ≥ 4.9:1).
   - `--acc: #4cc98d` مع `--acc-fg: #0a0d11` (تباين ~9.3:1)، و`--amber: #d8a94e` مع `--amber-fg: #0a0d11`.
   - صفر أحمر تحذيري في أي مكوّن.
2. **ثنائية الاتجاه والخصائص المنطقية:**
   - العربية `dir="rtl"` بخط `@fontsource-variable/noto-sans-arabic` (ارتفاع سطر `1.7`)، والإنجليزية `dir="ltr"` بخط `@fontsource-variable/inter` — خطوط محلية مدمجة بلا طلبات خارجية.
   - استخدام الخصائص المنطقية فقط (`ms-*`, `me-*`, `ps-*`, `pe-*`, `text-start`, `text-end`).
   - عزل الأرقام بـ `dir="ltr" tabular-nums unicode-bidi: isolate`.
3. **النقاء والعرض:**
   - صفر عمليات حسابية على بيانات التطبيق داخل `app/` و`components/`.
   - صفر نصوص عربية/إنجليزية حرفية في JSX (باستثناء `app/global-error.tsx` وفق `ADR-13`).
   - لا نموذج منبثق فوق نموذج (`§5.7`)، أهداف لمس `≥ 48×48px`، دعم `prefers-reduced-motion`، وحالات Loading/Empty/Error/Offline صريحة.
