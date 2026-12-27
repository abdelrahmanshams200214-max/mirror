# Components

Reusable presentational UI components are added starting in Milestone v1.0 (Prompt #2).

Rules (enforced by ESLint):
- Zero domain calculations inside `components/` — all numbers come from `lib/calc/`.
- Zero hardcoded Arabic or English copy — all user-facing strings come from `lib/i18n/{ar,en}.json`.
- Logical CSS properties only (`ms-*`, `me-*`, `ps-*`, `pe-*`) for AR RTL / EN LTR parity.
