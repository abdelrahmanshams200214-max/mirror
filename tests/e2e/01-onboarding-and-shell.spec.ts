import { expect, test } from '@playwright/test';
import { skipOnboarding } from './helpers';

test.describe('Onboarding (<2 min) & App Shell Navigation (v1.0)', () => {
  test('01. /ar routes a first-time user automatically to /ar/onboarding', async ({
    page,
  }) => {
    await page.goto('/ar');
    await expect(page).toHaveURL(/\/ar\/onboarding$/);
    await expect(page.getByTestId('onboarding-step-1')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  });

  test('02. Arabic onboarding creates a standalone action without any goal and shows calm first-log notice', async ({
    page,
  }) => {
    await page.goto('/ar/onboarding');
    await page.getByTestId('onboarding-choose-ar').click();
    await expect(page.getByTestId('onboarding-step-2')).toBeVisible();

    await page.getByTestId('onboarding-action-name').fill('قراءة صباحية');
    await page.getByTestId('onboarding-action-unit').fill('صفحة');
    await page.getByTestId('onboarding-weekly-target').fill('٧٠');
    await page.getByTestId('onboarding-weight').fill('1');
    await page.getByTestId('onboarding-save-btn').click();

    await expect(page).toHaveURL(/\/ar\/today$/);
    await expect(page.getByText('قراءة صباحية')).toBeVisible();

    // First quick-add triggers calm first-log saved notice (§6 Step 4)
    const quickAdd = page.locator('[data-testid^="habit-quick-add-"]').first();
    await quickAdd.click();
    await expect(page.getByTestId('first-log-notice-banner')).toBeVisible();
    await expect(page.getByTestId('first-log-notice-banner')).toContainText(
      'أول تسجيل تم',
    );
  });

  test('03. English onboarding switches direction to LTR and creates standalone habit', async ({
    page,
  }) => {
    await page.goto('/ar/onboarding');
    await page.getByTestId('onboarding-choose-en').click();
    await expect(page).toHaveURL(/\/en\/onboarding\?step=2$/);
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');

    await page.getByTestId('onboarding-action-name').fill('Morning walk');
    await page.getByTestId('onboarding-action-unit').fill('minute');
    await page.getByTestId('onboarding-weekly-target').fill('140');
    await page.getByTestId('onboarding-save-btn').click();

    await expect(page).toHaveURL(/\/en\/today$/);
    await expect(page.getByText('Morning walk')).toBeVisible();
  });

  test('04. Skipping onboarding Step 2 lands on Today empty state and persists onboarded_at', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await expect(page.getByTestId('today-empty-state')).toBeVisible();
    await expect(page.getByTestId('today-empty-add-action')).toBeVisible();
    await expect(page.getByTestId('today-empty-open-goals')).toBeVisible();

    // Returning to /ar goes directly to /ar/today (no onboarding repeat)
    await page.goto('/ar');
    await expect(page).toHaveURL(/\/ar\/today$/);
  });

  test('05. App shell exposes all 5 active tabs (Today/Goals/Period/Habits/Progress) on desktop and mobile', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await skipOnboarding(page, 'ar');

    const desktopLinks = page.getByTestId('desktop-nav').locator('a');
    await expect(desktopLinks).toHaveCount(5);
    await expect(page.getByTestId('nav-tab-today')).toBeVisible();
    await expect(page.getByTestId('nav-tab-goals')).toBeVisible();
    await expect(page.getByTestId('nav-tab-periods')).toBeVisible();
    await expect(page.getByTestId('nav-tab-habits')).toBeVisible();
    await expect(page.getByTestId('nav-tab-progress')).toBeVisible();
    await expect(page.getByTestId('desktop-nav')).toContainText('التقدّم');

    await page.setViewportSize({ width: 390, height: 844 });
    const mobileLinks = page.getByTestId('mobile-bottom-nav').locator('a');
    await expect(mobileLinks).toHaveCount(5);
    await expect(page.getByTestId('mobile-nav-tab-today')).toBeVisible();
    await expect(page.getByTestId('mobile-nav-tab-goals')).toBeVisible();
    await expect(page.getByTestId('mobile-nav-tab-periods')).toBeVisible();
    await expect(page.getByTestId('mobile-nav-tab-habits')).toBeVisible();
    await expect(page.getByTestId('mobile-nav-tab-progress')).toBeVisible();
  });

  test('06. Settings opens as a sheet from header button and closes with Escape and close button', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await page.getByTestId('header-settings-btn').click();
    await expect(page.getByTestId('settings-sheet')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('settings-sheet')).toHaveCount(0);

    await page.getByTestId('header-settings-btn').click();
    await expect(page.getByTestId('settings-sheet')).toBeVisible();
    await page.getByTestId('settings-close-btn').click();
    await expect(page.getByTestId('settings-sheet')).toHaveCount(0);
  });

  test('07. Header locale switch toggles AR RTL <-> EN LTR while preserving subpath', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await page.goto('/ar/habits');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

    await page.getByTestId('header-locale-switch').click();
    await expect(page).toHaveURL(/\/en\/habits$/);
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');

    await page.getByTestId('header-locale-switch').click();
    await expect(page).toHaveURL(/\/ar\/habits$/);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  });
});
