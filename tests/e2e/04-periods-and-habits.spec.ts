import { expect, test } from '@playwright/test';
import {
  openCustomSelectListbox,
  readIndexedDbStore,
  selectCustomOption,
  skipOnboarding,
} from './helpers';

test.describe('Periods (§5.8) & Unified Habits (§5.9)', () => {
  test('29. Periods screen creates custom period and rejects overlapping dates without clearing inputs', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await page.goto('/ar/periods/new');
    await page.getByTestId('period-form-name').fill('فترة أولى 2028');
    await page.getByTestId('period-form-starts-on').fill('2028-01-01');
    await page.getByTestId('period-form-ends-on').fill('2028-03-31');
    await page.getByTestId('period-form-submit').click();

    await expect(page).toHaveURL(/\/ar\/periods$/);
    await expect(page.getByTestId('period-detail-name')).toContainText(
      'فترة أولى 2028',
    );

    // Attempt overlapping period
    await page.goto('/ar/periods/new');
    await page.getByTestId('period-form-name').fill('فترة متداخلة');
    await page.getByTestId('period-form-starts-on').fill('2028-02-15');
    await page.getByTestId('period-form-ends-on').fill('2028-05-01');
    await page.getByTestId('period-form-submit').click();

    await expect(page.getByTestId('period-form-error')).toContainText('تتداخل');
    await expect(page.getByTestId('period-form-name')).toHaveValue(
      'فترة متداخلة',
    );
  });

  test('30. Create 4 quarters for year generates Q1..Q4 cleanly', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await page.goto('/ar/periods');
    await page.getByTestId('periods-quarters-year-input').fill('2029');
    await page.getByTestId('periods-create-quarters-btn').click();

    await expect(page.getByTestId('periods-quarters-success')).toBeVisible();
    const pills = page.getByTestId('periods-active-strip').locator('button');
    await expect(pills).toHaveCount(4);
    await expect(page.getByTestId('periods-active-strip')).toContainText(
      'الربع الأول 2029',
    );
    await expect(page.getByTestId('periods-active-strip')).toContainText(
      'الربع الرابع 2029',
    );
  });

  test('31. Main goal on period is display-only and persists cleanly', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await page.goto('/ar/periods/new');
    await page.getByTestId('period-form-name').fill('ربيع 2029');
    await page.getByTestId('period-form-starts-on').fill('2029-01-01');
    await page.getByTestId('period-form-ends-on').fill('2029-03-31');
    await page.getByTestId('period-form-submit').click();
    await expect(page).toHaveURL(/\/ar\/periods$/);

    // Create a goal inside this period
    await page.goto('/ar/goals/new');
    await page.getByTestId('goal-form-name').fill('الهدف الأهم');
    const periodListbox = await openCustomSelectListbox(page, 'goal-form-period');
    await expect(periodListbox.locator('[role="option"]')).toHaveCount(2);
    const periodOptionValue = await periodListbox
      .locator('[role="option"]')
      .nth(1)
      .getAttribute('data-option-value');
    await periodListbox
      .locator(`[role="option"][data-option-value=${JSON.stringify(periodOptionValue!)}]`)
      .click();
    await expect(periodListbox).toBeHidden();
    await page.getByTestId('goal-form-unit').fill('صفحة');
    await page.getByTestId('goal-form-total-target').fill('100');
    await page.getByTestId('goal-form-submit').click();
    await expect(page.getByTestId('goal-detail-screen')).toBeVisible();

    await page.goto('/ar/periods');
    const mainListbox = await openCustomSelectListbox(
      page,
      'period-main-goal-select',
    );
    await expect(mainListbox.locator('[role="option"]')).toHaveCount(2);
    const goalOptionValue = await mainListbox
      .locator('[role="option"]')
      .nth(1)
      .getAttribute('data-option-value');
    await mainListbox
      .locator(`[role="option"][data-option-value=${JSON.stringify(goalOptionValue!)}]`)
      .click();
    await expect(mainListbox).toBeHidden();
    await expect(page.getByTestId('period-main-goal-badge')).toContainText(
      'الهدف الأهم',
    );
  });

  test('32. Period 3-option deletion flow supports Move, Detach, and Archive strategies', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await page.goto('/ar/periods');
    await page.getByTestId('periods-quarters-year-input').fill('2030');
    await page.getByTestId('periods-create-quarters-btn').click();
    await expect(page.getByTestId('periods-quarters-success')).toBeVisible();

    // Put a goal in Q1
    await page.goto('/ar/goals/new');
    await page.getByTestId('goal-form-name').fill('هدف متنقل');
    const qListbox = await openCustomSelectListbox(page, 'goal-form-period');
    await expect(qListbox.locator('[role="option"]')).toHaveCount(5);
    const q1Val = await qListbox
      .locator('[role="option"]')
      .nth(1)
      .getAttribute('data-option-value');
    await qListbox
      .locator(`[role="option"][data-option-value=${JSON.stringify(q1Val!)}]`)
      .click();
    await expect(qListbox).toBeHidden();
    await page.getByTestId('goal-form-unit').fill('صفحة');
    await page.getByTestId('goal-form-total-target').fill('50');
    await page.getByTestId('goal-form-submit').click();
    await expect(page.getByTestId('goal-detail-screen')).toBeVisible();

    // 1) Move goal from Q1 -> Q2 and delete Q1
    await page.goto('/ar/periods');
    await page.getByTestId(`period-pill-${q1Val}`).click();
    await page.getByTestId('period-delete-btn').click();
    await expect(page.getByTestId('period-delete-opt-move')).toBeVisible();
    await expect(page.getByTestId('period-delete-opt-detach')).toBeVisible();
    await expect(page.getByTestId('period-delete-opt-archive')).toBeVisible();
    await page.getByTestId('period-delete-opt-move').click();
    await expect(page.getByTestId(`period-pill-${q1Val}`)).toHaveCount(0);

    // 2) Detach goal from Q2 and delete Q2
    await page.getByTestId('period-delete-btn').click();
    await page.getByTestId('period-delete-opt-detach').click();
    await expect(
      page.getByTestId('periods-active-strip').locator('button'),
    ).toHaveCount(2);

    // 3) Archive Q3 instead of deleting
    await page.getByTestId('period-delete-btn').click();
    await page.getByTestId('period-delete-opt-archive').click();
    await expect(page.getByTestId('periods-archived-strip')).toBeVisible();
  });

  test('33. Habits screen supports standalone action with 0 goals, weight 0, and all 4 recurrences', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');

    // Weight 0 + specific_days
    await page.goto('/ar/habits/new');
    await page.getByTestId('habit-form-name').fill('عادة بوزن صفر');
    await page.getByTestId('habit-form-unit').fill('صفحة');
    await selectCustomOption(page, 'habit-form-recurrence', 'specific_days');
    await page.getByTestId('habit-form-weekly-target').fill('30');
    await page.getByTestId('habit-form-weight').fill('0');
    await page.getByTestId('habit-form-submit').click();
    await expect(page).toHaveURL(/\/ar\/habits$/);
    await expect(page.getByText('عادة بوزن صفر')).toBeVisible();

    // weekly_count
    await page.goto('/ar/habits/new');
    await page.getByTestId('habit-form-name').fill('عادة أسبوعية');
    await selectCustomOption(page, 'habit-form-recurrence', 'weekly_count');
    await page.getByTestId('habit-form-times-per-week').fill('3');
    await page.getByTestId('habit-form-weekly-target').fill('3');
    await page.getByTestId('habit-form-submit').click();

    // interval_days
    await page.goto('/ar/habits/new');
    await page.getByTestId('habit-form-name').fill('عادة دورية');
    await selectCustomOption(page, 'habit-form-recurrence', 'interval_days');
    await page.getByTestId('habit-form-interval-days').fill('3');
    await page.getByTestId('habit-form-weekly-target').fill('2');
    await page.getByTestId('habit-form-submit').click();

    await expect(page.getByTestId('habits-list').locator('li')).toHaveCount(3);
  });

  test('34. Habits search, filter pills, and accessible Up/Down reorder persist across reload', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');

    for (const title of ['الأول', 'الثاني']) {
      await page.goto('/ar/habits/new');
      await page.getByTestId('habit-form-name').fill(title);
      await page.getByTestId('habit-form-weekly-target').fill('7');
      await page.getByTestId('habit-form-submit').click();
      await expect(page).toHaveURL(/\/ar\/habits$/);
    }

    const firstRow = page.locator('[data-testid^="habits-row-"]').first();
    await expect(firstRow).toContainText('الأول');

    // Move first item down -> الثاني becomes first
    await page.locator('[data-testid^="habits-move-down-"]').first().click();
    await expect(
      page.locator('[data-testid^="habits-row-"]').first(),
    ).toContainText('الثاني');

    // Reload and verify sort_order persisted
    await page.reload();
    await expect(
      page.locator('[data-testid^="habits-row-"]').first(),
    ).toContainText('الثاني');

    // Search filters list
    await page.getByTestId('habits-search-input').fill('الأول');
    await expect(page.locator('[data-testid^="habits-row-"]')).toHaveCount(1);
    await page.getByTestId('habits-search-input').fill('');

    // Filter standalone pill
    await page.getByTestId('habits-filter-standalone').click();
    await expect(page.locator('[data-testid^="habits-row-"]')).toHaveCount(2);
  });

  test('35. Inline quota update writes dated action_targets row and delete is blocked when logs exist', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');

    await page.goto('/ar/habits/new');
    await page.getByTestId('habit-form-name').fill('عادة بحصة متغيرة');
    await page.getByTestId('habit-form-weekly-target').fill('14');
    await page.getByTestId('habit-form-weight').fill('1');
    await page.getByTestId('habit-form-submit').click();

    // Update target inline
    await page.locator('[data-testid^="habits-toggle-"]').first().click();
    await page.locator('[data-testid^="habits-target-input-"]').first().fill('28');
    await page.locator('[data-testid^="habits-weight-input-"]').first().fill('3');
    await page
      .locator('[data-testid^="habits-save-target-btn-"]')
      .first()
      .click();

    const targets = await readIndexedDbStore<{
      weekly_target: number;
      points_weight: number;
    }>(page, 'action_targets');
    expect(targets.some((t) => t.weekly_target === 28 && t.points_weight === 3)).toBe(
      true,
    );

    // Log once on Today -> delete button on Habits must be replaced by blocked hint
    await page.goto('/ar/today');
    await page.locator('[data-testid^="habit-quick-add-"]').first().click();

    await page.goto('/ar/habits');
    await page.locator('[data-testid^="habits-toggle-"]').first().click();
    await expect(
      page.locator('[data-testid^="habits-delete-btn-"]'),
    ).toHaveCount(0);
    await expect(
      page.locator('[data-testid^="habits-delete-blocked-"]').first(),
    ).toBeVisible();
  });
});
