import { expect, test } from '@playwright/test';
import {
  attachPageAuditTrackers,
  localIsoDateOffset,
  readIndexedDbStore,
  selectCustomOption,
  skipOnboarding,
} from './helpers';

test.describe('Milestone v1.4.5 Chunk 1 — Pure Free-Text Custom Units, SegmentedPills & Date Previews', () => {
  test('free units ("جزء" & "بيت") never get clobbered, warn cleanly on duration, appear verbatim across screens/templates/JSON/CSV with 0 native selects', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors, externalRequests } =
      attachPageAuditTrackers(page);

    await skipOnboarding(page, 'ar');

    // 1. Goal form: SegmentedPills, zero preset unit chips, free unit "جزء", zero clobber on duration switch + one-tap switch back to count
    await page.goto('/ar/goals/new');
    await expect(page.locator('select')).toHaveCount(0);
    await expect(page.getByTestId('goal-measure-group')).toHaveAttribute(
      'role',
      'radiogroup',
    );
    // Preset unit chips must be removed completely
    await expect(
      page.locator('button', { hasText: /^آية$/ }),
    ).toHaveCount(0);
    await expect(
      page.locator('button', { hasText: /^تمرين$/ }),
    ).toHaveCount(0);

    await page.getByTestId('goal-form-name').fill('ختمة القرآن');
    await page.getByTestId('goal-form-unit').fill('جزء');
    await page.getByTestId('goal-form-total-target').fill('30');

    // Switch to duration -> "جزء" MUST stay untouched and amber notice + switch button appear
    await page.getByTestId('goal-measure-duration').click();
    await expect(page.getByTestId('goal-form-unit')).toHaveValue('جزء');
    await expect(
      page.getByTestId('goal-duration-non-time-notice'),
    ).toBeVisible();
    await expect(page.getByTestId('goal-switch-to-count-btn')).toBeVisible();

    // One-tap switch back to count -> keeps "جزء" verbatim and hides notice
    await page.getByTestId('goal-switch-to-count-btn').click();
    await expect(page.getByTestId('goal-measure-count')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(page.getByTestId('goal-form-unit')).toHaveValue('جزء');
    await expect(
      page.getByTestId('goal-duration-non-time-notice'),
    ).toBeHidden();

    // Readable Arabic date preview on deadline input
    const deadlineIso = localIsoDateOffset(30);
    await page.getByTestId('goal-form-deadline').fill(deadlineIso);
    const deadlinePreview = page.getByTestId('goal-form-deadline-preview');
    await expect(deadlinePreview).toBeVisible();
    await expect(deadlinePreview).not.toHaveText(deadlineIso);
    await expect(deadlinePreview).toContainText(deadlineIso.slice(0, 4));

    // Save as personal template first to verify SettingsSheet shows "جزء"
    await page.getByTestId('goal-save-template-btn').click();
    await expect(page.getByTestId('goal-template-saved-notice')).toContainText(
      'ختمة القرآن',
    );

    await page.getByTestId('goal-form-submit').click();
    await expect(page.getByTestId('goal-detail-screen')).toBeVisible();
    await expect(page.getByTestId('goal-detail-remaining-value')).toContainText(
      'جزء',
    );

    // Add a linked action for the "جزء" goal so it logs directly onto the goal
    await page.getByTestId('goal-detail-add-action-btn').click();
    await expect(page.locator('select')).toHaveCount(0);
    await expect(page.getByTestId('habit-form-measure')).toHaveAttribute(
      'role',
      'radiogroup',
    );
    await expect(page.getByTestId('habit-form-recurrence')).toHaveAttribute(
      'role',
      'radiogroup',
    );
    await page.getByTestId('habit-form-name').fill('ورد القرآن');
    await page.getByTestId('habit-form-weekly-target').fill('7');
    await page.getByTestId('habit-form-step').fill('1');
    await page.getByTestId('habit-form-submit').click();
    await expect(page.getByTestId('goal-detail-screen')).toBeVisible();

    // 2. Habit form: free unit "بيت", SegmentedPills for measure & recurrence, zero clobber & interval date preview
    await page.goto('/ar/habits/new');
    await expect(page.locator('select')).toHaveCount(0);
    await page.getByTestId('habit-form-name').fill('حفظ شعر يومي');
    await page.getByTestId('habit-form-unit').fill('بيت');

    await selectCustomOption(page, 'habit-form-measure', 'duration');
    await expect(page.getByTestId('habit-form-unit')).toHaveValue('بيت');
    await expect(
      page.getByTestId('habit-duration-non-time-notice'),
    ).toBeVisible();
    await page.getByTestId('habit-switch-to-count-btn').click();
    await expect(page.getByTestId('habit-form-measure-count')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(page.getByTestId('habit-form-unit')).toHaveValue('بيت');

    // Verify interval_days date preview hint works, then switch back to daily
    await selectCustomOption(page, 'habit-form-recurrence', 'interval_days');
    const anchorPreview = page.getByTestId(
      'habit-form-interval-anchor-preview',
    );
    await expect(anchorPreview).toBeVisible();
    const anchorIso = await page
      .getByTestId('habit-form-interval-anchor')
      .inputValue();
    await expect(anchorPreview).not.toHaveText(anchorIso);
    await selectCustomOption(page, 'habit-form-recurrence', 'daily');

    await page.getByTestId('habit-form-weekly-target').fill('35');
    await page.getByTestId('habit-form-step').fill('5');
    await page.getByTestId('habit-form-submit').click();
    await expect(page).toHaveURL(/\/ar\/habits$/);

    // 3. Period form date previews
    await page.goto('/ar/periods/new');
    await expect(page.locator('select')).toHaveCount(0);
    await expect(page.getByTestId('period-form-starts-on-preview')).toBeVisible();
    await expect(page.getByTestId('period-form-ends-on-preview')).toBeVisible();

    // Verify DB stores unit_key === null for "جزء"
    const dbGoals = await readIndexedDbStore<{
      name: string;
      unit: string;
      unit_key: string | null;
    }>(page, 'goals');
    const juzGoal = dbGoals.find((g) => g.name === 'ختمة القرآن');
    expect(juzGoal?.unit).toBe('جزء');
    expect(juzGoal?.unit_key).toBeNull();

    // 4. Today: quick add on both "ورد القرآن" ("جزء") and "حفظ شعر يومي" ("بيت")
    await page.goto('/ar/today');
    await expect(page.getByTestId('today-screen')).toBeVisible();

    const juzActionRow = page.locator('[data-action-name="ورد القرآن"]');
    const baytActionRow = page.locator('[data-action-name="حفظ شعر يومي"]');
    const juzActionId = (await juzActionRow.getAttribute('data-testid'))!.replace(
      'habit-row-',
      '',
    );
    const baytActionId = (await baytActionRow.getAttribute('data-testid'))!.replace(
      'habit-row-',
      '',
    );

    await page.getByTestId(`habit-quick-add-${juzActionId}`).click();
    await expect(page.getByTestId(`habit-day-total-${juzActionId}`)).toContainText(
      '1 جزء',
    );
    await page.getByTestId(`habit-quick-add-${baytActionId}`).click();
    await expect(page.getByTestId(`habit-day-total-${baytActionId}`)).toContainText(
      '5 بيت',
    );

    // 5. Goals screen shows "جزء" verbatim
    await page.goto('/ar/goals');
    await expect(page.locator('select')).toHaveCount(0);
    await expect(page.getByTestId('goals-screen')).toContainText('جزء');

    // 6. Habits screen shows both "جزء" and "بيت" verbatim
    await page.goto('/ar/habits');
    await expect(page.locator('select')).toHaveCount(0);
    await expect(page.getByTestId('habits-list')).toContainText('جزء');
    await expect(page.getByTestId('habits-list')).toContainText('بيت');

    // 7. Progress -> Week detail shows both "جزء" and "بيت" verbatim
    await page.goto('/ar/progress');
    await expect(page.locator('select')).toHaveCount(0);
    await page
      .locator(
        '[data-testid^="week-row-"]:visible, [data-testid^="week-card-"]:visible',
      )
      .first()
      .click();
    await expect(page.getByTestId('week-detail-view')).toBeVisible();
    await expect(page.getByTestId('week-detail-actions-card')).toContainText(
      'جزء',
    );
    await expect(page.getByTestId('week-detail-actions-card')).toContainText(
      'بيت',
    );

    // 8. Settings sheet: template unit badge displays "جزء", and JSON + CSV exports include both units verbatim
    await page.getByTestId('header-settings-btn').click();
    await expect(page.getByTestId('settings-sheet')).toBeVisible();
    await expect(page.getByTestId('settings-templates-list')).toContainText(
      'جزء',
    );

    const [jsonDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('settings-export-btn').click(),
    ]);
    const jsonStream = await jsonDownload.createReadStream();
    const jsonChunks: Buffer[] = [];
    for await (const chunk of jsonStream!) jsonChunks.push(chunk as Buffer);
    const jsonParsed = JSON.parse(Buffer.concat(jsonChunks).toString('utf8')) as {
      tables: {
        goals: Array<{ unit: string; unit_key: string | null }>;
        actions: Array<{ unit: string; unit_key: string | null }>;
      };
    };
    expect(
      jsonParsed.tables.goals.some(
        (g) => g.unit === 'جزء' && g.unit_key === null,
      ),
    ).toBe(true);
    expect(jsonParsed.tables.actions.some((a) => a.unit === 'بيت')).toBe(true);

    const [csvDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('settings-export-csv-btn').click(),
    ]);
    const csvStream = await csvDownload.createReadStream();
    const csvChunks: Buffer[] = [];
    for await (const chunk of csvStream!) csvChunks.push(chunk as Buffer);
    const csvText = Buffer.concat(csvChunks).toString('utf8');
    expect(csvText.startsWith('\uFEFF')).toBe(true);
    expect(csvText).toContain(',جزء,');
    expect(csvText).toContain(',بيت,');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('onboarding step 2 removes preset unit chips, uses SegmentedPills, and preserves free unit "حزب"', async ({
    page,
  }) => {
    await page.goto('/ar/onboarding');
    await expect(page.locator('select')).toHaveCount(0);
    await page.getByTestId('onboarding-choose-ar').click();
    await expect(page.getByTestId('onboarding-step-2')).toBeVisible();
    await expect(page.locator('select')).toHaveCount(0);
    await expect(page.getByTestId('onboarding-measure-type')).toHaveAttribute(
      'role',
      'radiogroup',
    );
    await expect(page.getByTestId('onboarding-recurrence')).toHaveAttribute(
      'role',
      'radiogroup',
    );

    // Preset unit chips must be gone
    await expect(page.locator('button', { hasText: /^دقيقة$/ })).toHaveCount(0);
    await expect(page.locator('button', { hasText: /^تمرين$/ })).toHaveCount(0);

    await page.getByTestId('onboarding-action-name').fill('مراجعة الحفظ');
    await page.getByTestId('onboarding-action-unit').fill('حزب');
    await selectCustomOption(page, 'onboarding-measure-type', 'duration');
    await expect(page.getByTestId('onboarding-action-unit')).toHaveValue('حزب');
    await expect(
      page.getByTestId('onboarding-duration-non-time-notice'),
    ).toBeVisible();
    await page.getByTestId('onboarding-switch-to-count-btn').click();
    await expect(
      page.getByTestId('onboarding-measure-type-count'),
    ).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('onboarding-action-unit')).toHaveValue('حزب');

    await page.getByTestId('onboarding-save-btn').click();
    await expect(page).toHaveURL(/\/ar\/today$/);
    await expect(page.getByTestId('today-screen')).toContainText('حزب');
  });

  test('chunk 2 craft: inline goal card accordion (4 status pills, 0 delete btn), goal-grouped habits with inline recurrence & points formula, period linear timeline with serving actions, and Today dot/stepper/4-reason pills', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors, externalRequests } =
      attachPageAuditTrackers(page);

    await skipOnboarding(page, 'ar');

    // 1. Create a period and navigate to its detail card
    await page.goto('/ar/periods/new');
    await page.getByTestId('period-form-name').fill('ربع الإنجاز');
    await page.getByTestId('period-form-starts-on').fill('2027-01-01');
    await page.getByTestId('period-form-ends-on').fill('2027-03-31');
    await page.getByTestId('period-form-submit').click();
    await expect(page).toHaveURL(/\/ar\/periods$/);
    await expect(page.getByTestId('periods-active-strip')).toBeVisible();
    await expect(
      page.getByTestId('periods-active-strip').locator('button'),
    ).toHaveCount(1);

    // Click "+ أضف هدفًا لهذه الفترة" -> navigates to /ar/goals/new?periodId=... with period preselected
    await page.getByTestId('period-add-goal-btn').click();
    await expect(page).toHaveURL(/\/ar\/goals\/new\?periodId=/);
    const preselectedPeriodId = await page
      .getByTestId('goal-form-period')
      .getAttribute('data-value');
    expect(preselectedPeriodId).toBeTruthy();

    await page.getByTestId('goal-form-name').fill('قراءة السيرة');
    await page.getByTestId('goal-form-unit').fill('صفحة');
    await page.getByTestId('goal-form-total-target').fill('100');
    await page.getByTestId('goal-form-submit').click();
    await expect(page.getByTestId('goal-detail-screen')).toBeVisible();

    // Add a linked action to the goal
    await page.getByTestId('goal-detail-add-action-btn').click();
    await page.getByTestId('habit-form-name').fill('ورد السيرة');
    await page.getByTestId('habit-form-weekly-target').fill('7');
    await page.getByTestId('habit-form-weight').fill('2');
    await page.getByTestId('habit-form-step').fill('1');
    await page.getByTestId('habit-form-submit').click();
    await expect(page.getByTestId('goal-detail-screen')).toBeVisible();

    // Add a standalone habit too
    await page.goto('/ar/habits/new');
    await page.getByTestId('habit-form-name').fill('مشي مسائي');
    await page.getByTestId('habit-form-unit').fill('دقيقة');
    await page.getByTestId('habit-form-weekly-target').fill('70');
    await page.getByTestId('habit-form-weight').fill('1');
    await page.getByTestId('habit-form-submit').click();
    await expect(page).toHaveURL(/\/ar\/habits$/);

    // 2. Habits screen: grouped under goal header + standalone group + exact <li> count
    await expect(page.locator('select')).toHaveCount(0);
    await expect(
      page.locator('[data-testid^="habits-goal-group-"]'),
    ).toHaveCount(1);
    await expect(page.getByTestId('habits-standalone-group')).toBeVisible();
    await expect(page.getByTestId('habits-list').locator('li')).toHaveCount(2);

    // Open inline panel on "ورد السيرة": check live points formula (7 * 2 = 14) + 4 recurrence pills + 4 exception pills
    const linkedHabitRow = page.locator('[data-habit-name="ورد السيرة"]');
    const linkedHabitId = (await linkedHabitRow.getAttribute('data-testid'))!.replace(
      'habits-row-',
      '',
    );
    await page.getByTestId(`habits-toggle-${linkedHabitId}`).click();
    await expect(
      page.getByTestId(`habits-inline-panel-${linkedHabitId}`),
    ).toBeVisible();
    await expect(
      page.getByTestId(`habits-points-preview-${linkedHabitId}`),
    ).toContainText('14');
    await expect(
      page.getByTestId(`habits-recurrence-${linkedHabitId}`),
    ).toHaveAttribute('role', 'radiogroup');
    await expect(
      page
        .getByTestId(`habits-recurrence-${linkedHabitId}`)
        .locator('[role="radio"]'),
    ).toHaveCount(4);
    await expect(
      page
        .getByTestId(`habits-exception-reason-${linkedHabitId}`)
        .locator('[role="radio"]'),
    ).toHaveCount(4);

    // Update target & recurrence inline, then verify formula updates to 14 * 3 = 42
    await page.getByTestId(`habits-target-input-${linkedHabitId}`).fill('14');
    await page.getByTestId(`habits-weight-input-${linkedHabitId}`).fill('3');
    await expect(
      page.getByTestId(`habits-points-preview-${linkedHabitId}`),
    ).toContainText('42');
    await page.getByTestId(`habits-save-target-btn-${linkedHabitId}`).click();

    // 3. Goals screen: inline accordion with 4 status pills, save template, linked action unlink & ZERO delete button
    await page.goto('/ar/goals');
    await expect(page.locator('select')).toHaveCount(0);
    const goalCard = page.locator('[data-goal-name="قراءة السيرة"]');
    const goalId = (await goalCard.getAttribute('data-testid'))!.replace(
      'goal-card-',
      '',
    );
    await page.getByTestId(`goal-card-expand-${goalId}`).click();
    const inlinePanel = page.getByTestId(`goal-card-inline-panel-${goalId}`);
    await expect(inlinePanel).toBeVisible();
    await expect(
      page.getByTestId(`goal-card-status-${goalId}`).locator('[role="radio"]'),
    ).toHaveCount(4);
    await expect(
      page.getByTestId(`goal-card-save-template-${goalId}`),
    ).toBeVisible();
    await expect(
      page.getByTestId(`goal-card-unlink-${linkedHabitId}`),
    ).toBeVisible();
    await expect(page.getByTestId(`goal-card-edit-${goalId}`)).toBeVisible();
    await expect(
      page.getByTestId(`goal-card-full-details-${goalId}`),
    ).toBeVisible();
    await expect(page.getByTestId(`goal-card-archive-${goalId}`)).toBeVisible();
    await expect(inlinePanel.getByText('حذف الهدف')).toHaveCount(0);

    // Save template directly from expanded goal card
    await page.getByTestId(`goal-card-save-template-${goalId}`).click();
    await expect(inlinePanel).toContainText('قراءة السيرة');

    // 4. Periods screen: linear timeline + serving actions section lists "ورد السيرة"
    await page.goto('/ar/periods');
    await expect(page.locator('select')).toHaveCount(0);
    await expect(page.getByTestId('period-serving-actions')).toContainText(
      'ورد السيرة',
    );
    await expect(page.getByTestId('period-serving-actions')).toContainText(
      'قراءة السيرة',
    );

    // 5. Today screen: circular status dot, recessed stepper with weekly total, 4-pill exception reason + date preview
    await page.goto('/ar/today');
    await expect(page.locator('select')).toHaveCount(0);
    await expect(
      page.getByTestId(`habit-status-dot-${linkedHabitId}`),
    ).toHaveAttribute('data-status', 'not_started');
    await page.getByTestId(`habit-quick-add-${linkedHabitId}`).click();
    await expect(
      page.getByTestId(`habit-status-dot-${linkedHabitId}`),
    ).toHaveAttribute('data-status', 'partial');

    await page.getByTestId(`habit-row-toggle-${linkedHabitId}`).click();
    await expect(
      page.getByTestId(`habit-weekly-total-${linkedHabitId}`),
    ).toContainText('1 / 14');
    await page.getByTestId(`habit-exception-toggle-${linkedHabitId}`).click();
    await expect(
      page.getByTestId(`habit-exception-reason-${linkedHabitId}`),
    ).toHaveAttribute('role', 'radiogroup');
    await expect(
      page
        .getByTestId(`habit-exception-reason-${linkedHabitId}`)
        .locator('[role="radio"]'),
    ).toHaveCount(4);
    await expect(
      page.getByTestId(`habit-exception-from-preview-${linkedHabitId}`),
    ).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });
});
