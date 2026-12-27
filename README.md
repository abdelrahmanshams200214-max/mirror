# مرآة — Mirror

تطبيق ويب ثنائي اللغة (العربية RTL / الإنجليزية LTR) يعمل محليًا أولًا (Offline-First) لتتبّع الالتزام بالأهداف والعادات اليومية بمبدأ **«مرآة لا مستشار»**.

## المتطلبات والتشغيل المحلي
- Node.js 22+ / 24+
- تثبيت الحزم النظيف:
  ```bash
  npm ci
  ```
- نسخ ملف المتغيرات العامة (بدون أي مفاتيح سرية):
  ```bash
  cp .env.example .env.local
  ```
- التشغيل التطويري:
  ```bash
  npm run dev
  ```
- أوامر بوابة التحقق:
  ```bash
  npm run typecheck
  npm run lint
  npm test
  npm run security:check
  npm run build
  ```

## الوثائق المرجعية
- القرارات المعمارية: `docs/decisions.md` (`ADR-01` → `ADR-17`)
- المواصفة المرجعية: `docs/spec-ar-v1.15.md`
- وثيقة التسليم والربط: `HANDOFF_SPEC.md`
- دليل النشر وPWA: `docs/DEPLOY.md`
