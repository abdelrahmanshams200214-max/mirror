import fs from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import {
  LOCAL_USER_ID,
  localIsoDateOffset,
  seedIndexedDbRows,
  skipOnboarding,
} from './helpers';

test.describe('Settings Sheet — Timezone Search, Rate Toggle, JSON Backup/Restore & Reset (§5.5, §8.1)', () => {
  test('36. Timezone search filters IANA list, displays No results, confirms calmly, and persists', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await page.getByTestId('header-settings-btn').click();
    await expect(page.getByTestId('settings-sheet')).toBeVisible();

    // Unmatched search shows "لا نتيجة"
    await page
      .getByTestId('settings-timezone-search')
      .fill('NonExistent_City_XYZ');
    await expect(page.getByTestId('settings-timezone-empty')).toContainText(
      'لا نتيجة',
    );

    // Search Riyadh -> click -> confirm dialog appears -> confirm -> persisted
    await page.getByTestId('settings-timezone-search').fill('Riyadh');
    await page
      .getByTestId('settings-timezone-list')
      .getByRole('button', { name: 'Asia/Riyadh' })
      .click();
    await expect(
      page.getByTestId('settings-timezone-confirm-box'),
    ).toBeVisible();
    await page.getByTestId('settings-timezone-confirm-btn').click();
    await expect(
      page.getByTestId('settings-current-timezone'),
    ).toContainText('Asia/Riyadh');
  });

  test('37. Toggling Show Arrival Rate in Settings hides and restores rate box on Goal Detail', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    const nowIso = new Date().toISOString();
    const tenDaysAgo = localIsoDateOffset(-10);
    const deadline = localIsoDateOffset(40);
    const goalId = '55555555-5555-4555-8555-555555555551';
    const actionId = '55555555-5555-4555-8555-555555555552';

    await seedIndexedDbRows(page, {
      goals: [
        {
          id: goalId,
          user_id: LOCAL_USER_ID,
          period_id: null,
          parent_goal_id: null,
          name: 'هدف معدل وصول',
          note: null,
          measure_type: 'count',
          unit: 'صفحة',
          total_target: 200,
          deadline,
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
          name: 'فعل قراءة',
          recurrence: 'daily',
          days_of_week: null,
          times_per_week: null,
          interval_days: null,
          interval_anchor: null,
          starts_on: tenDaysAgo,
          input_step: 5,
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
      ],
      action_targets: [
        {
          id: '55555555-5555-4555-8555-555555555553',
          user_id: LOCAL_USER_ID,
          action_id: actionId,
          effective_from: tenDaysAgo,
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
          id: '55555555-5555-4555-8555-555555555554',
          user_id: LOCAL_USER_ID,
          action_id: actionId,
          goal_id: goalId,
          from_date: tenDaysAgo,
          to_date: null,
          created_at: nowIso,
          updated_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
      logs: [
        {
          id: '55555555-5555-4555-8555-555555555555',
          user_id: LOCAL_USER_ID,
          action_id: actionId,
          stage_id: null,
          log_date: tenDaysAgo,
          logged_at: nowIso,
          server_at: nowIso,
          quantity: 55,
          kind: 'entry',
          source: 'manual',
          scope: null,
          supersedes: [],
          voided: false,
          voided_at: null,
          edited_at: null,
          seq: 0,
          note: null,
          client_mutation_id: '55555555-5555-4555-8555-555555555555',
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
    });

    await page.goto(`/ar/goals/${goalId}`);
    await expect(page.getByTestId('goal-rate-ok')).toContainText(
      'بمعدلك الحالي',
    );

    // Toggle off in Settings -> rate box disappears immediately
    await page.getByTestId('header-settings-btn').click();
    await page.getByTestId('settings-toggle-show-rate').uncheck();
    await page.getByTestId('settings-close-btn').click();
    await expect(page.getByTestId('goal-detail-rate-box')).toHaveCount(0);

    // Toggle back on -> rate box returns immediately
    await page.getByTestId('header-settings-btn').click();
    await page.getByTestId('settings-toggle-show-rate').check();
    await page.getByTestId('settings-close-btn').click();
    await expect(page.getByTestId('goal-rate-ok')).toBeVisible();
  });

  test('38. Full JSON export -> add extra data -> replace import restores original SHA-256 verified backup', async ({
    page,
  }, testInfo) => {
    await skipOnboarding(page, 'ar');

    // Create 1 goal before export
    await page.goto('/ar/goals/new');
    await page.getByTestId('goal-form-name').fill('هدف محفوظ في النسخة');
    await page.getByTestId('goal-form-unit').fill('صفحة');
    await page.getByTestId('goal-form-total-target').fill('150');
    await page.getByTestId('goal-form-submit').click();

    // Export JSON and capture download file
    await page.getByTestId('header-settings-btn').click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('settings-export-btn').click();
    const download = await downloadPromise;
    const savedPath = path.join(testInfo.outputDir, download.suggestedFilename());
    await download.saveAs(savedPath);
    const exportedJson = await fs.readFile(savedPath, 'utf8');
    const parsedExport = JSON.parse(exportedJson);
    expect(parsedExport.sha256).toMatch(/^[0-9a-f]{64}$/);
    await page.getByTestId('settings-close-btn').click();

    // Add a temporary extra goal
    await page.goto('/ar/goals/new');
    await page.getByTestId('goal-form-name').fill('هدف مؤقت سيُستبدل');
    await page.getByTestId('goal-form-unit').fill('صفحة');
    await page.getByTestId('goal-form-total-target').fill('50');
    await page.getByTestId('goal-form-submit').click();

    // Import exported backup in replace mode
    await page.getByTestId('header-settings-btn').click();
    await page.getByTestId('settings-import-input').setInputFiles(savedPath);
    await expect(page.getByTestId('settings-import-preview')).toContainText(
      parsedExport.sha256.slice(0, 16),
    );
    await page.getByTestId('settings-import-confirm-btn').click();
    await expect(page.getByTestId('settings-import-success')).toBeVisible();
    await page.getByTestId('settings-close-btn').click();

    // Verify original goal restored and temporary goal replaced
    await page.goto('/ar/goals');
    await expect(page.getByText('هدف محفوظ في النسخة')).toBeVisible();
    await expect(page.getByText('هدف مؤقت سيُستبدل')).toHaveCount(0);
  });

  test('39. JSON import rejects corrupted file with exact first invalid field path (goals[1].unit) and future schema_version', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await page.getByTestId('header-settings-btn').click();

    const nowIso = new Date().toISOString();
    const validGoal = {
      id: '66666666-6666-4666-8666-666666666661',
      user_id: LOCAL_USER_ID,
      period_id: null,
      parent_goal_id: null,
      name: 'هدف سليم',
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
    };
    const badGoal = {
      ...validGoal,
      id: '66666666-6666-4666-8666-666666666662',
      unit: 'وحدة_طويلة_جدًا_أكثر_من_24_حرفًا_تسبب_رفضًا',
    };

    const badPayload = JSON.stringify({
      schema_version: 1,
      app_version: '1.0.0',
      exported_at: nowIso,
      tables: {
        goals: [validGoal, badGoal],
      },
    });

    await page.getByTestId('settings-import-input').setInputFiles({
      name: 'corrupt.json',
      mimeType: 'application/json',
      buffer: Buffer.from(badPayload, 'utf8'),
    });
    await expect(page.getByTestId('settings-import-error')).toContainText(
      'goals[1].unit',
    );

    // Future schema version rejected cleanly
    const futurePayload = JSON.stringify({
      schema_version: 99,
      app_version: '9.0.0',
      exported_at: nowIso,
      tables: {},
    });
    await page.getByTestId('settings-import-input').setInputFiles({
      name: 'future.json',
      mimeType: 'application/json',
      buffer: Buffer.from(futurePayload, 'utf8'),
    });
    await expect(page.getByTestId('settings-import-error')).toContainText(
      'إصدار أحدث',
    );
  });

  test('40. Reset local data requires safety export first + exact confirmation word before returning to onboarding', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    await page.getByTestId('header-settings-btn').click();

    // Reset button stays disabled until export AND confirmation word match
    const resetBtn = page.getByTestId('settings-reset-confirm-btn');
    await expect(resetBtn).toBeDisabled();

    await page.getByTestId('settings-reset-word-input').fill('مسح');
    await expect(resetBtn).toBeDisabled();

    const dlPromise = page.waitForEvent('download');
    await page.getByTestId('settings-reset-export-btn').click();
    await dlPromise;
    await expect(page.getByTestId('settings-reset-export-ready')).toBeVisible();
    await expect(resetBtn).toBeEnabled();

    await resetBtn.click();
    await expect(page).toHaveURL(/\/ar\/onboarding$/);
  });
});
