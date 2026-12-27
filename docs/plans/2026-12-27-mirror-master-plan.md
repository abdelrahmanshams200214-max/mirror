# Mirror («مرآة») — Master Implementation Plan

> **Operating Model:** Architecture & Prompt Authority owns planning, ADRs, and phase-by-phase Technical Build Prompts. Executor Chat implements one phase at a time, runs the Hard Verification Gate, and halts for review before advancing.

**Goal:** Transform the offline single-file prototype (`docs/legacy-mvp/habits-11h.html`) into a production-grade, bilingual (AR RTL / EN LTR), offline-first, Supabase-synced Goal & Habit Commitment Web Application («مرآة – Mirror») strictly obeying `docs/spec-ar-v1.15.md` and `docs/decisions.md`.

**Architecture:** Three strictly isolated layers — Pure Calculation Engine (`lib/calc` with zero React/DOM/network/wall-clock dependencies), Offline-First Local Data & Sync Engine (`lib/db` Dexie + Outbox + `sync_seq` delta pull + atomic Postgres RPCs), and Thin Bilingual Presentation Layer (`app/[locale]` + `components/`). Delivered via Methodology A (complete database & math foundation once, then 4 complete shippable milestones `v1.0 → v1.3` with zero half-baked visible tabs).

**Tech Stack:** Next.js `^16` (16.5.x App Router, `proxy.ts`) · React `^19` · TypeScript (strict) · Tailwind CSS `^4` · `next-intl@^4` · Dexie `^4` · `@supabase/supabase-js@^2` · `@supabase/ssr` · Zod · Vitest · Playwright · GitHub Actions (`postgres:16`) · Vercel · Supabase Postgres & Auth.

**Spec & Decisions:**
- Product Spec (Binding): `docs/spec-ar-v1.15.md`
- Architecture Decisions (Binding): `docs/decisions.md`
- Original Handoff Reference: `docs/antigravity-handoff-v2.6.md`
- Behavior & Migration Reference: `docs/legacy-mvp/habits-11h.html`

---

## Global Constraints (Non-Negotiable)

1. **Identity («مرآة لا مستشار» — §1.2):** Zero judgmental copy (`متأخر`, `متقدم`, `على المسار`, `ممتاز`, `تحتاج أن تزيد`, `late`, `behind`, `on track`, `great job`, imperatives), zero red warning indicators for missed habits, single calm accent (`#4cc98d`), dark calm palette (`--bg:#0a0d11`, `--card:#12171f`, `--dim:#7b8798` ≥ 4.5:1 contrast).
2. **Hard Exclusions (§9):** ZERO notifications (push/email/SMS), ZERO AI features, ZERO task manager / general inbox / standalone stages screen, ZERO social features, ZERO public template library, ZERO calendar integration, ZERO PDF export, ZERO behavioral analytics SDKs.
3. **Calculation Purity (§11.1):** Zero domain math in `app/` or `components/` (enforced via ESLint). Every displayed number originates from `lib/calc`, with `now`/today passed as explicit arguments and spec section referenced in JSDoc. Zero derived values persisted except frozen week snapshots (`week_targets`, `week_snapshots`, `goal_week_snapshots`) and historical `goal_completions`.
4. **Precision (§4.2, §11.5):** Quantities stored and summed at 4 decimal places (`numeric(14,4)`). Duration stored in **seconds** in DB (`hour × 3600`, `minute × 60`). Percentages (integers), points, adjusted quotas, weights, rates, and consistency rounded to 2 decimals only at display/rule boundary. No `Math.min` cap anywhere in points or goal ratio paths.
5. **Bilingual & i18n (§1.4):** Complete `ar` (RTL) and `en` (LTR) parity via `lib/i18n/ar.json` and `lib/i18n/en.json`. Zero hardcoded UI strings in components (enforced via ESLint). Latin numerals (`0-9`) with `dir="ltr" tabular-nums unicode-bidi: isolate`; Arabic digit input normalization (`٠-٩ → 0-9`). Local self-hosted fonts only (zero runtime font CDN requests).
6. **Time & Ledger (§3.4, §7.10):** Explicit user IANA timezone (`profiles.timezone`, default `Africa/Cairo`); NEVER slice UTC timestamps for local day keys. Append-only `logs` table (`entry` / `correction`, `voided = true` never hard-deleted).
7. **Security & Repository:** RLS + `assert_same_owner` on all 23 tables; zero service-role keys in client bundles; zero `dangerouslySetInnerHTML`/`eval`; Zod validation on all inputs/imports; Public GitHub repo `mirror` inside `i:\Mirror`; NEVER push or mutate live Supabase DB without explicit user approval at the Local Gate.

---

## Review Focus (Top 5 Real-World Failure Modes Pinned by Tests)

1. **Batch-Import Sync Tie Loss:** Importing 600+ rows in one Postgres transaction yields identical `now()` timestamps → pinned by `sync_seq` monotonic sequence test pulling 650 rows in 2 pages of 500 with zero dropped rows.
2. **Unlinking After Logging or Archiving:** Linking a fresh action on Day 1, logging on Day 3, archiving the goal on Day 4, and unlinking on Day 5 → pinned by SQL integration test ensuring `UPDATE action_goal_links SET to_date = ...` succeeds while invalid `INSERT` still fails.
3. **Offline Outbox Replay After Week Close:** Recording/updating a habit on Friday offline, reconnecting on Sunday after the week closed → pinned by `freeze_week()` idempotent-retry integration test ensuring outbox never deadlocks.
4. **Duration Unit Multiplication & Timer Precision:** Mixing `hour` (`×3600`) and `minute` (`×60`) habits plus unknown free-text units (`unit_key = null` rejected if `metric = duration`) during `v11` import → pinned by zero-diff raw sum gate test across both units and timer entries.
5. **Mid-Week Target / Recurrence / Timezone / Stage Cancellation Changes:** Changing `weekly_target` or `recurrence` mid-week, cancelling a never-completed vs previously-completed stage (`completed_on IS NULL` vs `NOT NULL`), and changing `profiles.timezone` → pinned by `tests/rules/` + `doc.test.ts` verifying historical logs/weeks remain immutable and stage ratio matches `§10.9`.

---

## Phased Delivery Roadmap (5 Executor Prompts)

### Prompt #1 — Phase 1: Foundation, Hardened Supabase Schema, Pure `lib/calc` & Local Data Layer
* **Task 1.1 — Scaffold, Rules, Linting & Public GitHub Repo `mirror`:**
  - Initialize Next.js `16.5.3` + React `19` + TS Strict + Tailwind CSS `4.3.5` + `next-intl@4.17.5` inside `i:\Mirror` preserving `docs/`.
  - Configure self-hosted Arabic & Latin fonts (`@fontsource-variable/noto-sans-arabic`, `@fontsource-variable/inter`) + PWA manifest & `viewport-fit=cover`.
  - Create `AGENTS.md` and `.agents/rules/{invariants,calculation,sql,ui}.md`.
  - Configure ESLint custom rules: forbid arithmetic on domain quantities in `app/` & `components/`, forbid hardcoded Arabic/English literals in JSX, forbid `dangerouslySetInnerHTML`/`eval`, forbid forbidden judgmental words in `ar.json`/`en.json`.
  - Create GitHub Actions CI (`.github/workflows/ci.yml`: `typecheck`, `lint`, `test`, `security-check`, `build`).
  - Create `.env.example` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) and `.gitignore`.
  - Initialize git + create **public** GitHub repo `mirror` (after passing local verification gate and getting push approval).
* **Task 1.2 — Hardened Supabase Migrations (`0001..0005`) & DB Types:**
  - `supabase/migrations/0001_schema.sql`: 23 tables, `global_sync_seq`, `server_updated_at`, `sync_seq`, `(user_id, sync_seq)` indexes, `unit` 1..24 chars, `periods_no_overlap` GIST exclusion, `logs_one_per_stage` (`voided = false`).
  - `supabase/migrations/0002_guards.sql`: `set_updated_at`, `set_server_stamp` (all 23 tables), hardened `assert_same_owner`, `check_goal_hierarchy`, `lock_measure_type`, fixed `check_link`, `reject_future_log`, `sync_stage_total` (`§10.9`), idempotent-safe `freeze_week`, hardened `prevent_hard_delete`, `log_correction` RPC.
  - `supabase/migrations/0003_rls.sql`: RLS enabled & owner policies on all 23 tables, `anon` revoked.
  - `supabase/migrations/0004_auth_profile_trigger.sql`: `SECURITY DEFINER` trigger creating `profiles` on `auth.users` insert.
  - `supabase/migrations/0005_atomic_sync_and_import_rpcs.sql`: atomic `import_user_snapshot`, `upload_local_snapshot`, `reset_user_data`.
  - `lib/supabase/types.ts` + `lib/supabase/client.ts` + `lib/supabase/server.ts`.
  - `tests/integration/db-migrations.test.ts` (structural assertions + `@electric-sql/pglite` local Postgres execution + `postgres:16` job in `.github/workflows/ci.yml` + runnable live Supabase RLS/guards suite when `SUPABASE_TEST_URL` is provided).
* **Task 1.3 — Pure Calculation Engine (`lib/calc/`) & Doc-Reading Rule Tests (`tests/rules/`):**
  - Modules: `date.ts`, `units.ts`, `day-total.ts`, `expected-days.ts`, `snap.ts`, `stages.ts`, `negatives.ts`, `ratio.ts`, `points.ts`, `streak.ts`, `consistency.ts`, `rate.ts`, `stalled.ts`, `obstacles.ts`, `index.ts`.
  - Exact `Calc` interface parity + pure context input (zero global state, zero `Date.now()`).
  - `tests/rules/manifest.ts` + `tests/rules/doc.test.ts` (reads `docs/spec-ar-v1.15.md`, verifies every test quote verbatim + counter-test that mutating a word breaks the test) + rule test files (≥ 120 assertions including all spec numeric examples and no-`Math.min` points guard).
* **Task 1.4 — Offline-First Dexie Store, Outbox & Repositories (`lib/db/`, `lib/data/`):**
  - `lib/db/schema.ts`: Dexie v1 matching all 23 tables + `outbox` + `meta`, indexed on `id`, `user_id`, `sync_seq`, `updated_at`, plus key lookup indexes (`[action_id+log_date]`, `[user_id+log_date]`, `goal_id`).
  - `lib/db/outbox.ts`: Atomic `db.transaction` write + outbox enqueue with `client_mutation_id` idempotency key and retry metadata.
  - `lib/data/repositories/*` & `lib/data/mappers.ts` & `lib/data/validators.ts` (Zod schemas with Arabic numeral normalization `٠-٩ → 0-9`).
  - `lib/data/dev-seed.ts` (realistic seed: 3 goals across 3 metrics, 6 actions, 36 days of logs, 2 negatives, 1 period).
  - Unit tests (`fake-indexeddb`) verifying atomic outbox queueing, soft-delete preservation, idempotent upsert, and round-trip persistence.

### Prompt #2 — Milestone v1.0: Core Local Product (Usable Daily Offline-First)
* Complete bilingual dictionary (`lib/i18n/ar.json`, `en.json` — ported and audited from `habits-11h` against forbidden-word list).
* Onboarding flow (`/[locale]/onboarding`, < 2 min to first log, language → optional first standalone habit → Today, no email or period forced).
* **Today Screen (`/[locale]/(app)/today`)** — Logging-first hierarchy (`§5.1`, ADR-08): Date bar → Compact stats strip (hiding unused streak kinds) → Today's Habits (daily quota, 1-tap `+`, inline stepper/sessions/exception, 10s full-state Undo) → Not Due Today (collapsed, 3 reasons) → Day Reason/Note (5 reasons, optional 200-char note).
* **Goals List & Detail (`/[locale]/(app)/goals`, `/goals/[id]`)** — Search, filters, sort, favorites, period bars (same-unit only), goal cards with solid grey empty bar, permanent "Habits without a goal" section with previewed Link/Unlink, Paused/Archived/Abandoned collapsible sections, 4 core numbers, Stages manager with drag reorder, last 10 days with date & unit, Notes & Links, Change log.
* **Period Screen (`/[locale]/(app)/periods`)** — Period timeline, detail view, main goal display, 3-option delete flow, overlap rejection, optional "Create 4 quarters" helper.
* **Habits Screen (`/[locale]/(app)/habits`)** — All actions unified, search/filter/drag-reorder, inline options, standalone & linked action creation (full-page forms — no modal-on-modal).
* **Settings Sheet** — Header trigger (not 6th tab), Language, Week Start, Weekly Rest Day, Searchable IANA Timezone list, Show Rate toggle, JSON export/validated import with SHA-256 round-trip integrity.
* Navigation: 4 active complete tabs (`اليوم`, `الأهداف`, `الفترة`, `العادات`) until v1.2 enables Tab 5 (`التقدّم`).
* **PWA App Shell Service Worker (ADR-11):** Configure lightweight Service Worker caching App Shell + local fonts while explicitly bypassing `/auth/*` and `*.supabase.co`, verified with offline reload test in DevTools.
* Verification: ≥ 40 Playwright E2E tests + offline reload test + automated 320px–1280px horizontal-overflow & WCAG contrast audit in AR & EN.

### Prompt #3 — Milestone v1.1: Supabase Auth, `sync_seq` Sync Engine, Conflicts & Atomic `v10/v11` Migration
* Magic link Auth (`§11.3`) + non-blocking post-first-log account prompt (`§6 Step 5`, snooze cadence: next launch then weekly).
* Atomic initial local → cloud upload via `upload_local_snapshot` RPC with progress indicator.
* Sync Engine (`lib/db/sync.ts`): Outbox FIFO push with idempotency, `sync_seq` paginated delta pull (500/page, zero tie loss), tombstone soft-deletes, `rpc('log_correction')` conflict recording + Settings conflict banner, sync triggers (open, `visibilitychange`, 2s post-write debounce, 5-min active interval), single-flight token refresh & zombie-session guard.
* Validated `v10/v11` JSON Importer (`lib/import/` + `/[locale]/import`): all 4.3/4.4 mapping rules, conditional duration conversion (`hour × 3600`, `minute × 60`, unknown duration unit rejected), empty stage unit mapping, orphaned day notes preserved per ADR-02, incomplete snapshot deduction completion, atomic `import_user_snapshot` RPC, duplicate fingerprint guard, 6-level verification + `docs/checks.sql` + downloadable/savable Migration Report.
* Verification: Multi-device integration tests (2 simulated clients, offline 10 writes → reconnect, concurrent corrections → `sync_conflicts`), live migration test on real `v11` export, staging deployment to Supabase + Vercel (ready for daily personal & beta user testing!).

### Prompt #4 — Milestone v1.2: Progress Intelligence, Frozen Weeks, Heatmap, Obstacles & Negative Habits UI
* Activate Tab 5 (`التقدّم` — `/[locale]/(app)/progress`) + `/progress/week/[start]` + `/progress/obstacles`.
* Range switcher (This week, Last week, Last 4 weeks, Current period).
* Three separated indicators: Points (with `أفعال X − سلبيات Y = Z من W` breakdown & 8-week table showing raw points + net %), 30-day weighted Consistency (full daily quota met, with rule subtitle), Three Separate Streaks + longest streaks.
* Frozen Week Snapshots writer & reader (`week_targets`, `week_snapshots`, `goal_week_snapshots`, `goal_completions`) enforcing immutability of closed weeks.
* Deterministic Period Day Heatmap (7 rows × N weeks, RTL right-to-left / LTR left-to-right, month labels `>30w → every 2mo`, `>60w → every 3mo`, zero overlap at 320–430px across 32/46/64/80 weeks).
* Obstacles Screen (range switcher, all 5 reasons including `other`, sorted table + neutral bar chart, zero interpretive sentences).
* Negative Habits UI (`سلبيات اليوم` in Today when non-empty, management in Habits, 10s Undo on hit/miss, archive-only when history exists, clean streak with recording coverage).

### Prompt #5 — Milestone v1.3: Advanced Tracking, Polish & Production Launch
* Duration Timer (`§8.2`): Start/Stop for hour & minute units only, header & row live counter, single active timer confirmation, midnight rollover to start day, >8h confirmation, >3d review dialog, visible editable sessions list distinguishing «عدّلت جلسة» vs «صححت إجمالي اليوم».
* Struggling Habit Inline Prompt (`§8.3`): `<50%` across 3 consecutive completed weeks, inline strip inside habit row (lower target / pause / change recurrence / dismiss), once per action, logged in `action_adjustments`.
* Personal Templates (`§5.10`): Save goal/action as template, create from template, delete in Settings (zero public template library).
* CSV Export with UTF-8 BOM (`§8.1`), Backup/Export log & monthly restore verification runbook (`docs/DEPLOY.md`, `docs/restore-drill.md`).
* Full Acceptance Checklist Audit (`handoff §9.1–§9.8`), WCAG 2.2 AA & Lighthouse performance (< 2.5s FCP), security static scan, and Production Release on `main` (Vercel + Production Supabase).
