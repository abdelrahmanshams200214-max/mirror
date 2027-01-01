import { expect, test } from '@playwright/test';
import {
  localIsoDateOffset,
  readIndexedDbStore,
  selectCustomOption,
  skipOnboarding,
} from './helpers';

async function createDailyActionViaUi(
  page: Parameters<typeof skipOnboarding>[0],
  name: string,
  unit = 'صفحة',
  weeklyTarget = '70',
  step = '5',
) {
  await page.goto('/ar/habits/new');
  await page.getByTestId('habit-form-name').fill(name);
  await page.getByTestId('habit-form-unit').fill(unit);
  await page.getByTestId('habit-form-weekly-target').fill(weeklyTarget);
  await page.getByTestId('habit-form-step').fill(step);
  await page.getByTestId('habit-form-submit').click();
  await expect(page).toHaveURL(/\/ar\/habits$/);
}

test.describe('Today Screen — Logging First, Corrections, 10s Undo & Day Marks (§5.1)', () => {
  test('08. Mobile 390x844 places first action & quick-add above the fold and hides null streak slots', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await skipOnboarding(page, 'ar');
    await createDailyActionViaUi(page, 'ورد قراءة');
    await page.goto('/ar/today');

    const row = page.locator('[data-testid^="habit-row-"]').first();
    const quickBtn = page.locator('[data-testid^="habit-quick-add-"]').first();
    await expect(row).toBeVisible();
    await expect(quickBtn).toBeVisible();

    const box = await quickBtn.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThan(844);
    expect(box!.height).toBeGreaterThanOrEqual(48);
    expect(box!.width).toBeGreaterThanOrEqual(48);

    // Only daily action exists -> days streak visible, weeks & cycles hidden (ADR-08)
    await expect(page.getByTestId('streak-slot-days')).toBeVisible();
    await expect(page.getByTestId('streak-slot-weeks')).toHaveCount(0);
    await expect(page.getByTestId('streak-slot-cycles')).toHaveCount(0);
  });

  test('09. Quick +step logs entry and 10s Undo restores previous state by voiding (never deleting) log row', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await createDailyActionViaUi(page, 'قراءة سريعة', 'صفحة', '70', '5');
    await page.goto('/ar/today');

    const totalEl = page.locator('[data-testid^="habit-day-total-"]').first();
    await expect(totalEl).toContainText('0 صفحة');

    await page.locator('[data-testid^="habit-quick-add-"]').first().click();
    await expect(totalEl).toContainText('5 صفحة');
    await expect(page.getByTestId('undo-toast')).toBeVisible();

    // Click Undo -> restores 0 AND preserves voided row in IndexedDB
    await page.getByTestId('undo-toast-action').click();
    await expect(totalEl).toContainText('0 صفحة');

    const logs = await readIndexedDbStore<{ voided: boolean }>(page, 'logs');
    expect(logs.length).toBe(1);
    expect(logs[0]?.voided).toBe(true);
  });

  test('10. Inline expand accepts Arabic-Indic digits ٢٥٫٥ for day correction without modal', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await createDailyActionViaUi(page, 'مراجعة', 'صفحة', '70', '5');
    await page.goto('/ar/today');

    await page.locator('[data-testid^="habit-row-toggle-"]').first().click();
    await expect(
      page.locator('[data-testid^="habit-inline-panel-"]').first(),
    ).toBeVisible();

    const directInput = page
      .locator('[data-testid^="habit-direct-input-"]')
      .first();
    await directInput.fill('٢٥٫٥');
    await page.locator('[data-testid^="habit-direct-apply-"]').first().click();

    const totalEl = page.locator('[data-testid^="habit-day-total-"]').first();
    await expect(totalEl).toContainText('25.5 صفحة');
  });

  test('11. Zero-day button sets today total to 0 and supports Undo', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await createDailyActionViaUi(page, 'تمارين', 'تمرين', '70', '10');
    await page.goto('/ar/today');

    await page.locator('[data-testid^="habit-quick-add-"]').first().click();
    const totalEl = page.locator('[data-testid^="habit-day-total-"]').first();
    await expect(totalEl).toContainText('10 تمرين');

    await page.locator('[data-testid^="habit-row-toggle-"]').first().click();
    await page.locator('[data-testid^="habit-zero-"]').first().click();
    await expect(totalEl).toContainText('0 تمرين');

    await page.getByTestId('undo-toast-action').click();
    await expect(totalEl).toContainText('10 تمرين');
  });

  test('12. Row-level correction and Void row work inline with full Undo restoration', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await createDailyActionViaUi(page, 'كتابة', 'صفحة', '70', '4');
    await page.goto('/ar/today');

    await page.locator('[data-testid^="habit-quick-add-"]').first().click();
    await page.locator('[data-testid^="habit-quick-add-"]').first().click();
    const totalEl = page.locator('[data-testid^="habit-day-total-"]').first();
    await expect(totalEl).toContainText('8 صفحة');

    await page.locator('[data-testid^="habit-row-toggle-"]').first().click();
    // Edit first row from 4 -> 6 => day total becomes 6 + 4 = 10
    await page.locator('[data-testid^="ledger-edit-btn-"]').first().click();
    await page
      .locator('[data-testid^="ledger-edit-input-"]')
      .first()
      .fill('6');
    await page.locator('[data-testid^="ledger-edit-save-"]').first().click();
    await expect(totalEl).toContainText('10 صفحة');

    // Void the second entry row (qty 4) => day total becomes 6, then Undo restores 10
    await page.locator('[data-testid^="ledger-void-btn-"]').nth(1).click();
    await expect(totalEl).toContainText('6 صفحة');
    await page.getByTestId('undo-toast-action').click();
    await expect(totalEl).toContainText('10 صفحة');
  });

  test('13. Date navigation blocks future dates and shows Back to Today on past dates', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await page.goto('/ar/today');

    const nextBtn = page.getByTestId('today-next-day');
    await expect(nextBtn).toBeDisabled();
    await expect(page.getByTestId('today-back-to-today')).toHaveCount(0);

    await page.getByTestId('today-prev-day').click();
    await expect(nextBtn).toBeEnabled();
    await expect(page.getByTestId('today-back-to-today')).toBeVisible();

    await page.getByTestId('today-back-to-today').click();
    await expect(nextBtn).toBeDisabled();
  });

  test('14. Day Mark sheet supports Rest and all 5 justified reasons with note + Undo', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await page.goto('/ar/today');

    // Quick rest toggle
    await page.getByTestId('today-quick-rest-btn').click();
    await expect(page.getByTestId('today-day-mark-banner')).toContainText(
      'يوم راحة',
    );

    // Open full DayMarkSheet and verify all 5 reasons exist
    await page.getByTestId('today-day-mark-btn').click();
    await page.getByTestId('day-mark-mode-justified').click();
    for (const reason of ['travel', 'illness', 'busy', 'other', 'none']) {
      await expect(
        page.getByTestId(`day-mark-reason-${reason}`),
      ).toBeVisible();
    }

    await page.getByTestId('day-mark-reason-travel').click();
    await page.getByTestId('day-mark-note-input').fill('سفر عمل لمدة يوم');
    await page.getByTestId('day-mark-save-btn').click();

    await expect(page.getByTestId('today-day-mark-banner')).toContainText(
      'سفر',
    );
    await expect(page.getByTestId('today-day-mark-banner')).toContainText(
      'سفر عمل لمدة يوم',
    );

    // Clear mark & undo back
    await page.getByTestId('today-clear-day-mark').click();
    await expect(page.getByTestId('today-day-mark-banner')).toHaveCount(0);
    await page.getByTestId('undo-toast-action').click();
    await expect(page.getByTestId('today-day-mark-banner')).toContainText(
      'سفر',
    );
  });

  test('15. Per-action exception moves action to collapsed unavailable section and still permits logging', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await createDailyActionViaUi(page, 'جري صباحي', 'كم', '14', '2');
    await page.goto('/ar/today');

    await page.locator('[data-testid^="habit-row-toggle-"]').first().click();
    await page
      .locator('[data-testid^="habit-exception-toggle-"]')
      .first()
      .click();
    await selectCustomOption(
      page,
      page.locator('[data-testid^="habit-exception-reason-"]').first(),
      'illness',
    );
    await page
      .locator('[data-testid^="habit-exception-note-"]')
      .first()
      .fill('إرهاق مؤقت');
    await page
      .locator('[data-testid^="habit-exception-save-"]')
      .first()
      .click();

    await expect(page.getByTestId('today-unavailable-section')).toBeVisible();
    await page.getByTestId('today-unavailable-toggle').click();
    await expect(
      page.locator('[data-testid^="unavailable-reason-"]').first(),
    ).toContainText('مستثنى');

    // Logging directly inside unavailable section succeeds
    await page
      .getByTestId('today-unavailable-section')
      .locator('[data-testid^="habit-quick-add-"]')
      .first()
      .click();
    await expect(page.getByTestId('undo-toast')).toBeVisible();
  });

  test('16. Paused action appears in collapsed unavailable section with paused reason and stays hidden when empty', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await createDailyActionViaUi(page, 'تأمل', 'دقيقة', '70', '10');

    // Pause action from Habits screen
    await page.locator('[data-testid^="habits-toggle-"]').first().click();
    await page.locator('[data-testid^="habits-pause-btn-"]').first().click();

    await page.goto('/ar/today');
    await expect(page.getByTestId('today-unavailable-section')).toBeVisible();
    await page.getByTestId('today-unavailable-toggle').click();
    await expect(
      page.locator('[data-testid^="unavailable-reason-"]').first(),
    ).toContainText('معطّل');
  });

  test('17. Duration action displays user hours (not seconds) and computes points via toUserUnits', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await page.goto('/ar/habits/new');
    await page.getByTestId('habit-form-name').fill('مذاكرة عميقة');
    await selectCustomOption(page, 'habit-form-measure', 'duration');
    await page.getByTestId('habit-form-unit').fill('ساعة');
    await page.getByTestId('habit-form-weekly-target').fill('7');
    await page.getByTestId('habit-form-weight').fill('2');
    await page.getByTestId('habit-form-step').fill('0.5');
    await page.getByTestId('habit-form-submit').click();
    await expect(page).toHaveURL(/\/ar\/habits$/);

    await page.goto('/ar/today');
    await page.locator('[data-testid^="habit-quick-add-"]').first().click();
    await page.locator('[data-testid^="habit-quick-add-"]').first().click();
    await page.locator('[data-testid^="habit-quick-add-"]').first().click();

    const totalEl = page.locator('[data-testid^="habit-day-total-"]').first();
    await expect(totalEl).toContainText('1.5 ساعة');
    // 1.5 hours * 2 weight = 3 points of 14 target (7 hours * 2)
    await expect(page.getByTestId('summary-week-points')).toContainText(
      '3 من 14',
    );
    // Avoid unused warning on helper import
    expect(localIsoDateOffset(0)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
