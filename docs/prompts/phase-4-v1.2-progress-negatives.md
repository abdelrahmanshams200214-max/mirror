# Milestone v1.2 — Technical Build Prompt (4 Sequential Chunks)

> **Milestone:** `v1.2` — Custom Luminous Select, P2 Polish, Frozen Week Snapshots, Progress Dashboard (Tab 5), Deterministic Period Heatmap, Obstacles Screen & Negative Habits UI  
> **Binding Authorities (Precedence Order — ADR-17):**
> 1. `docs/decisions.md` (`ADR-01..ADR-19`)
> 2. `docs/spec-ar-v1.15.md` (`§3.6`, `§5.1 #7`, `§5.4`, `§7.6–§7.8`, `§7.13`, `§8.4`, `§12`)
> 3. `AGENTS.md` & `HANDOFF_SPEC.md`
>
> **Execution Discipline:** Implemented strictly across **4 lean sequential chunks** by `mirror-executor` on **`Gemini Helium (XHigh)`**, followed by live **`ui-visual-qa`** via `browser` on **`Gemini Helium (High)`**, and comprehensive read-only **`mirror-auditor`** audit on **`Gemini Neon (High)`**. **HARD STOP locally before any `git push` or live Supabase operation.**

---

## Global Non-Negotiables (Every Chunk Must Enforce)

1. **«مرآة لا مستشار» (`§1.2`):** Zero judgmental copy in `lib/i18n/ar.json` / `lib/i18n/en.json` (never use banned tokens such as `متأخر`, `متقدم`, `على المسار`, `ممتاز`, `فاشل`, `فشل`, `late`, `behind`, `on track`, `great job`, `good job`, `failure`, `failed`, `you need to`). Zero red warning colors (`red-*`, `#ef4444`, `#dc2626`, `#f43f5e`). Negative habit "occurred" state uses calm neutral/amber (`--amber`, `--amber-soft`, `--amber-fg`).
2. **Calculation Purity (`§11.1`, ESLint `mirror-guards`):** ZERO arithmetic (`*`, `/`, `Math.`) on domain quantities inside `app/` or `components/`. ALL calculations, range deltas, 8-week table rows, heatmap grids/month labels/intensity levels `0..4`, obstacles bar percentages, and negative habit clean streaks / recording coverage MUST be computed in `lib/data/` delegating purely to `lib/calc/*`.
3. **Typography, Icons & RTL (`ADR-19`):** Local `IBM Plex Sans Arabic` + `Inter` only; `lucide-react` (`strokeWidth={1.75}`) exclusively (ZERO hand-drawn `<svg>`); every container has `min-w-0` + `break-words`; numbers/dates isolated with `<span className="num-iso">` (NEVER place `num-iso` directly on an `absolute end-0` element!).
4. **Strict User Scope Boundary (Approved Plan):**
   - **INCLUDE:** Custom luminous `<Select>` replacing all 18 native `<select>` elements; Arabic status filter label fix (`النشطة` instead of `الأهداف`); 5 remaining `v1.1.5` P2 visual fixes; automatic frozen week snapshots; Tab 5 (`التقدّم`) + `/progress/week/[start]`; Period Heatmap with hover/tap day preview + `/today?date=YYYY-MM-DD` click-through; subtle **12px `Lock` icon ONLY** (NOT a wide badge!) beside closed/frozen week dates; Obstacles screen `/progress/obstacles`; Negative Habits UI in Today & Habits.
   - **EXCLUDE (Explicitly declined by user):** Do **NOT** add an 8-week sparkline/mini bar chart above the 8-week table; do **NOT** add `NumberTicker` animations; do **NOT** build `v1.3` features (duration timer, struggling habit prompt, personal templates, CSV export) or any `§9` exclusions.
5. **Protected Files (NEVER Modify):** `docs/spec-ar-v1.15.md`, `docs/antigravity-handoff-v2.6.md`, `docs/legacy-mvp/habits-11h.html`, `docs/decisions.md`, `supabase/migrations/0001..0005`.
6. **Zero Shortcuts:** `0` TypeScript errors, `0` ESLint errors/warnings, `0` `eslint-disable`, `0` `dangerouslySetInnerHTML`/`eval`, `0` `security:check` violations, `100%` `ar.json`/`en.json` key parity.

---

## Chunk 1 — Custom Luminous `<Select>` (All 18 Dropdowns) + `v1.1.5` P2 Polish + Frozen Week Snapshots

### 1.1 Accessible Custom Luminous `<Select>` (`components/ui/select.tsx`)
Create `components/ui/select.tsx` (`'use client'`, styled to `shadcn/ui` + `ADR-19` tokens):
- Props: `value`, `onValueChange`, `options: Array<{ value: string; label: string; disabled?: boolean }>`, `placeholder?`, `ariaLabel?`, `id?`, `disabled?`, `testId?`, `className?`, `triggerClassName?`, `size?: 'default' | 'sm'`.
- **Visual design:**
  - Trigger button: `min-h-12 w-full min-w-0 flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] transition-all hover:border-[var(--acc)]/45 focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30` with `<ChevronDown size={16} strokeWidth={1.75} />` that smoothly rotates `180deg` when open.
  - Floating popover (`role="listbox"`): rendered in a clean portal (`createPortal` to `document.body` so cards/sheets with `overflow-hidden` NEVER clip it!), positioned dynamically via `getBoundingClientRect()` with automatic flip upward when near bottom viewport edge, max-height `260px` with `overflow-y-auto overscroll-contain`, `rounded-xl border border-[var(--line-strong)] bg-[var(--card)] p-1.5 shadow-[var(--shadow-elevated)] z-[70]` (above `SettingsSheet` z-50!).
  - Options (`role="option"`, `aria-selected`, `data-option-value={opt.value}`): `min-h-11 w-full flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-start text-sm transition-colors`, active/selected state uses `bg-[var(--acc-soft)] font-semibold text-[var(--acc-text)]` + `<Check size={15} strokeWidth={2} className="shrink-0 text-[var(--acc-text)]" />`; hover/keyboard-focused state uses `bg-[var(--card2)] text-[var(--txt)]`. Zero Windows OS blue highlights!
  - Full keyboard accessibility (`Enter`/`Space`/`ArrowDown`/`ArrowUp`/`Home`/`End`/`Escape`), click-outside close, resize/scroll close, full `RTL` & `LTR` support (`dir` inherited from document/context).

### 1.2 Replace All 18 Native `<select>` Elements + Fix Status Filter Label
Replace every `<select>` in all 9 files (zero `<select` remaining in `app/` or `components/`):
1. `components/goals/goal-form.tsx` (2 selects)
2. `components/goals/goals-list-view.tsx` (4 selects) — **AND fix line 214**: add `goals.filterActive` (`"النشطة"` in `ar.json`, `"Active"` in `en.json`) and use `tGoals('filterActive')` instead of `tGoals('title')` for `<option value="active">`!
3. `components/goals/link-action-sheet.tsx` (1 select)
4. `components/habits/habit-form.tsx` (3 selects)
5. `components/habits/habits-list-view.tsx` (1 select)
6. `components/layout/settings-sheet.tsx` (2 selects)
7. `components/onboarding/onboarding-flow.tsx` (2 selects)
8. `components/periods/periods-view.tsx` (2 selects)
9. `components/today/habit-row.tsx` (1 select)

Update existing E2E tests that used `.selectOption(...)` (`tests/e2e/02-today-logging.spec.ts` lines 217 & 266; `tests/e2e/04-periods-and-habits.spec.ts` lines 72, 85, 108, 148, 158, 168) to use a clean shared helper `selectCustomOption(page, testId, value)` in `tests/e2e/helpers.ts`.

### 1.3 Close Remaining 5 `v1.1.5` P2 Polish Items
1. **Today `نقاط الأسبوع` summary card (`390px`):** prevent `3%` from wrapping awkwardly under `13 من 420` (use compact inline layout `flex flex-wrap items-baseline justify-between gap-x-1.5` or place `%` beside the label cleanly so the card height matches sibling summary cards).
2. **`SettingsSheet` scroll containment:** add `overscroll-contain` on backdrop & sheet body to prevent Windows WebView wheel paint shift (`-54px`).
3. **Desktop (`1280×800`) `AccountPromptCard`:** align CTA buttons neatly inline on the end side (`sm:flex-nowrap sm:items-center`) instead of wrapping onto a second line.
4. **`/ar/habits` mobile (`390px`) reorder controls:** tighten move-up/move-down button footprint (compact `min-h-11 min-w-11` stack or secondary row) so long Arabic habit titles have generous breathing room.
5. **Bump `APP_VERSION` in `lib/data/constants.ts`** from `'1.0.0'` to `'1.2.0'` (keep `CURRENT_SCHEMA_VERSION = 5` unchanged).

### 1.4 Automatic Frozen Week Snapshots Writer & Reader (`§7.6`, `ADR-05 #2`, `ADR-15 #1`)
Create `lib/data/frozen-snapshots.ts` + wire into `MirrorDataProvider` bootstrap & refresh:
- Function `ensureClosedWeekSnapshots(db, ctx, opts)`:
  - Scans all past closed weeks (`weekEndOf(ws) < ctx.today`, bounded to earliest data date across `actions`, `logs`, `negative_occurrences`, `goals`, up to max 104 weeks back).
  - For any closed week missing a `week_snapshots` row:
    - Freezes `week_targets` rows (only for actions without an existing `(action_id, week_start)` row — NEVER overwrite an existing closed snapshot!): `original_target`, `adjusted_target`, `expected_days`, `available_days`, `weight_snapshot`, `required_points`.
    - Freezes `week_snapshots` row (`week_start`, `points`, `target_points`, `deduction`, `score`, `pct`, `closed_at`).
    - Freezes `goal_week_snapshots` rows for active goals existing in that week (`goal_id`, `week_start`, `total_target`, `progress_value`, `ratio_pct`, `closed_at`).
  - **Idempotency & Immutability Guard:** NEVER mutates or overwrites an existing closed snapshot row (`if (existingClosedSnap) continue;`).
  - Runs automatically once on bootstrap inside `MirrorDataProvider` (and can be called cleanly in unit tests).
- Add `tests/unit/frozen-snapshots.test.ts` verifying:
  1. Closed week gets snapshotted into `week_targets`, `week_snapshots`, and `goal_week_snapshots`.
  2. Subsequent change to `action_targets.weekly_target` or `goals.total_target` does NOT alter the closed week's displayed numbers (`weekScore`, `weekPct`, `resolveWeekGoalTotal`).
  3. Open current week is NEVER prematurely frozen.
  4. Re-running `ensureClosedWeekSnapshots` is 100% idempotent (zero duplicate rows, zero overwrites).

### Chunk 1 Verification Gate
- Zero `<select` remaining in `app/` or `components/`.
- `npm run typecheck && npm run lint && npm run security:check && npm test` all 0 errors.
- Commit cleanly on `main` (local only — NO `git push`).

---

## Chunk 2 — Tab 5 (`التقدّم` `/[locale]/progress`) & Week Detail (`/progress/week/[start]`)

### 2.1 Activate Tab 5 in `AppShell`
- Update `components/layout/app-shell.tsx`: add `{ key: 'progress', segment: 'progress' }` with `<BarChart3 />` from `lucide-react` as the 5th tab (order: `today`, `goals`, `periods`, `habits`, `progress`).
- Mobile bottom nav: `grid-cols-5 gap-0.5 px-1.5 py-2`, compact `text-[11px]` Arabic labels with `min-w-0 break-words leading-tight` so all 5 labels fit cleanly at `320px` and `390px` with zero clipping or horizontal overflow!
- Update `tests/e2e/01-onboarding-and-shell.spec.ts` Test #5 to verify all **5 active tabs** (`today`, `goals`, `periods`, `habits`, `progress`).

### 2.2 Pure Progress & Week Detail View Models (`lib/data/progress-view-models.ts`)
Keep ALL math strictly inside `lib/data/progress-view-models.ts` (calling `lib/calc/*` only):
- `ProgressRangeKey = 'this_week' | 'last_week' | 'last_4_weeks' | 'current_period'`.
- `resolveProgressRange(ctx, rangeKey)`: returns `{ key, from, to, weekStarts, periodName? }`.
- `buildProgressViewModel(ctx, rangeKey, locale)`:
  1. **Points Section (`§5.4 #3`, `§12.5`):**
     - Aggregated across the selected range (`earned`, `deduction`, `net`, `target`, `pct`, `excessDeduction`) — when single week (`this_week` / `last_week`) delegates directly to `Calc.weekScore(ctx, ws)`; when multi-week (`last_4_weeks` / `current_period`) sums per-week `earned`, `deduction`, `net`, `target` cleanly without any `Math.min` cap!
     - `isFrozen`: true when selected range is a single closed week with a frozen snapshot.
  2. **8-Week Numeric Table (`§5.4 #3`):**
     - Last 8 weeks ending at current week (newest first): `{ weekStart, weekEnd, earned, deduction, net, target, netPct, completedActionsCount, totalActionsCount, isClosed, isFrozen }`.
     - Explicit spec rule: **Points column shows raw action points (`earned`) BEFORE deduction; Pct column shows NET percentage (`netPct`) AFTER deduction** so the gap is visible in the same row!
  3. **30-Day Weighted Consistency (`§5.4 #4–#5`, `§7.7`):**
     - Delegates directly to `Calc.consistencyDetail(ctx)` (rolling 30 days ending `ctx.today`): overall `pct` (or `null`), plus per-action breakdown (`actionId`, `name`, `kind`, `pct`, `achieved`, `expected`, `weight`).
  4. **Three Separate Streaks + Longest Historical (`§5.4 #2`, `§7.8`):**
     - `days`: `{ currentBest, longestBest, items[] }` (hidden if 0 `daily`/`specific_days` active actions)
     - `weeks`: `{ currentBest, longestBest, items[] }` (hidden if 0 `weekly_count` active actions)
     - `cycles`: `{ bestPct, items[] }` (hidden if 0 `interval_days` active actions)
  5. **Goal Progress Deltas Over Selected Range (`§5.4 #6`):**
     - For each active goal: `{ goalId, name, unit, startPct, currentPct, deltaPct, startValue, currentValue, deltaValue, totalTarget }`.
     - Computes `startValue`/`startPct` as of `addDays(range.from, -1)` via `Calc.goalProgress` / `Calc.goalRatio` with a date-filtered `CalcContext` (`logs` up to `startCutoff`, `stageItems` completed `<= startCutoff`), and `currentValue`/`currentPct` as of `min(range.to, ctx.today)`.
- `buildWeekDetailViewModel(ctx, weekStart, locale)`:
  - Validates `weekStart` (normalizes to week start via `weekStartOf`), returns `{ weekStart, weekEnd, isClosed, isFrozen, score: WeekScoreResult, actions: Array<{ actionId, name, unit, loggedAmount, adjustedTarget, rawTarget, weight, earnedPoints, completed, goalName? }>, negativeOccurrences: Array<{ id, negativeId, habitName, logDate, weightApplied, reason, note }>, days: Array<{ date, loggedActionsCount, totalDueCount, dayPoints, dayMarkKind, dayMarkReason, isRest, isToday, isFuture }> }`.

### 2.3 Progress Screen & Week Detail UI
- Routes:
  - `app/[locale]/(app)/progress/page.tsx` → `components/progress/progress-view.tsx`
  - `app/[locale]/(app)/progress/week/[start]/page.tsx` → `components/progress/week-detail-view.tsx`
- **Strict visual & spec fidelity (`§5.4`, `ADR-19`, user's approved scope):**
  - Range switcher using our custom `<Select>` (or segmented control on desktop + `<Select>` on mobile).
  - **Three strictly separated cards/sections in fixed order:** (1) Points + breakdown line `أفعال X − سلبيات Y = Z من W` (+ neutral excess note if `excessDeduction > 0`) + **8-week numeric table** (**NO** mini bar chart above the table; **NO** `NumberTicker`!), (2) 30-Day Consistency with fixed rule subtitle «اليوم يُعدّ محققًا ببلوغ حصة اليوم كاملة», (3) Three Separate Streaks + longest historical streaks.
  - **Subtle 12px `Lock` icon ONLY** (`<Lock size={12} strokeWidth={1.75} className="shrink-0 text-[var(--dim)]" aria-label={tProgress('frozenWeekHint')} />` with `title={tProgress('frozenWeekHint')}`) beside closed/frozen week dates in the 8-week table and Week Detail header — **NOT a wide pill badge!**
  - Clicking any row in the 8-week table navigates to `/${locale}/progress/week/${row.weekStart}`.
  - Goal range delta card (`§5.4 #6`) below the 3 indicators.
  - Week Detail screen (`/progress/week/[start]`): full score breakdown, per-action breakdown table, recorded negative occurrences for that week, and clickable 7-day strip linking to `/${locale}/today?date=${day.date}`.
  - Add placeholder slot comment / clean layout hook for Chunk 3 (Heatmap & collapsible Obstacles).

### Chunk 2 Verification Gate
- Add `tests/unit/progress-view-models.test.ts` testing 8-week raw vs net split, multi-week range aggregation, goal delta math, and week detail breakdown.
- `npm run typecheck && npm run lint && npm run security:check && npm test` all 0 errors.
- Commit cleanly on `main` (local only).

---

## Chunk 3 — Deterministic Period Heatmap (`§5.4 #7`, `ADR-09`) + Obstacles Screen (`/progress/obstacles`)

### 3.1 Support `?date=YYYY-MM-DD` Deep-Linking in `TodayView`
- Update `components/today/today-view.tsx` (using `useSearchParams()` inside a Suspense boundary in `app/[locale]/(app)/today/page.tsx`):
  - If `?date=YYYY-MM-DD` is a valid ISO date AND `<= state.ctx.today`, initialize `selectedDate` to that date (future dates are ignored/clamped cleanly to `today`!).
  - Navigating prev/next/back-to-today works seamlessly from that deep-linked date.

### 3.2 Pure Heatmap Grid & Deterministic Month Label Builder (`lib/data/heatmap.ts`)
Pure TypeScript module (zero React, zero DOM):
- `buildPeriodHeatmapModel(ctx, rangeFrom, rangeTo, locale)`:
  - Generates aligned weekly columns covering `[weekStartOf(rangeFrom), weekEndOf(rangeTo)]`, 7 rows per week (ordered by `ctx.weekStart`).
  - Each cell: `{ date, inRange, isToday, isFuture, isRest, isJustified, metCount, dueCount, level: 0 | 1 | 2 | 3 | 4, dayPoints }` (level `0` = no completion, `1..4` = neutral emerald completion tiers derived from `metCount / dueCount` or positive `dayPoints` on non-due days).
  - **Deterministic Month Labels (`§5.4 #7`, `ADR-09`):**
    - Total weeks `W = weeks.length`:
      - `W <= 30`: step = `1` (every month)
      - `W > 30 && W <= 60`: step = `2` (every 2 months, each label spans 2 months' columns!)
      - `W > 60`: step = `3` (every 3 months, each label spans 3 months' columns!)
    - Returns `monthHeaders: Array<{ label: string; startCol: number; spanCols: number }>` guaranteeing non-overlapping column spans even at `32 / 46 / 64 / 80` weeks!

### 3.3 Period Heatmap UI (`components/progress/period-heatmap.tsx`)
- Embedded directly inside `ProgressView` (`§5.4 #7`):
  - **Direction:** columns flow right-to-left in Arabic (`RTL`) and left-to-right in English (`LTR`), with 7 weekday row labels along the start edge.
  - **Cells:** 5 calm neutral/emerald intensity levels in both Dark & Light themes, crisp ring border on Today (`ring-2 ring-[var(--txt)]`), distinct muted outline for Future days, subtle dot/diagonal marker for weekly Rest days.
  - **Zero-chrome Day Preview + Direct Click (`User Approved #2`):**
    - Hovering or tapping/focusing a cell shows a clean compact floating preview tooltip (or accessible live summary bar only on active focus/hover, zero permanent clutter) with formatted date, `metCount / dueCount`, rest/justified status.
    - Clicking any non-future cell navigates directly to `/${locale}/today?date=${cell.date}`!
  - Responsive horizontal container (`overflow-x-auto`) with guaranteed non-overlapping month labels verified at `320px–430px`!

### 3.4 Collapsible Obstacles Section + Full Screen (`/[locale]/(app)/progress/obstacles`)
- Collapsible «العوائق» (`Obstacles`) card at the bottom of `ProgressView` showing quick count of justified days in range + link/button opening `/${locale}/progress/obstacles`.
- Full route `app/[locale]/(app)/progress/obstacles/page.tsx` → `components/progress/obstacles-view.tsx`:
  - Range switcher (`last_4_weeks`, `last_12_weeks`, `current_period`, `all_recorded`) using our custom `<Select>`.
  - Calls `Calc.obstacleStats(ctx, from, to)` via `buildObstaclesViewModel` in `lib/data/progress-view-models.ts` (pre-computing `barPct` relative to max reason days so JSX does zero math!).
  - Displays **ALL 5 reasons** (`travel`, `illness`, `busy`, `other`, `none`) sorted descending by days (`ADR-07 #2`, `§8.4`), showing: Reason name, Days count, Share `%`, Weeks appeared, Avg frequency (`كل X أسبوع`), Last date.
  - Clean neutral horizontal proportional bar chart (semantic HTML/Tailwind bars using `--acc` / `--mut`, zero `<svg>`, zero red, zero interpretive sentences or advice!).

### Chunk 3 Verification Gate
- Add `tests/unit/heatmap-and-obstacles.test.ts` testing deterministic month label spans across `12, 30, 32, 46, 60, 64, 80` weeks (strictly zero overlapping columns), RTL/LTR column indexing, and all 5 obstacle reasons including `other` and `none`.
- `npm run typecheck && npm run lint && npm run security:check && npm test` all 0 errors.
- Commit cleanly on `main` (local only).

---

## Chunk 4 — Negative Habits UI (`§12`, `ADR-07 #6`) + Complete Verification Gate

### 4.1 Complete `negativesRepository` (`lib/data/repositories/negatives.ts`)
Add missing repository methods (preserving atomic `outbox` writes and soft-delete / archive-only rules):
- `updateHabit(db, habitId, patch: { name?, weight?, status?, sort_order? }, opts)`: updates `negative_habits` ONLY — NEVER alters `weight_applied` on existing `negative_occurrences` (`§12.2`, `§12.9`)!
- `reorderHabits(db, orderedIds, opts)`: updates `sort_order` atomically with outbox entries.
- `hasOccurrences(db, habitId)`: returns boolean checking non-deleted occurrences (enforces archive-only when history exists — `§12.9`).
- Add `negativeReasonSchema` validation matching all 6 reasons (`travel`, `busy`, `illness`, `fatigue`, `none`, `other`) + `note` max 200 chars (`§12.2`).

### 4.2 Today Screen — «سلبيات اليوم» Section (`components/today/today-negatives-section.tsx`)
- Rendered at the bottom of `TodayView` (below Not Due Today and above/beside Day Reason) **ONLY when the user has ≥ 1 active negative habit** (completely hidden when 0 active negative habits!).
- Each row (`§12.3`):
  - Displays habit name, current weight badge (calm neutral), and two `min-h-12` one-tap buttons: **`وقعت` (`Occurred`)** (active state uses calm `--amber-soft` + `--amber-fg`/`--amber`, **ZERO red!**) and **`لم تقع` (`Did not occur`)** (active state uses `--acc-soft` + `--acc-text`).
  - Pressing the already-selected button again cancels/clears today's entry (soft-deletes occurrence) with full **10-second Undo** (`showUndo(...)`) restoring exact previous state (including previous reason & note if any!).
  - After pressing **`وقعت`**, displays an optional inline reason picker (`travel`, `busy`, `illness`, `fatigue`, `none`, `other`) + optional 200-char note input with save button. Clearly notes neutrally that the reason is for context only (`§12.3`).
  - Respects `selectedDate` (supports editing past days via date arrows or `/today?date=...`; never accepts future dates).
  - Strictly excluded from Today's completed action count and action streaks (`§12.4`).

### 4.3 Habits Screen — Negative Habits Management (`components/habits/negative-habits-section.tsx`)
- Integrated cleanly inside `HabitsListView` (`/[locale]/habits`) as a clearly separated calm section below positive habits (with a compact header button to create a new negative habit, plus clean archived collapsible list):
  - Create / Edit inline form or full card: Name (`1..80` chars), Weight (`0.5..10`, step `0.5`, default `1` — zero weight forbidden per `§12.9`), clear hint that editing weight applies going forward without changing past weeks.
  - Reorder (`moveUp` / `moveDown`), Archive / Restore, and Delete **ONLY when the habit has zero occurrences** (`§12.9` — when occurrences exist, delete button is hidden/disabled with neutral explanation pointing to Archive).
  - Displays for each negative habit (`§12.6`, `ADR-07 #6`):
    - **Clean Streak:** consecutive clean days (`Calc.cleanStreak(ctx, habit).streak`).
    - **Explicit Recording Coverage right beside it:** e.g. «سجّلت قرارك في 12 من 14 يومًا» / «Recorded your decision on 12 of 14 days».

### 4.4 Update `public/sw.js` Cache Version & Comprehensive Tests
- Bump `CACHE_NAME` in `public/sw.js` to `'mirror-shell-v4'` if needed (keep `/auth/*` and `supabase.co` strictly bypassed).
- Add Playwright E2E suite `tests/e2e/08-v1.2-progress-heatmap-negatives.spec.ts` covering:
  1. Custom luminous `<Select>` opens, selects, updates state, keyboard-navigates, and has zero native `<select>` tags on `/ar/goals` and `/en/goals` (verifying Arabic `النشطة` label!).
  2. Tab 5 (`التقدّم` / `Progress`) navigation on desktop & mobile `390×844` + `320×568` with zero horizontal overflow and zero Arabic text clipping.
  3. 3 separated indicators (`Points`, `30-day Consistency`, `Streaks`), 8-week table (raw points vs net `%`, subtle 12px `Lock` icon on closed frozen weeks), and clicking a week opens `/progress/week/[start]`.
  4. Period Heatmap: month headers across `32 / 46 / 64 / 80` weeks have **zero bounding-box horizontal overlap** at `390px`; hovering/focusing displays day preview; clicking a past cell opens `/today?date=YYYY-MM-DD` on that exact date!
  5. Obstacles screen (`/progress/obstacles`): displays all 5 reasons sorted by days with neutral bars and zero judgmental wording.
  6. Negative Habits end-to-end: hidden on Today when empty → create in Habits (weight `2`) → record `وقعت` with reason + 10s Undo restores clean state → re-record `وقعت` and verify weekly deduction `earned − deduction = net` updates in Progress and Today (`0` impact on goal ratio!) → clean streak + recording coverage displayed → archive-only enforced once history exists.
- Run **Full Verification Gate** (ALL must pass with 0 failures):
  1. `npm run typecheck`
  2. `npm run lint`
  3. `npm run security:check`
  4. `npm test`
  5. `npm run build`
  6. `npm run test:e2e`
- Commit cleanly on `main` and **HALT locally (`HARD STOP` — NO `git push`, NO Supabase CLI mutation)**.
