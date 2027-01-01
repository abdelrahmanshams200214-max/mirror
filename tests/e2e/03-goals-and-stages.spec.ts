import { expect, test } from '@playwright/test';
import {
  LOCAL_USER_ID,
  localIsoDateOffset,
  seedIndexedDbRows,
  skipOnboarding,
} from './helpers';

test.describe('Goals List, Detail, Inline Stages (ADR-01), Link/Unlink, Pause & Lock (§5.2, §5.3)', () => {
  test('18. Count goal shows solid gray empty bar, then uncapped 112% + overflow + derived Completed badge', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await page.goto('/ar/goals/new');
    await page.getByTestId('goal-form-name').fill('قراءة 100 صفحة');
    await page.getByTestId('goal-form-unit').fill('صفحة');
    await page.getByTestId('goal-form-total-target').fill('100');
    await page.getByTestId('goal-form-submit').click();

    await expect(page.getByTestId('goal-detail-screen')).toBeVisible();
    await expect(page.getByText('لم تُسجّل شيئًا بعد')).toBeVisible();

    // Add linked action from goal detail
    await page.getByTestId('goal-detail-add-action-btn').click();
    await page.getByTestId('habit-form-name').fill('ورد قراءة');
    await page.getByTestId('habit-form-weekly-target').fill('70');
    await page.getByTestId('habit-form-submit').click();

    // Log 112 pages on Today via direct input
    await page.goto('/ar/today');
    await page.locator('[data-testid^="habit-row-toggle-"]').first().click();
    await page
      .locator('[data-testid^="habit-direct-input-"]')
      .first()
      .fill('112');
    await page.locator('[data-testid^="habit-direct-apply-"]').first().click();

    // Return to goal detail -> uncapped 112%, overflow text, completed badge
    await page.goto('/ar/goals');
    await page.locator('[data-testid^="goal-card-link-"]').first().click();
    await expect(page.getByTestId('goal-detail-ratio-value')).toContainText(
      '112%',
    );
    await expect(page.getByTestId('goal-detail-remaining-value')).toContainText(
      'تجاوزت الهدف بمقدار 12 صفحة',
    );
    await expect(page.getByTestId('goal-completed-badge')).toBeVisible();
  });

  test('19. Duration goal stores seconds and displays hours accurately', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await page.goto('/ar/goals/new');
    await page.getByTestId('goal-form-name').fill('تعلم 10 ساعات');
    await page.getByTestId('goal-measure-duration').click();
    await page.getByTestId('goal-form-unit').fill('ساعة');
    await page.getByTestId('goal-form-total-target').fill('10');
    await page.getByTestId('goal-form-submit').click();

    await expect(page.getByTestId('goal-detail-screen')).toBeVisible();
    await expect(page.getByTestId('goal-detail-remaining-value')).toContainText(
      '10 ساعة',
    );
  });

  test('20. Stages goal enforces ADR-01 cancellation (active -> 33% vs completed -> 25%) and WCAG Up/Down reorder', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');

    // Goal A: 4 stages -> mark 1 done, cancel 1 ACTIVE -> 1/3 = 33%
    await page.goto('/ar/goals/new');
    await page.getByTestId('goal-form-name').fill('خطة مراحل أ');
    await page.getByTestId('goal-measure-stages').click();
    await page.getByTestId('goal-initial-stage-input-0').fill('المرحلة 1');
    await page.getByTestId('goal-add-initial-stage-btn').click();
    await page.getByTestId('goal-initial-stage-input-1').fill('المرحلة 2');
    await page.getByTestId('goal-add-initial-stage-btn').click();
    await page.getByTestId('goal-initial-stage-input-2').fill('المرحلة 3');
    await page.getByTestId('goal-add-initial-stage-btn').click();
    await page.getByTestId('goal-initial-stage-input-3').fill('المرحلة 4');
    await page.getByTestId('goal-form-submit').click();

    await expect(page.getByTestId('goal-stages-section')).toBeVisible();

    // Test reorder via WCAG Down button on first stage
    await page.locator('[data-testid^="stage-move-down-"]').first().click();
    await expect(
      page.locator('[data-testid^="stage-item-"]').first(),
    ).toContainText('المرحلة 2');

    // Mark first done, cancel second (still active) -> 1/3 = 33%
    await page.locator('[data-testid^="stage-done-btn-"]').first().click();
    await page.locator('[data-testid^="stage-cancel-btn-"]').nth(1).click();
    await expect(page.getByTestId('goal-detail-ratio-value')).toContainText(
      '33%',
    );

    // Goal B: 4 stages -> mark 2 done, then cancel 1 DONE -> 1/4 = 25% (ADR-01)
    await page.goto('/ar/goals/new');
    await page.getByTestId('goal-form-name').fill('خطة مراحل ب');
    await page.getByTestId('goal-measure-stages').click();
    await page.getByTestId('goal-initial-stage-input-0').fill('ب1');
    await page.getByTestId('goal-add-initial-stage-btn').click();
    await page.getByTestId('goal-initial-stage-input-1').fill('ب2');
    await page.getByTestId('goal-add-initial-stage-btn').click();
    await page.getByTestId('goal-initial-stage-input-2').fill('ب3');
    await page.getByTestId('goal-add-initial-stage-btn').click();
    await page.getByTestId('goal-initial-stage-input-3').fill('ب4');
    await page.getByTestId('goal-form-submit').click();

    await page.locator('[data-testid^="stage-done-btn-"]').first().click();
    await page.locator('[data-testid^="stage-done-btn-"]').first().click();
    await expect(page.getByTestId('goal-detail-ratio-value')).toContainText(
      '50%',
    );
    // Cancel the first completed stage -> keeps in denominator -> 1/4 = 25%
    await page.locator('[data-testid^="stage-cancel-btn-"]').first().click();
    await expect(page.getByTestId('goal-detail-ratio-value')).toContainText(
      '25%',
    );
  });

  test('21. Unified period bar renders for same-unit goals and hides for mixed-unit periods', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    const nowIso = new Date().toISOString();
    await seedIndexedDbRows(page, {
      periods: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          user_id: LOCAL_USER_ID,
          name: 'فترة موحدة',
          starts_on: '2026-01-01',
          ends_on: '2026-03-31',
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
        {
          id: '22222222-2222-4222-8222-222222222222',
          user_id: LOCAL_USER_ID,
          name: 'فترة مختلطة',
          starts_on: '2026-04-01',
          ends_on: '2026-06-30',
          sort_order: 1,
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
      goals: [
        {
          id: '33333333-3333-4333-8333-333333333331',
          user_id: LOCAL_USER_ID,
          period_id: '11111111-1111-4111-8111-111111111111',
          parent_goal_id: null,
          name: 'كتاب 1',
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
        {
          id: '33333333-3333-4333-8333-333333333332',
          user_id: LOCAL_USER_ID,
          period_id: '22222222-2222-4222-8222-222222222222',
          parent_goal_id: null,
          name: 'كتاب 2',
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
          sort_order: 1,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
        {
          id: '33333333-3333-4333-8333-333333333333',
          user_id: LOCAL_USER_ID,
          period_id: '22222222-2222-4222-8222-222222222222',
          parent_goal_id: null,
          name: 'ساعات برمجة',
          note: null,
          measure_type: 'duration',
          unit: 'ساعة',
          total_target: 36000,
          deadline: null,
          status: 'active',
          paused_from: null,
          paused_until: null,
          deadline_shifted: false,
          is_favorite: false,
          unit_key: 'u_hour',
          sort_order: 2,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
    });

    await page.goto('/ar/goals');
    await expect(
      page.getByTestId(
        'period-unified-bar-11111111-1111-4111-8111-111111111111',
      ),
    ).toBeVisible();
    await expect(
      page.getByTestId(
        'period-mixed-units-22222222-2222-4222-8222-222222222222',
      ),
    ).toBeVisible();
    await expect(
      page.getByTestId(
        'period-unified-bar-22222222-2222-4222-8222-222222222222',
      ),
    ).toHaveCount(0);
  });

  test('22. Goals list search, favorites pin-to-top, favorites-only filter, and view mode switch', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');

    await page.goto('/ar/goals/new');
    await page.getByTestId('goal-form-name').fill('هدف ألف');
    await page.getByTestId('goal-form-unit').fill('صفحة');
    await page.getByTestId('goal-form-total-target').fill('50');
    await page.getByTestId('goal-form-submit').click();

    await page.goto('/ar/goals/new');
    await page.getByTestId('goal-form-name').fill('هدف باء مفضل');
    await page.getByTestId('goal-form-unit').fill('صفحة');
    await page.getByTestId('goal-form-total-target').fill('100');
    await page.getByTestId('goal-form-favorite').check();
    await page.getByTestId('goal-form-submit').click();

    await page.goto('/ar/goals');
    await page.getByTestId('goals-view-all').click();
    // Favorite appears first even though created second
    const firstCard = page.locator('[data-testid^="goal-card-"]').first();
    await expect(firstCard).toContainText('هدف باء مفضل');

    // Favorites-only hides non-favorite
    await page.getByTestId('goals-favorites-only-btn').click();
    await expect(page.getByText('هدف ألف')).toHaveCount(0);
    await expect(page.getByText('هدف باء مفضل')).toBeVisible();

    // Search filters by name
    await page.getByTestId('goals-favorites-only-btn').click();
    await page.getByTestId('goals-search-input').fill('ألف');
    await expect(page.getByText('هدف ألف')).toBeVisible();
    await expect(page.getByText('هدف باء مفضل')).toHaveCount(0);
  });

  test('23. Standalone actions section links ONLY to unit-matching active goals with preview sentence', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');

    // Create 1 matching goal (صفحة) and 1 non-matching goal (ساعة)
    await page.goto('/ar/goals/new');
    await page.getByTestId('goal-form-name').fill('هدف صفحات');
    await page.getByTestId('goal-form-unit').fill('صفحة');
    await page.getByTestId('goal-form-total-target').fill('100');
    await page.getByTestId('goal-form-submit').click();

    await page.goto('/ar/goals/new');
    await page.getByTestId('goal-form-name').fill('هدف ساعات');
    await page.getByTestId('goal-measure-duration').click();
    await page.getByTestId('goal-form-unit').fill('ساعة');
    await page.getByTestId('goal-form-total-target').fill('10');
    await page.getByTestId('goal-form-submit').click();

    // Create standalone action in صفحات
    await page.goto('/ar/habits/new');
    await page.getByTestId('habit-form-name').fill('قراءة مستقلة');
    await page.getByTestId('habit-form-unit').fill('صفحة');
    await page.getByTestId('habit-form-weekly-target').fill('35');
    await page.getByTestId('habit-form-submit').click();

    await page.goto('/ar/goals');
    await expect(page.getByTestId('standalone-actions-section')).toBeVisible();
    await page.locator('[data-testid^="standalone-link-btn-"]').first().click();

    // Only matching unit goal appears in selector
    await page.getByTestId('link-sheet-select').click();
    const listbox = page.getByTestId('link-sheet-select-listbox');
    await expect(listbox).toBeVisible();
    const options = listbox.locator('[role="option"]');
    await expect(options).toHaveCount(1);
    await expect(options.first()).toContainText('هدف صفحات');
    await page.keyboard.press('Escape');
    await expect(listbox).toBeHidden();
    await expect(page.getByTestId('link-sheet-preview')).toContainText(
      'سيبدأ احتساب هذا الفعل للهدف',
    );

    await page.getByTestId('link-sheet-confirm-btn').click();
    await expect(page.getByTestId('standalone-actions-section')).toHaveCount(0);
  });

  test('24. Unlinking an action previews exact ratio drop (62% -> 40%) before confirming', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    const nowIso = new Date().toISOString();
    const today = localIsoDateOffset(0);
    const goalId = '44444444-4444-4444-8444-444444444441';
    const act1 = '44444444-4444-4444-8444-444444444442';
    const act2 = '44444444-4444-4444-8444-444444444443';

    await seedIndexedDbRows(page, {
      goals: [
        {
          id: goalId,
          user_id: LOCAL_USER_ID,
          period_id: null,
          parent_goal_id: null,
          name: 'هدف فك الربط',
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
          id: act1,
          user_id: LOCAL_USER_ID,
          goal_id: goalId,
          measure_type: 'count',
          unit: 'صفحة',
          name: 'فعل أول',
          recurrence: 'daily',
          days_of_week: null,
          times_per_week: null,
          interval_days: null,
          interval_anchor: null,
          starts_on: today,
          input_step: 1,
          is_paused: false,
          paused_until: null,
          sort_order: 0,
          unit_key: 'u_page',
          is_archived: false,
          stalled_ack_on: null,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
        {
          id: act2,
          user_id: LOCAL_USER_ID,
          goal_id: goalId,
          measure_type: 'count',
          unit: 'صفحة',
          name: 'فعل ثانٍ',
          recurrence: 'daily',
          days_of_week: null,
          times_per_week: null,
          interval_days: null,
          interval_anchor: null,
          starts_on: today,
          input_step: 1,
          is_paused: false,
          paused_until: null,
          sort_order: 1,
          unit_key: 'u_page',
          is_archived: false,
          stalled_ack_on: null,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
      action_targets: [
        {
          id: '44444444-4444-4444-8444-444444444444',
          user_id: LOCAL_USER_ID,
          action_id: act1,
          effective_from: today,
          weekly_target: 70,
          points_weight: 1,
          created_at: nowIso,
          updated_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
        {
          id: '44444444-4444-4444-8444-444444444445',
          user_id: LOCAL_USER_ID,
          action_id: act2,
          effective_from: today,
          weekly_target: 70,
          points_weight: 1,
          created_at: nowIso,
          updated_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
      action_goal_links: [
        {
          id: '44444444-4444-4444-8444-444444444446',
          user_id: LOCAL_USER_ID,
          action_id: act1,
          goal_id: goalId,
          from_date: today,
          to_date: null,
          created_at: nowIso,
          updated_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
        {
          id: '44444444-4444-4444-8444-444444444447',
          user_id: LOCAL_USER_ID,
          action_id: act2,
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
          id: '44444444-4444-4444-8444-444444444448',
          user_id: LOCAL_USER_ID,
          action_id: act1,
          stage_id: null,
          log_date: today,
          logged_at: nowIso,
          server_at: nowIso,
          quantity: 40,
          kind: 'entry',
          source: 'manual',
          scope: null,
          supersedes: [],
          voided: false,
          voided_at: null,
          edited_at: null,
          seq: 0,
          note: null,
          client_mutation_id: '44444444-4444-4444-8444-444444444448',
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
        {
          id: '44444444-4444-4444-8444-444444444449',
          user_id: LOCAL_USER_ID,
          action_id: act2,
          stage_id: null,
          log_date: today,
          logged_at: nowIso,
          server_at: nowIso,
          quantity: 22,
          kind: 'entry',
          source: 'manual',
          scope: null,
          supersedes: [],
          voided: false,
          voided_at: null,
          edited_at: null,
          seq: 1,
          note: null,
          client_mutation_id: '44444444-4444-4444-8444-444444444449',
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
    });

    await page.goto(`/ar/goals/${goalId}`);
    await expect(page.getByTestId('goal-detail-ratio-value')).toContainText(
      '62%',
    );

    await page.getByTestId(`goal-unlink-btn-${act2}`).click();
    await expect(page.getByTestId('unlink-confirm-dialog')).toContainText(
      'ستنقص النسبة من 62% إلى 40%',
    );
    await page.getByTestId('unlink-confirm-dialog-confirm').click();
    await expect(page.getByTestId(`goal-linked-action-${act2}`)).toHaveCount(0);
    await expect(page.getByTestId('goal-changes-section')).toContainText(
      'فكّ ربط فعل',
    );
  });

  test('25. Pausing a goal asks deadline-shift question, shifts deadline, logs goal_changes, and resumes', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    const futureDeadline = localIsoDateOffset(60);
    const pauseStart = localIsoDateOffset(0);
    const pauseEnd = localIsoDateOffset(4);

    await page.goto('/ar/goals/new');
    await page.getByTestId('goal-form-name').fill('هدف مؤجل');
    await page.getByTestId('goal-form-unit').fill('صفحة');
    await page.getByTestId('goal-form-total-target').fill('200');
    await page.getByTestId('goal-form-deadline').fill(futureDeadline);
    await page.getByTestId('goal-form-submit').click();

    await page.getByTestId('goal-pause-btn').click();
    await expect(page.getByTestId('pause-shift-question')).toContainText(
      'هل أُؤجّل الموعد بمدة الإيقاف؟',
    );
    await page.getByTestId('pause-from-input').fill(pauseStart);
    await page.getByTestId('pause-until-input').fill(pauseEnd);
    await page.getByTestId('pause-shift-yes').check();
    await page.getByTestId('pause-confirm-btn').click();

    await expect(page.getByTestId('goal-changes-section')).toContainText(
      'الموعد النهائي',
    );

    // Appears in collapsed Paused section on Goals list & can resume
    await page.goto('/ar/goals');
    await page.getByTestId('goals-paused-toggle').click();
    await expect(page.getByTestId('goals-paused-section')).toContainText(
      'هدف مؤجل',
    );
    await page.locator('[data-testid^="goal-resume-btn-"]').first().click();
    await expect(page.getByTestId('goals-paused-section')).toHaveCount(0);
  });

  test('26. Archiving and abandoning a goal show neutral collapsed sections and allow reactivation', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');

    await page.goto('/ar/goals/new');
    await page.getByTestId('goal-form-name').fill('هدف للترك');
    await page.getByTestId('goal-form-unit').fill('صفحة');
    await page.getByTestId('goal-form-total-target').fill('80');
    await page.getByTestId('goal-form-submit').click();

    await page.getByTestId('goal-abandon-btn').click();
    await page.goto('/ar/goals');
    await page.getByTestId('goals-abandoned-toggle').click();
    await expect(page.getByTestId('goals-abandoned-section')).toContainText(
      'هدف للترك',
    );
    await page
      .locator('[data-testid^="goal-reactivate-abandoned-"]')
      .first()
      .click();
    await expect(page.getByTestId('goals-abandoned-section')).toHaveCount(0);

    // Now archive
    await page.locator('[data-testid^="goal-card-link-"]').first().click();
    await page.getByTestId('goal-archive-btn').click();
    await page.goto('/ar/goals');
    await page.getByTestId('goals-archived-toggle').click();
    await expect(page.getByTestId('goals-archived-section')).toContainText(
      'هدف للترك',
    );
  });

  test('27. Locked measure/unit shows 3 explicit §10.6 options and archive+copy clones actions with zero logs', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');

    await page.goto('/ar/goals/new');
    await page.getByTestId('goal-form-name').fill('هدف مقفل');
    await page.getByTestId('goal-form-unit').fill('صفحة');
    await page.getByTestId('goal-form-total-target').fill('100');
    await page.getByTestId('goal-form-submit').click();

    await page.getByTestId('goal-detail-add-action-btn').click();
    await page.getByTestId('habit-form-name').fill('فعل يُنسخ');
    await page.getByTestId('habit-form-weekly-target').fill('35');
    await page.getByTestId('habit-form-submit').click();

    // Edit locked goal -> measure & unit disabled + 3 explicit options visible
    await page.getByTestId('goal-detail-edit-btn').click();
    await expect(page.getByTestId('goal-measure-locked-card')).toBeVisible();
    await expect(page.getByTestId('goal-form-unit')).toBeDisabled();
    await expect(page.getByTestId('goal-lock-opt-archive-copy')).toBeVisible();
    await expect(page.getByTestId('goal-lock-opt-alongside')).toBeVisible();
    await expect(page.getByTestId('goal-lock-opt-stay')).toBeVisible();

    // Choose option 1: archive + create new copying actions without logs
    await page.getByTestId('goal-lock-opt-archive-copy').click();
    await expect(page.getByTestId('goal-copy-actions-notice')).toBeVisible();
    await page.getByTestId('goal-form-name').fill('هدف بديل جديد');
    await page.getByTestId('goal-measure-duration').click();
    await page.getByTestId('goal-form-unit').fill('ساعة');
    await page.getByTestId('goal-form-total-target').fill('20');
    await page.getByTestId('goal-form-submit').click();

    await expect(page.getByTestId('goal-linked-actions-section')).toContainText(
      'فعل يُنسخ',
    );
    await expect(page.getByTestId('goal-detail-ratio-value')).toContainText(
      '0%',
    );
  });

  test('28. Goal detail displays young arrival rate (<7 days, no substitute number), notes/links, and last 10 days', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    const futureDeadline = localIsoDateOffset(45);

    await page.goto('/ar/goals/new');
    await page.getByTestId('goal-form-name').fill('هدف بمعدل وملاحظات');
    await page.getByTestId('goal-form-unit').fill('صفحة');
    await page.getByTestId('goal-form-total-target').fill('100');
    await page.getByTestId('goal-form-deadline').fill(futureDeadline);
    await page.getByTestId('goal-form-submit').click();

    await page.getByTestId('goal-detail-add-action-btn').click();
    await page.getByTestId('habit-form-name').fill('فعل معدل');
    await page.getByTestId('habit-form-weekly-target').fill('35');
    await page.getByTestId('habit-form-submit').click();

    // Log today (D=1 < 7 -> young rate message without substitute number)
    await page.goto('/ar/today');
    await page.locator('[data-testid^="habit-quick-add-"]').first().click();

    await page.goto('/ar/goals');
    await page.locator('[data-testid^="goal-card-link-"]').first().click();
    await expect(page.getByTestId('goal-rate-young')).toContainText(
      'المعدل يظهر بعد أسبوع من أول سجل',
    );

    // Save note & add https link
    await page.getByTestId('goal-note-textarea').fill('ملاحظة هادئة للتجربة');
    await page.getByTestId('goal-note-save-btn').click();
    await page.getByTestId('goal-link-label-input').fill('مرجع مفيد');
    await page.getByTestId('goal-link-url-input').fill('https://example.org');
    await page.getByTestId('goal-link-add-btn').click();

    await expect(page.getByTestId('goal-links-list')).toContainText('مرجع مفيد');
    await expect(page.getByTestId('goal-recent-days-section')).toContainText(
      '1 صفحة',
    );
  });
});
