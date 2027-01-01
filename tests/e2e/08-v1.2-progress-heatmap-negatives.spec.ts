import { expect, test } from '@playwright/test';
import {
  attachPageAuditTrackers,
  LOCAL_USER_ID,
  localIsoDateOffset,
  openCustomSelectListbox,
  seedIndexedDbRows,
  selectCustomOption,
  skipOnboarding,
} from './helpers';

function addIsoDays(isoDate: string, delta: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + delta));
  const yr = String(dt.getUTCFullYear()).padStart(4, '0');
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dy = String(dt.getUTCDate()).padStart(2, '0');
  return `${yr}-${mo}-${dy}`;
}

function saturdayWeekStart(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  const dow = dt.getUTCDay(); // 0=Sun..6=Sat
  const diff = (dow - 6 + 7) % 7;
  return addIsoDays(isoDate, -diff);
}

test.describe('Milestone v1.2 — Custom Select, Progress, Heatmap, Obstacles & Negative Habits', () => {
  test('51. Custom luminous <Select> replaces native <select>, fixes Arabic النشطة label, and supports keyboard navigation', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors, externalRequests } =
      attachPageAuditTrackers(page);

    await skipOnboarding(page, 'ar');
    await page.goto('/ar/goals');
    await expect(page.getByTestId('goals-screen')).toBeVisible();

    // Zero native <select> tags anywhere in DOM
    await expect(page.locator('select')).toHaveCount(0);

    // Open Arabic status filter custom listbox and verify 'النشطة' (NOT 'الأهداف')
    const arListbox = await openCustomSelectListbox(page, 'goals-filter-status');
    const activeOpt = arListbox.locator('[role="option"][data-option-value="active"]');
    await expect(activeOpt).toHaveText('النشطة');
    await expect(activeOpt).not.toContainText('الأهداف');

    // Keyboard navigation: ArrowDown to paused -> Enter selects -> Escape closes
    await activeOpt.click();
    await expect(arListbox).toBeHidden();
    await expect(page.getByTestId('goals-filter-status')).toHaveAttribute(
      'data-value',
      'active',
    );

    await page.getByTestId('goals-filter-status').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[role="listbox"]').last()).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('goals-filter-status')).toHaveAttribute(
      'data-value',
      'paused',
    );

    // Escape closes without mutating
    await page.keyboard.press('Enter');
    await expect(page.locator('[role="listbox"]').last()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('[role="listbox"]')).toHaveCount(0);
    await expect(page.getByTestId('goals-filter-status')).toHaveAttribute(
      'data-value',
      'paused',
    );

    // Check English route as well
    await page.goto('/en/goals');
    await expect(page.locator('select')).toHaveCount(0);
    const enListbox = await openCustomSelectListbox(page, 'goals-filter-status');
    await expect(
      enListbox.locator('[role="option"][data-option-value="active"]'),
    ).toHaveText('Active');
    await page.keyboard.press('Escape');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('52. Tab 5 Progress & Obstacles Arabic RTL containment at 320x568 & 390x844 (light & dark)', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors, externalRequests } =
      attachPageAuditTrackers(page);

    await skipOnboarding(page, 'ar');

    const nowIso = new Date().toISOString();
    const today = localIsoDateOffset(0);
    const goalId = '91000000-0000-4000-8000-000000000001';
    const actionId = '91000000-0000-4000-8000-000000000002';

    await seedIndexedDbRows(page, {
      goals: [
        {
          id: goalId,
          user_id: LOCAL_USER_ID,
          period_id: null,
          parent_goal_id: null,
          name: 'قراءة منهج علمي متكامل مع تلخيص أسبوعي',
          note: null,
          measure_type: 'count',
          unit: 'صفحة',
          total_target: 300,
          deadline: addIsoDays(today, 60),
          status: 'active',
          paused_from: null,
          paused_until: null,
          deadline_shifted: false,
          is_favorite: false,
          unit_key: 'u_page',
          sort_order: 0,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
      actions: [
        {
          id: actionId,
          user_id: LOCAL_USER_ID,
          goal_id: goalId,
          measure_type: 'count',
          unit: 'صفحة',
          name: 'جلسة قراءة وتلخيص مركز يوميًا',
          recurrence: 'daily',
          days_of_week: null,
          times_per_week: null,
          interval_days: null,
          interval_anchor: null,
          starts_on: addIsoDays(today, -14),
          input_step: 10,
          is_paused: false,
          paused_until: null,
          sort_order: 0,
          unit_key: 'u_page',
          is_archived: false,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
      action_targets: [
        {
          id: '91000000-0000-4000-8000-000000000003',
          user_id: LOCAL_USER_ID,
          action_id: actionId,
          effective_from: addIsoDays(today, -14),
          weekly_target: 70,
          points_weight: 1,
          created_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
      action_goal_links: [
        {
          id: '91000000-0000-4000-8000-000000000004',
          user_id: LOCAL_USER_ID,
          action_id: actionId,
          goal_id: goalId,
          from_date: addIsoDays(today, -14),
          to_date: null,
          created_at: nowIso,
          updated_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
    });

    const violations: string[] = [];

    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        window.localStorage.setItem('mirror-theme', t);
      }, theme);

      for (const vp of [
        { width: 320, height: 568 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(vp);
        for (const route of ['/ar/progress', '/ar/progress/obstacles']) {
          await page.goto(route);
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
          await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

          const audit = await page.evaluate(() => {
            const vw = window.innerWidth;
            const fontFamily = getComputedStyle(document.documentElement).fontFamily;
            const pageOverflow = document.documentElement.scrollWidth > vw + 1;
            const badItems: string[] = [];

            for (const el of document.querySelectorAll<HTMLElement>('button, a, nav a')) {
              if (el.closest('[data-testid="heatmap-scroll-container"]')) continue;
              const cs = getComputedStyle(el);
              if (cs.display === 'none' || cs.visibility === 'hidden') continue;
              const rect = el.getBoundingClientRect();
              if (rect.width === 0 || rect.height === 0) continue;
              const label =
                el.getAttribute('data-testid') ||
                (el.textContent ?? '').trim().slice(0, 32) ||
                el.tagName;
              if (rect.left < -1 || rect.right > vw + 1) {
                badItems.push(
                  `OUT_OF_VIEWPORT ${el.tagName}[${label}] left=${Math.round(rect.left)} right=${Math.round(rect.right)} vw=${vw}`,
                );
              }
              const isScrollable =
                cs.overflowX === 'auto' || cs.overflowX === 'scroll';
              if (!isScrollable && el.scrollWidth > el.clientWidth + 2) {
                badItems.push(
                  `TEXT_OVERFLOW ${el.tagName}[${label}] scrollW=${el.scrollWidth} clientW=${el.clientWidth}`,
                );
              }
            }
            return { fontFamily, pageOverflow, badItems };
          });

          expect(audit.fontFamily).toContain('IBM Plex Sans Arabic');
          if (audit.pageOverflow) {
            violations.push(`[${theme} ${vp.width} ${route}] PAGE_OVERFLOW`);
          }
          for (const item of audit.badItems) {
            violations.push(`[${theme} ${vp.width} ${route}] ${item}`);
          }
        }
      }
    }

    expect(violations).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('53. Progress 3 separated sections, 8-week table raw vs net %, subtle 12px Lock icon, and Week Detail navigation', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await skipOnboarding(page, 'ar');

    const nowIso = new Date().toISOString();
    const today = localIsoDateOffset(0);
    const currentWs = saturdayWeekStart(today);
    const closedWs = addIsoDays(currentWs, -7);
    const dailyId = '92000000-0000-4000-8000-000000000001';
    const weeklyId = '92000000-0000-4000-8000-000000000002';

    await seedIndexedDbRows(page, {
      actions: [
        {
          id: dailyId,
          user_id: LOCAL_USER_ID,
          goal_id: null,
          measure_type: 'count',
          unit: 'صفحة',
          name: 'قراءة يومية',
          recurrence: 'daily',
          days_of_week: null,
          times_per_week: null,
          interval_days: null,
          interval_anchor: null,
          starts_on: addIsoDays(closedWs, -7),
          input_step: 10,
          is_paused: false,
          paused_until: null,
          sort_order: 0,
          unit_key: 'u_page',
          is_archived: false,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
        {
          id: weeklyId,
          user_id: LOCAL_USER_ID,
          goal_id: null,
          measure_type: 'count',
          unit: 'مرة',
          name: 'مراجعة أسبوعية',
          recurrence: 'weekly_count',
          days_of_week: null,
          times_per_week: 2,
          interval_days: null,
          interval_anchor: null,
          starts_on: addIsoDays(closedWs, -7),
          input_step: 1,
          is_paused: false,
          paused_until: null,
          sort_order: 1,
          unit_key: null,
          is_archived: false,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
      action_targets: [
        {
          id: '92000000-0000-4000-8000-000000000003',
          user_id: LOCAL_USER_ID,
          action_id: dailyId,
          effective_from: addIsoDays(closedWs, -7),
          weekly_target: 70,
          points_weight: 1,
          created_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
        {
          id: '92000000-0000-4000-8000-000000000004',
          user_id: LOCAL_USER_ID,
          action_id: weeklyId,
          effective_from: addIsoDays(closedWs, -7),
          weekly_target: 2,
          points_weight: 5,
          created_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
      logs: [
        {
          id: '92000000-0000-4000-8000-000000000007',
          user_id: LOCAL_USER_ID,
          action_id: dailyId,
          stage_id: null,
          log_date: addIsoDays(closedWs, 1),
          logged_at: nowIso,
          server_at: nowIso,
          quantity: 40,
          kind: 'entry',
          source: 'manual',
          supersedes: [],
          scope: null,
          voided: false,
          voided_at: null,
          edited_at: null,
          seq: 1,
          note: null,
          client_mutation_id: null,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
      week_snapshots: [
        {
          id: '92000000-0000-4000-8000-000000000005',
          user_id: LOCAL_USER_ID,
          week_start: closedWs,
          snapshot_at: nowIso,
          reason: 'close',
          deduction: 6,
          negatives: [],
          created_at: nowIso,
          updated_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
      week_targets: [
        {
          id: '92000000-0000-4000-8000-000000000006',
          user_id: LOCAL_USER_ID,
          action_id: dailyId,
          week_start: closedWs,
          original_target: 50,
          adjusted_target: 50,
          expected_days: 7,
          available_days: 7,
          weight_snapshot: 1,
          required_points: 50,
          snapshot_at: nowIso,
          frozen_at: nowIso,
          created_at: nowIso,
          updated_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
    });

    await page.goto('/ar/progress');
    await expect(page.getByTestId('progress-points-card')).toBeVisible();
    await expect(page.getByTestId('progress-consistency-card')).toContainText(
      'اليوم يُعدّ محققًا ببلوغ حصة اليوم كاملة',
    );
    await expect(page.getByTestId('streaks-category-days')).toBeVisible();
    await expect(page.getByTestId('streaks-category-weeks')).toBeVisible();
    // Unused category (interval_days cycles) MUST be hidden
    await expect(page.getByTestId('streaks-category-cycles')).toHaveCount(0);

    // 8-week table shows raw earned (40) vs net % (68%) on the frozen closed week
    await expect(page.getByTestId(`week-earned-${closedWs}`)).toContainText('40');
    await expect(page.getByTestId(`week-net-pct-${closedWs}`)).toContainText('68%');

    // Subtle 12px Lock icon ONLY (not a wide pill badge)
    const lockEl = page.getByTestId(`week-lock-${closedWs}`);
    await expect(lockEl).toBeVisible();
    const lockBox = await lockEl.boundingBox();
    expect(lockBox).not.toBeNull();
    expect(lockBox!.width).toBeLessThanOrEqual(16);
    expect(lockBox!.height).toBeLessThanOrEqual(16);

    // Clicking the week row opens /ar/progress/week/[start]
    await page.getByTestId(`week-row-${closedWs}`).click();
    await expect(page).toHaveURL(new RegExp(`/ar/progress/week/${closedWs}$`));
    await expect(page.getByTestId('week-detail-view')).toBeVisible();
    await expect(page.getByTestId('week-detail-breakdown')).toContainText('40');
    await expect(page.getByTestId('week-detail-breakdown')).toContainText('34');
  });

  test('54. Period Heatmap has ZERO overlapping month headers across 32, 46, 64, 80 weeks at 390px, shows preview, and clicks through to /today?date=', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await skipOnboarding(page, 'ar');

    const nowIso = new Date().toISOString();
    const today = localIsoDateOffset(0);
    const currentWs = saturdayWeekStart(today);
    const periodId = '93000000-0000-4000-8000-000000000001';
    const actionId = '93000000-0000-4000-8000-000000000002';

    await seedIndexedDbRows(page, {
      actions: [
        {
          id: actionId,
          user_id: LOCAL_USER_ID,
          goal_id: null,
          measure_type: 'count',
          unit: 'صفحة',
          name: 'قراءة',
          recurrence: 'daily',
          days_of_week: null,
          times_per_week: null,
          interval_days: null,
          interval_anchor: null,
          starts_on: addIsoDays(today, -30),
          input_step: 10,
          is_paused: false,
          paused_until: null,
          sort_order: 0,
          unit_key: 'u_page',
          is_archived: false,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
      action_targets: [
        {
          id: '93000000-0000-4000-8000-000000000003',
          user_id: LOCAL_USER_ID,
          action_id: actionId,
          effective_from: addIsoDays(today, -30),
          weekly_target: 70,
          points_weight: 1,
          created_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
    });

    for (const targetWeeks of [32, 46, 64, 80]) {
      const startsOn = addIsoDays(currentWs, -(targetWeeks - 1) * 7);
      const endsOn = addIsoDays(currentWs, 6);

      await seedIndexedDbRows(page, {
        periods: [
          {
            id: periodId,
            user_id: LOCAL_USER_ID,
            name: `فترة ${targetWeeks} أسبوعًا`,
            starts_on: startsOn,
            ends_on: endsOn,
            sort_order: 0,
            note: null,
            main_goal_id: null,
            is_archived: false,
            created_at: nowIso,
            updated_at: nowIso,
            deleted_at: null,
            server_updated_at: nowIso,
            sync_seq: 0,
          },
        ],
      });

      await page.goto('/ar/progress');
      const grid = page.getByTestId('heatmap-grid');
      await expect(grid).toBeVisible();
      await expect(grid).toHaveAttribute('data-week-count', String(targetWeeks));
      const expectedStep = targetWeeks <= 60 ? '2' : '3';
      await expect(grid).toHaveAttribute('data-month-step', expectedStep);

      const overlaps = await page.evaluate(() => {
        const headers = Array.from(
          document.querySelectorAll<HTMLElement>(
            '[data-testid="heatmap-month-header"]',
          ),
        );
        const rects = headers.map((el) => {
          const r = el.getBoundingClientRect();
          return {
            text: (el.textContent ?? '').trim(),
            left: r.left,
            right: r.right,
          };
        });
        const issues: string[] = [];
        for (let i = 0; i < rects.length; i++) {
          for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i]!;
            const b = rects[j]!;
            const overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            if (overlap > 0.5) {
              issues.push(
                `"${a.text}" [${a.left.toFixed(1)},${a.right.toFixed(1)}] overlaps "${b.text}" [${b.left.toFixed(1)},${b.right.toFixed(1)}] by ${overlap.toFixed(1)}px`,
              );
            }
          }
        }
        return issues;
      });
      expect(overlaps, `Month header overlap for ${targetWeeks} weeks`).toEqual([]);
    }

    // Hover/focus shows day preview and clicking a past cell opens /today?date=YYYY-MM-DD
    const pastDate = addIsoDays(today, -3);
    const pastCell = page.getByTestId(`heatmap-cell-${pastDate}`);
    await pastCell.scrollIntoViewIfNeeded();
    await pastCell.focus();
    await expect(page.getByTestId('heatmap-day-preview')).toBeVisible();
    await pastCell.click();
    await expect(page).toHaveURL(new RegExp(`/ar/today\\?date=${pastDate}$`));
    await expect(page.getByTestId('today-screen')).toContainText(pastDate);
  });

  test('55. Obstacles screen (/progress/obstacles) displays all 5 reasons sorted by days with neutral bars', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');

    const nowIso = new Date().toISOString();
    const today = localIsoDateOffset(0);
    const marks = [
      { d: -1, r: 'travel' },
      { d: -2, r: 'travel' },
      { d: -3, r: 'travel' },
      { d: -4, r: 'busy' },
      { d: -5, r: 'busy' },
      { d: -6, r: 'illness' },
      { d: -7, r: 'other' },
      { d: -8, r: 'none' },
    ];

    await seedIndexedDbRows(page, {
      day_marks: marks.map((m, idx) => ({
        id: `94000000-0000-4000-8000-00000000000${idx + 1}`,
        user_id: LOCAL_USER_ID,
        day_date: addIsoDays(today, m.d),
        kind: 'justified',
        reason: m.r,
        note: null,
        created_at: nowIso,
        updated_at: nowIso,
        deleted_at: null,
        server_updated_at: nowIso,
        sync_seq: 0,
      })),
    });

    await page.goto('/ar/progress');
    await page.getByTestId('progress-obstacles-toggle').click();
    await page.getByTestId('open-obstacles-screen').click();
    await expect(page).toHaveURL(/\/ar\/progress\/obstacles$/);
    await expect(page.getByTestId('obstacles-view')).toBeVisible();
    await expect(page.getByTestId('obstacles-total-days')).toHaveText('8');

    // Verify ALL 5 reasons rendered in descending order by day count
    const barOrder = await page
      .locator('[data-testid^="obstacle-bar-row-"]')
      .evaluateAll((els) =>
        els.map((el) => el.getAttribute('data-testid')),
      );
    expect(barOrder[0]).toBe('obstacle-bar-row-travel');
    expect(barOrder[1]).toBe('obstacle-bar-row-busy');
    expect(barOrder).toHaveLength(5);
    expect(barOrder).toContain('obstacle-bar-row-illness');
    expect(barOrder).toContain('obstacle-bar-row-other');
    expect(barOrder).toContain('obstacle-bar-row-none');

    // Zero red classes in obstacles chart
    const hasRed = await page
      .getByTestId('obstacles-chart-card')
      .evaluate((el) =>
        /\b(?:text|bg|border|ring)-red-|#(?:ef4444|dc2626|f43f5e)\b/i.test(
          el.outerHTML,
        ),
      );
    expect(hasRed).toBe(false);
  });

  test('56. Negative Habits E2E (§12): hidden when empty, create (Arabic weight), 10s Undo, weekly deduction, 0 goal ratio impact, clean streak + coverage, archive-only', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachPageAuditTrackers(page);

    await skipOnboarding(page, 'ar');

    const nowIso = new Date().toISOString();
    const today = localIsoDateOffset(0);
    const goalId = '95000000-0000-4000-8000-000000000001';
    const actionId = '95000000-0000-4000-8000-000000000002';

    await seedIndexedDbRows(page, {
      goals: [
        {
          id: goalId,
          user_id: LOCAL_USER_ID,
          period_id: null,
          parent_goal_id: null,
          name: 'هدف قراءة ثابت النسبة',
          note: null,
          measure_type: 'count',
          unit: 'صفحة',
          total_target: 100,
          deadline: null,
          status: 'active',
          paused_from: null,
          paused_until: null,
          deadline_shifted: false,
          is_favorite: false,
          unit_key: 'u_page',
          sort_order: 0,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
      actions: [
        {
          id: actionId,
          user_id: LOCAL_USER_ID,
          goal_id: goalId,
          measure_type: 'count',
          unit: 'صفحة',
          name: 'قراءة يومية',
          recurrence: 'daily',
          days_of_week: null,
          times_per_week: null,
          interval_days: null,
          interval_anchor: null,
          starts_on: today,
          input_step: 10,
          is_paused: false,
          paused_until: null,
          sort_order: 0,
          unit_key: 'u_page',
          is_archived: false,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
      action_targets: [
        {
          id: '95000000-0000-4000-8000-000000000003',
          user_id: LOCAL_USER_ID,
          action_id: actionId,
          effective_from: today,
          weekly_target: 70,
          points_weight: 1,
          created_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
      action_goal_links: [
        {
          id: '95000000-0000-4000-8000-000000000004',
          user_id: LOCAL_USER_ID,
          action_id: actionId,
          goal_id: goalId,
          from_date: today,
          to_date: null,
          created_at: nowIso,
          updated_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
      logs: [
        {
          id: '95000000-0000-4000-8000-000000000005',
          user_id: LOCAL_USER_ID,
          action_id: actionId,
          stage_id: null,
          log_date: today,
          logged_at: nowIso,
          server_at: nowIso,
          quantity: 10,
          kind: 'entry',
          source: 'manual',
          supersedes: [],
          scope: null,
          voided: false,
          voided_at: null,
          edited_at: null,
          seq: 1,
          note: null,
          client_mutation_id: null,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
    });

    // 1. Hidden on Today when 0 active negative habits
    await page.goto('/ar/today');
    await expect(page.getByTestId('today-negatives-section')).toHaveCount(0);
    await expect(page.getByTestId('summary-week-points')).toContainText('10 من 70');
    const todayDoneBefore = await page
      .getByTestId('summary-today-done')
      .textContent();

    // 2. Create in Habits (rejects weight 0; accepts Arabic numeral ٢)
    await page.goto('/ar/habits');
    await expect(page.getByTestId('habits-negatives-section')).toBeVisible();
    await page.getByTestId('negatives-new-btn').click();
    await page.getByTestId('negatives-form-name').fill('سهر بعد منتصف الليل');
    await page.getByTestId('negatives-form-weight').fill('0');
    await page.getByTestId('negatives-form-submit').click();
    await expect(page.getByTestId('negatives-form-error')).toBeVisible();

    await page.getByTestId('negatives-form-weight').fill('٢');
    await page.getByTestId('negatives-form-submit').click();
    await expect(page.getByTestId('negatives-active-list')).toContainText(
      'سهر بعد منتصف الليل',
    );
    const negRow = page.locator('[data-negative-name="سهر بعد منتصف الليل"]').first();
    const negId = (await negRow.getAttribute('data-testid'))!.replace(
      'negatives-row-',
      '',
    );
    // Delete button IS available before any occurrence exists
    await expect(page.getByTestId(`negatives-delete-${negId}`)).toBeVisible();

    // 3. Appears on Today, tap 'وقعت', verify 10s Undo restores clean state
    await page.goto('/ar/today');
    await expect(page.getByTestId('today-negatives-section')).toBeVisible();
    const occurredBtn = page.getByTestId(`today-negative-occurred-${negId}`);
    await occurredBtn.click();
    await expect(occurredBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('summary-week-points')).toContainText('8 من 70');
    await expect(page.getByTestId('undo-toast')).toBeVisible();

    await page.getByTestId('undo-toast-action').click();
    await expect(occurredBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('summary-week-points')).toContainText('10 من 70');

    // 4. Tap 'وقعت' again + add reason & note (custom Select!)
    await occurredBtn.click();
    await expect(occurredBtn).toHaveAttribute('aria-pressed', 'true');
    await selectCustomOption(page, `today-negative-reason-${negId}`, 'busy');
    await page.getByTestId(`today-negative-note-${negId}`).fill('جلسة عمل طويلة');
    await page.getByTestId(`today-negative-save-context-${negId}`).click();
    await expect(page.getByTestId('undo-toast')).toContainText('تم حفظ سياق');

    // Reload to verify exact IndexedDB persistence of reason & note
    await page.reload();
    await expect(page.getByTestId(`today-negative-reason-${negId}`)).toHaveAttribute(
      'data-value',
      'busy',
    );
    await expect(page.getByTestId(`today-negative-note-${negId}`)).toHaveValue(
      'جلسة عمل طويلة',
    );

    // Zero red classes inside Today negatives section
    const hasRedNeg = await page
      .getByTestId('today-negatives-section')
      .evaluate((el) =>
        /\b(?:text|bg|border|ring)-red-|#(?:ef4444|dc2626|f43f5e)\b/i.test(
          el.outerHTML,
        ),
      );
    expect(hasRedNeg).toBe(false);

    // 5. Verify weekly deduction in Progress while Today action count is unaffected
    await expect(page.getByTestId('summary-week-points')).toContainText('8 من 70');
    await expect(page.getByTestId('summary-today-done')).toHaveText(
      todayDoneBefore ?? '',
    );
    await page.goto('/ar/progress');
    await expect(page.getByTestId('progress-points-breakdown')).toContainText(
      'أفعال 10 − سلبيات 2 = 8 من 70',
    );

    // 6. Linked Goal ratio is STILL 10% (100% unchanged per §12.7)
    await page.goto(`/ar/goals/${goalId}`);
    await expect(page.getByTestId('goal-detail-ratio-value')).toContainText('10%');

    // 7. Habits screen shows Clean Streak + Recording Coverage and enforces archive-only once history exists
    await page.goto('/ar/habits');
    await expect(page.getByTestId(`negatives-streak-${negId}`)).toContainText(
      'سلسلة نظيفة:',
    );
    await expect(page.getByTestId(`negatives-streak-${negId}`)).toContainText(
      'سجّلت قرارك في',
    );
    await expect(page.getByTestId(`negatives-delete-${negId}`)).toHaveCount(0);
    await expect(page.getByTestId(`negatives-archive-only-${negId}`)).toBeVisible();

    // Archive removes it from Today and places it under collapsed archived section
    await page.getByTestId(`negatives-archive-${negId}`).click();
    await expect(page.getByTestId('negatives-archived-section')).toBeVisible();
    await page.goto('/ar/today');
    await expect(page.getByTestId('today-negatives-section')).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('57. Direct-GET week detail routes return HTTP 200 and Arabic BiDi cells keep RTL direction', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors, externalRequests } =
      attachPageAuditTrackers(page);

    await page.setViewportSize({ width: 1280, height: 800 });
    await skipOnboarding(page, 'ar');

    const nowIso = new Date().toISOString();
    const today = localIsoDateOffset(0);
    const currentWs = saturdayWeekStart(today);
    const actionId = '97000000-0000-4000-8000-000000000001';

    await seedIndexedDbRows(page, {
      actions: [
        {
          id: actionId,
          user_id: LOCAL_USER_ID,
          goal_id: null,
          measure_type: 'count',
          unit: 'صفحة',
          name: 'قراءة أسبوعية',
          recurrence: 'daily',
          days_of_week: null,
          times_per_week: null,
          interval_days: null,
          interval_anchor: null,
          starts_on: addIsoDays(currentWs, -14),
          input_step: 10,
          is_paused: false,
          paused_until: null,
          sort_order: 0,
          unit_key: 'u_page',
          is_archived: false,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
      action_targets: [
        {
          id: '97000000-0000-4000-8000-000000000002',
          user_id: LOCAL_USER_ID,
          action_id: actionId,
          effective_from: addIsoDays(currentWs, -14),
          weekly_target: 70,
          points_weight: 1,
          created_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
    });

    // Direct GET on both locales must return HTTP 200 (never 500) and render week-detail-view
    const arWeekResp = await page.goto('/ar/progress/week/2026-12-26');
    expect(arWeekResp?.status()).toBe(200);
    await expect(page.getByTestId('week-detail-view')).toBeVisible();

    const enWeekResp = await page.goto('/en/progress/week/2026-12-26');
    expect(enWeekResp?.status()).toBe(200);
    await expect(page.getByTestId('week-detail-view')).toBeVisible();

    // Desktop 8-week table on /ar/progress must NOT apply direction:ltr over Arabic text
    await page.goto('/ar/progress');
    const table = page.getByTestId('eight-weeks-table');
    await expect(table).toBeVisible();

    const ltrArabicViolations = await page.evaluate(() => {
      const arabicRe = /[\u0600-\u06FF]/;
      const issues: string[] = [];
      const tableEl = document.querySelector('[data-testid="eight-weeks-table"]');
      if (!tableEl) return ['MISSING_TABLE'];

      for (const row of tableEl.querySelectorAll('tbody tr')) {
        const weekCell = row.querySelector('td:nth-child(1)');
        const completedCell = row.querySelector('td:nth-child(5)');
        for (const cell of [weekCell, completedCell]) {
          if (!cell) continue;
          const nodes = [cell, ...cell.querySelectorAll<HTMLElement>('*')];
          for (const node of nodes) {
            const directText = Array.from(node.childNodes)
              .filter((n) => n.nodeType === Node.TEXT_NODE)
              .map((n) => n.textContent ?? '')
              .join('')
              .trim();
            if (!directText || !arabicRe.test(directText)) continue;
            const cs = getComputedStyle(node);
            if (cs.direction === 'ltr') {
              issues.push(`${node.tagName}["${directText}"] has direction:ltr`);
            }
          }
        }
      }
      return issues;
    });

    expect(ltrArabicViolations).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });
});
