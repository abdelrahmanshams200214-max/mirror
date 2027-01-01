# قواعد الواجهة والوصول (UI/UX & WCAG 2.2 AA — ADR-08, ADR-10, ADR-13, ADR-18)

1. **نظام المظهر الهادئ الثنائي (`ADR-18`: `dark` / `light` / `system`):**
   - **الوضع الداكن (`html[data-theme="dark"]` — افتراضي):** `--bg: #0a0d11`, `--card: #12171f`, `--card2: #0f141a`, `--line: #1e2631`, `--txt: #e9eff7`, `--mut: #94a1b1`, `--dim: #7b8798` (`4.93:1`), `--acc: #4cc98d` مع `--acc-fg: #0a0d11` (`9.31:1`), `--amber: #d8a94e` مع `--amber-fg: #0a0d11`.
   - **الوضع الفاتح (`html[data-theme="light"]`):** `--bg: #f5f7fa`, `--card: #ffffff`, `--card2: #edf1f6`, `--line: #d4dce6`, `--txt: #111827`, `--mut: #475467`, `--dim: #526071` (`≥ 5.55:1`), `--acc: #18794e` مع `--acc-fg: #ffffff` (`5.41:1`), `--amber: #8a5a00` مع `--amber-fg: #ffffff` (`≥ 5.28:1`).
   - صفر أحمر تحذيري في أي مكوّن وفي كلا الوضعين، وتطبيق المظهر قبل الرسم عبر `public/theme-init.js` بلا `dangerouslySetInnerHTML`.
2. **ثنائية الاتجاه والخصائص المنطقية:**
   - العربية `dir="rtl"` بخط `@fontsource-variable/noto-sans-arabic` (ارتفاع سطر `1.7`)، والإنجليزية `dir="ltr"` بخط `@fontsource-variable/inter` — خطوط محلية مدمجة بلا طلبات خارجية.
   - استخدام الخصائص المنطقية فقط (`ms-*`, `me-*`, `ps-*`, `pe-*`, `text-start`, `text-end`).
   - عزل الأرقام بـ `dir="ltr" tabular-nums unicode-bidi: isolate`.
3. **النقاء والعرض:**
   - صفر عمليات حسابية على بيانات التطبيق داخل `app/` و`components/`.
   - صفر نصوص عربية/إنجليزية حرفية في JSX (باستثناء `app/global-error.tsx` وفق `ADR-13`).
   - لا نموذج منبثق فوق نموذج (`§5.7`)، أهداف لمس `≥ 48×48px`، دعم `prefers-reduced-motion`، وحالات Loading/Empty/Error/Offline صريحة.
