import fs from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import {
  attachPageAuditTrackers,
  LOCAL_USER_ID,
  localIsoDateOffset,
  readIndexedDbStore,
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

test.describe('Milestone v1.3 — Duration Timer, Struggling Prompt, Personal Templates, CSV & Restore Drill', () => {
  test('58. Duration Timer (§8.2): eligible only on u_hour/u_minute, live .num-iso clock, persistent ActiveTimerBar, session edit/day correction distinction & 10s Undo', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors, externalRequests } =
      attachPageAuditTrackers(page);

    await skipOnboarding(page, 'ar');

    // Create a duration action (ساعة / u_hour)
    await page.goto('/ar/habits/new');
    await expect(page.locator('select')).toHaveCount(0);
    await page.getByTestId('habit-form-name').fill('جلسة دراسة زمنية');
    await selectCustomOption(page, 'habit-form-measure', 'duration');
    await page.getByTestId('habit-form-unit').fill('ساعة');
    await page.getByTestId('habit-form-weekly-target').fill('7');
    await page.getByTestId('habit-form-weight').fill('1');
    await page.getByTestId('habit-form-step').fill('0.5');
    await page.getByTestId('habit-form-submit').click();
    await expect(page).toHaveURL(/\/ar\/habits$/);

    // Create a count action (صفحة)
    await page.goto('/ar/habits/new');
    await page.getByTestId('habit-form-name').fill('قراءة صفحات');
    await page.getByTestId('habit-form-unit').fill('صفحة');
    await page.getByTestId('habit-form-weekly-target').fill('70');
    await page.getByTestId('habit-form-weight').fill('1');
    await page.getByTestId('habit-form-step').fill('10');
    await page.getByTestId('habit-form-submit').click();
    await expect(page).toHaveURL(/\/ar\/habits$/);

    // Navigate to Today and resolve IDs
    await page.goto('/ar/today');
    await expect(page.getByTestId('today-screen')).toBeVisible();

    const durationRow = page.locator('[data-action-name="جلسة دراسة زمنية"]');
    const countRow = page.locator('[data-action-name="قراءة صفحات"]');
    await expect(durationRow).toBeVisible();
    await expect(countRow).toBeVisible();

    const durationId = (await durationRow.getAttribute('data-testid'))!.replace(
      'habit-row-',
      '',
    );
    const countId = (await countRow.getAttribute('data-testid'))!.replace(
      'habit-row-',
      '',
    );

    // Timer start button renders ONLY on duration action
    await expect(page.getByTestId(`habit-timer-btn-${durationId}`)).toBeVisible();
    await expect(page.getByTestId(`habit-timer-btn-${countId}`)).toHaveCount(0);

    // Start timer -> verify live .num-iso clock in row AND global ActiveTimerBar
    await page.getByTestId(`habit-timer-btn-${durationId}`).click();
    const rowClockBadge = page.getByTestId(`habit-timer-clock-${durationId}`);
    await expect(rowClockBadge).toBeVisible();
    const rowClockNum = rowClockBadge.locator('.num-iso');
    await expect(rowClockNum).toHaveText(/^\d{2}:\d{2}:\d{2}$/);

    const activeBar = page.getByTestId('active-timer-bar');
    const barClock = page.getByTestId('active-timer-clock');
    await expect(activeBar).toBeVisible();
    await expect(activeBar).toContainText('جلسة دراسة زمنية');
    await expect(barClock).toHaveClass(/num-iso/);

    // Navigate to /ar/goals and confirm global ActiveTimerBar persists
    await page.goto('/ar/goals');
    await expect(page.getByTestId('goals-screen')).toBeVisible();
    await expect(activeBar).toBeVisible();
    await expect(barClock).not.toHaveText('00:00:00');

    // Stop timer from global bar
    await page.getByTestId('active-timer-stop').click();
    await expect(activeBar).toHaveCount(0);

    // Return to /ar/today and open «الجلسات» panel
    await page.goto('/ar/today');
    await page.getByTestId(`habit-sessions-toggle-${durationId}`).click();
    const sessionsPanel = page.getByTestId(`habit-sessions-panel-${durationId}`);
    await expect(sessionsPanel).toBeVisible();

    const sessionRow = sessionsPanel
      .locator('[data-testid^="timer-session-row-"]')
      .first();
    await expect(sessionRow).toBeVisible();
    const sessionId = (await sessionRow.getAttribute('data-testid'))!.replace(
      'timer-session-row-',
      '',
    );

    // Edit session duration using Arabic numerals (١٫٥) and assert calm «عدّلت جلسة» feedback
    await page.getByTestId(`timer-session-edit-btn-${sessionId}`).click();
    await page.getByTestId(`timer-session-edit-input-${sessionId}`).fill('١٫٥');
    await page.getByTestId(`timer-session-edit-save-${sessionId}`).click();

    await expect(
      page.getByTestId(`habit-edit-kind-notice-${durationId}`),
    ).toHaveText('عدّلت جلسة');
    await expect(page.getByTestId('undo-toast')).toContainText('عدّلت جلسة');
    await expect(page.getByTestId(`habit-day-total-${durationId}`)).toContainText(
      '1.5 ساعة',
    );

    // Edit direct day total and assert calm «صححت إجمالي اليوم» feedback + manual diff notice
    await page.getByTestId(`habit-row-toggle-${durationId}`).click();
    await page.getByTestId(`habit-direct-input-${durationId}`).fill('2.25');
    await page.getByTestId(`habit-direct-apply-${durationId}`).click();

    await expect(
      page.getByTestId(`habit-edit-kind-notice-${durationId}`),
    ).toHaveText('صححت إجمالي اليوم');
    await expect(page.getByTestId('undo-toast')).toContainText(
      'صححت إجمالي اليوم',
    );
    await expect(
      page.getByTestId(`habit-sessions-panel-diff-${durationId}`),
    ).toBeVisible();
    await expect(
      page.getByTestId(`habit-sessions-panel-diff-${durationId}`),
    ).toContainText('1.5 ساعة');
    await expect(
      page.getByTestId(`habit-sessions-panel-diff-${durationId}`),
    ).toContainText('2.25 ساعة');
    await expect(
      page.getByTestId(`habit-sessions-panel-diff-${durationId}`),
    ).toContainText('0.75 ساعة');

    // Delete session (soft discard + log voided, zero hard delete) and verify 10s Undo restores it cleanly
    await page.getByTestId(`timer-session-delete-btn-${sessionId}`).click();
    await expect(page.getByTestId('undo-toast')).toContainText(
      'تم تجاهل الجلسة وإلغاء سجلها.',
    );
    await expect(sessionRow).toHaveCount(0);

    const sessionsAfterDelete = await readIndexedDbStore<{
      id: string;
      status: string;
      log_id: string | null;
    }>(page, 'timer_sessions');
    const deletedSession = sessionsAfterDelete.find((s) => s.id === sessionId);
    expect(deletedSession?.status).toBe('discarded');
    expect(deletedSession?.log_id).toBeTruthy();

    const logsAfterDelete = await readIndexedDbStore<{
      id: string;
      voided: boolean;
    }>(page, 'logs');
    expect(
      logsAfterDelete.find((l) => l.id === deletedSession?.log_id)?.voided,
    ).toBe(true);

    await page.getByTestId('undo-toast-action').click();
    await expect(sessionRow).toBeVisible();
    await expect(sessionRow).not.toContainText('ملغاة من السجل');
    await expect(
      page.getByTestId(`timer-session-edit-btn-${sessionId}`),
    ).toBeVisible();

    const sessionsAfterUndo = await readIndexedDbStore<{
      id: string;
      status: string;
      log_id: string | null;
    }>(page, 'timer_sessions');
    expect(
      sessionsAfterUndo.find((s) => s.id === sessionId)?.status,
    ).toBe('done');
    const logsAfterUndo = await readIndexedDbStore<{
      id: string;
      voided: boolean;
    }>(page, 'logs');
    expect(
      logsAfterUndo.find((l) => l.id === deletedSession?.log_id)?.voided,
    ).toBe(false);

    await expect(page.locator('select')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('59. Struggling Habit Inline Prompt (§8.3): renders calm strip inside HabitRow (zero modal, zero red), lowers target, persists hidden state after reload', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors, externalRequests } =
      attachPageAuditTrackers(page);

    await skipOnboarding(page, 'ar');

    const nowIso = new Date().toISOString();
    const today = localIsoDateOffset(0);
    const currentWs = saturdayWeekStart(today);
    const actionId = '98000000-0000-4000-8000-000000000001';

    await seedIndexedDbRows(page, {
      actions: [
        {
          id: actionId,
          user_id: LOCAL_USER_ID,
          goal_id: null,
          measure_type: 'count',
          unit: 'صفحة',
          name: 'قراءة متعثرة مؤقتًا',
          recurrence: 'daily',
          days_of_week: null,
          times_per_week: null,
          interval_days: null,
          interval_anchor: null,
          starts_on: addIsoDays(currentWs, -28),
          input_step: 10,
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
          id: '98000000-0000-4000-8000-000000000002',
          user_id: LOCAL_USER_ID,
          action_id: actionId,
          effective_from: addIsoDays(currentWs, -28),
          weekly_target: 70,
          points_weight: 2,
          created_at: nowIso,
          updated_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
      logs: [
        {
          id: '98000000-0000-4000-8000-000000000011',
          user_id: LOCAL_USER_ID,
          action_id: actionId,
          stage_id: null,
          log_date: addIsoDays(currentWs, -2),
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
        {
          id: '98000000-0000-4000-8000-000000000012',
          user_id: LOCAL_USER_ID,
          action_id: actionId,
          stage_id: null,
          log_date: addIsoDays(currentWs, -9),
          logged_at: nowIso,
          server_at: nowIso,
          quantity: 15,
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
        {
          id: '98000000-0000-4000-8000-000000000013',
          user_id: LOCAL_USER_ID,
          action_id: actionId,
          stage_id: null,
          log_date: addIsoDays(currentWs, -16),
          logged_at: nowIso,
          server_at: nowIso,
          quantity: 5,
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

    await page.goto('/ar/today');
    const row = page.getByTestId(`habit-row-${actionId}`);
    const strip = row.getByTestId(`stalled-strip-${actionId}`);

    await expect(strip).toBeVisible();
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);

    // Zero red warning classes inside the calm inline strip
    const hasRed = await strip.evaluate((el) =>
      /\b(?:text|bg|border|ring)-red-|#(?:ef4444|dc2626|f43f5e)\b/i.test(
        el.outerHTML,
      ),
    );
    expect(hasRed).toBe(false);

    // Open «خفّض الحصة», confirm suggested half target (35), and save
    await page.getByTestId(`stalled-target-btn-${actionId}`).click();
    await expect(
      page.getByTestId(`stalled-target-input-${actionId}`),
    ).toHaveValue('35');
    await page.getByTestId(`stalled-target-save-${actionId}`).click();

    // Strip disappears immediately and stays hidden after hard reload
    await expect(strip).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId(`habit-row-${actionId}`)).toBeVisible();
    await expect(page.getByTestId(`stalled-strip-${actionId}`)).toHaveCount(0);

    // Verify DB records persisted (stalled_ack_on, new target, action_adjustments)
    const actions = await readIndexedDbStore<{
      id: string;
      stalled_ack_on: string | null;
    }>(page, 'actions');
    expect(actions.find((a) => a.id === actionId)?.stalled_ack_on).toBe(today);

    const targets = await readIndexedDbStore<{
      action_id: string;
      weekly_target: number;
    }>(page, 'action_targets');
    expect(
      targets.some((t) => t.action_id === actionId && t.weekly_target === 35),
    ).toBe(true);

    const adjustments = await readIndexedDbStore<{
      action_id: string;
      source: string;
    }>(page, 'action_adjustments');
    expect(
      adjustments.some(
        (adj) =>
          adj.action_id === actionId && adj.source === 'struggling_prompt',
      ),
    ).toBe(true);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('60. Personal Templates (§5.10): save goal & action templates, prefill via custom <Select>, manage & soft-delete in SettingsSheet', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors, externalRequests } =
      attachPageAuditTrackers(page);

    await skipOnboarding(page, 'ar');
    const goalDeadline = localIsoDateOffset(30);

    // Save goal template
    await page.goto('/ar/goals/new');
    await expect(page.locator('select')).toHaveCount(0);
    await page.getByTestId('goal-form-name').fill('قالب قراءة ربع سنوي');
    await page.getByTestId('goal-form-unit').fill('صفحة');
    await page.getByTestId('goal-form-total-target').fill('240');
    await page.getByTestId('goal-form-deadline').fill(goalDeadline);
    await page.getByTestId('goal-save-template-btn').click();
    await expect(page.getByTestId('goal-template-saved-notice')).toContainText(
      'قالب قراءة ربع سنوي',
    );

    // Save action template
    await page.goto('/ar/habits/new');
    await expect(page.locator('select')).toHaveCount(0);
    await page.getByTestId('habit-form-name').fill('قالب ورد مسائي');
    await selectCustomOption(page, 'habit-form-measure', 'duration');
    await page.getByTestId('habit-form-unit').fill('دقيقة');
    await page.getByTestId('habit-form-weekly-target').fill('140');
    await page.getByTestId('habit-form-weight').fill('2');
    await page.getByTestId('habit-form-step').fill('10');
    await page.getByTestId('habit-save-template-btn').click();
    await expect(page.getByTestId('habit-template-saved-notice')).toContainText(
      'قالب ورد مسائي',
    );

    // Resolve saved template IDs
    const templates = await readIndexedDbStore<{
      id: string;
      name: string;
      kind: string;
      deleted_at: string | null;
    }>(page, 'templates');
    const goalTmpl = templates.find(
      (t) => t.kind === 'goal' && t.name === 'قالب قراءة ربع سنوي',
    );
    const actionTmpl = templates.find(
      (t) => t.kind === 'action' && t.name === 'قالب ورد مسائي',
    );
    expect(goalTmpl).toBeDefined();
    expect(actionTmpl).toBeDefined();

    // Reopen /ar/goals/new and prefill via custom <Select>
    await page.goto('/ar/goals/new');
    await expect(page.locator('select')).toHaveCount(0);
    await selectCustomOption(page, 'goal-form-template', goalTmpl!.id);
    await expect(page.getByTestId('goal-form-name')).toHaveValue(
      'قالب قراءة ربع سنوي',
    );
    await expect(page.getByTestId('goal-form-unit')).toHaveValue('صفحة');
    await expect(page.getByTestId('goal-form-total-target')).toHaveValue('240');
    await expect(page.getByTestId('goal-form-deadline')).toHaveValue(
      goalDeadline,
    );

    // Open SettingsSheet, confirm both templates listed, soft-delete goal template
    await page.getByTestId('header-settings-btn').click();
    const list = page.getByTestId('settings-templates-list');
    await expect(list).toBeVisible();
    await expect(list).toContainText('قالب قراءة ربع سنوي');
    await expect(list).toContainText('قالب ورد مسائي');

    await page.getByTestId(`settings-template-delete-${goalTmpl!.id}`).click();
    await expect(
      page.getByTestId(`settings-template-item-${goalTmpl!.id}`),
    ).toHaveCount(0);
    await expect(list).toContainText('قالب ورد مسائي');

    // Verify soft-delete preserved row with deleted_at !== null
    const afterDelete = await readIndexedDbStore<{
      id: string;
      deleted_at: string | null;
    }>(page, 'templates');
    expect(
      afterDelete.find((t) => t.id === goalTmpl!.id)?.deleted_at,
    ).not.toBeNull();

    // Reload /ar/goals/new and confirm «من قالب» selector no longer lists deleted template
    await page.goto('/ar/goals/new');
    await expect(page.getByTestId('goal-form-template')).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('61. CSV Export (UTF-8 BOM + CWE-1236) & Isolated Restore Drill (§8.1): verifies BOM, headers, rows with units, restore_ok badge, and intact live data', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors, externalRequests } =
      attachPageAuditTrackers(page);

    await skipOnboarding(page, 'ar');

    const nowIso = new Date().toISOString();
    const today = localIsoDateOffset(0);
    const goalId = '99000000-0000-4000-8000-000000000001';
    const actionId = '99000000-0000-4000-8000-000000000002';
    const logId = '99000000-0000-4000-8000-000000000005';

    await seedIndexedDbRows(page, {
      goals: [
        {
          id: goalId,
          user_id: LOCAL_USER_ID,
          period_id: null,
          parent_goal_id: null,
          name: 'هدف تصدير البيانات',
          note: null,
          measure_type: 'count',
          unit: 'صفحة',
          total_target: 120,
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
          name: 'قراءة للتصدير',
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
          id: '99000000-0000-4000-8000-000000000003',
          user_id: LOCAL_USER_ID,
          action_id: actionId,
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
          id: '99000000-0000-4000-8000-000000000004',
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
          id: logId,
          user_id: LOCAL_USER_ID,
          action_id: actionId,
          stage_id: null,
          log_date: today,
          logged_at: nowIso,
          server_at: nowIso,
          quantity: 20,
          kind: 'entry',
          source: 'manual',
          supersedes: [],
          scope: null,
          voided: false,
          voided_at: null,
          edited_at: null,
          seq: 1,
          note: '=SUM(A1:A2)',
          client_mutation_id: null,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
    });

    await page.goto('/ar/today');
    await page.getByTestId('header-settings-btn').click();
    await expect(page.getByTestId('settings-sheet')).toBeVisible();

    // Download CSV and inspect exact UTF-8 BOM + headers + rows + units + CWE-1236 neutralization
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('settings-export-csv-btn').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(
      /^mirror-export-\d{4}-\d{2}-\d{2}\.csv$/,
    );

    const downloadPath = await download.path();
    expect(downloadPath).not.toBeNull();
    const rawBytes = await fs.readFile(downloadPath!);
    expect(rawBytes[0]).toBe(0xef);
    expect(rawBytes[1]).toBe(0xbb);
    expect(rawBytes[2]).toBe(0xbf);

    const csvText = rawBytes.toString('utf8');
    expect(csvText.startsWith('\uFEFF')).toBe(true);
    expect(csvText).toContain(
      'record_type,id,date_or_week,name,parent_or_ref,measure_type,unit,quantity_canonical,quantity_user,target_or_weight,status_or_kind,source,voided,deleted_at,note,details',
    );
    expect(csvText).toContain('goals,99000000-0000-4000-8000-000000000001');
    expect(csvText).toContain('هدف تصدير البيانات');
    expect(csvText).toContain('actions,99000000-0000-4000-8000-000000000002');
    expect(csvText).toContain('قراءة للتصدير');
    expect(csvText).toContain('logs,99000000-0000-4000-8000-000000000005');
    expect(csvText).toContain(',صفحة,');
    expect(csvText).toContain("'=SUM(A1:A2)");
    await expect(page.getByTestId('settings-export-csv-status')).toBeVisible();

    // Run isolated local restore drill
    await page.getByTestId('settings-restore-drill-btn').click();
    await expect(page.getByTestId('settings-restore-drill-result')).toContainText(
      'تطابق كامل في الاستعادة التجريبية',
    );
    await expect(page.getByTestId('settings-sheet')).toContainText(
      'استعادة متطابقة',
    );

    const snapshots = await readIndexedDbStore<{
      note: string | null;
      restore_ok: boolean | null;
      restore_tested_at: string | null;
    }>(page, 'export_snapshots');
    expect(
      snapshots.some(
        (s) =>
          s.note === 'restore-drill' &&
          s.restore_ok === true &&
          s.restore_tested_at !== null,
      ),
    ).toBe(true);

    // Close settings and verify live data remains completely intact
    await page.getByTestId('settings-close-btn').click();
    await expect(page.getByTestId(`habit-day-total-${actionId}`)).toContainText(
      '20 صفحة',
    );

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('62. Responsive containment across 320, 360, 390, 430, 768, 1280px (AR RTL & EN LTR, zero overflow, zero native <select>, zero console/CSP errors)', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors, externalRequests } =
      attachPageAuditTrackers(page);

    await skipOnboarding(page, 'ar');

    const nowIso = new Date().toISOString();
    const today = localIsoDateOffset(0);
    const currentWs = saturdayWeekStart(today);
    const durId = '9a000000-0000-4000-8000-000000000001';
    const stalledId = '9a000000-0000-4000-8000-000000000002';

    await seedIndexedDbRows(page, {
      actions: [
        {
          id: durId,
          user_id: LOCAL_USER_ID,
          goal_id: null,
          measure_type: 'duration',
          unit: 'ساعة',
          name: 'جلسة تركيز ممتدة بالعربية',
          recurrence: 'daily',
          days_of_week: null,
          times_per_week: null,
          interval_days: null,
          interval_anchor: null,
          starts_on: today,
          input_step: 1800,
          is_paused: false,
          paused_until: null,
          sort_order: 0,
          unit_key: 'u_hour',
          is_archived: false,
          stalled_ack_on: null,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
        {
          id: stalledId,
          user_id: LOCAL_USER_ID,
          goal_id: null,
          measure_type: 'count',
          unit: 'صفحة',
          name: 'قراءة أسبوعية بمتابعة',
          recurrence: 'daily',
          days_of_week: null,
          times_per_week: null,
          interval_days: null,
          interval_anchor: null,
          starts_on: addIsoDays(currentWs, -28),
          input_step: 10,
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
          id: '9a000000-0000-4000-8000-000000000003',
          user_id: LOCAL_USER_ID,
          action_id: durId,
          effective_from: today,
          weekly_target: 25200,
          points_weight: 2,
          created_at: nowIso,
          updated_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
        {
          id: '9a000000-0000-4000-8000-000000000004',
          user_id: LOCAL_USER_ID,
          action_id: stalledId,
          effective_from: addIsoDays(currentWs, -28),
          weekly_target: 70,
          points_weight: 1,
          created_at: nowIso,
          updated_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        },
      ],
      logs: [
        {
          id: '9a000000-0000-4000-8000-000000000011',
          user_id: LOCAL_USER_ID,
          action_id: stalledId,
          stage_id: null,
          log_date: addIsoDays(currentWs, -2),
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
        {
          id: '9a000000-0000-4000-8000-000000000012',
          user_id: LOCAL_USER_ID,
          action_id: stalledId,
          stage_id: null,
          log_date: addIsoDays(currentWs, -9),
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
        {
          id: '9a000000-0000-4000-8000-000000000013',
          user_id: LOCAL_USER_ID,
          action_id: stalledId,
          stage_id: null,
          log_date: addIsoDays(currentWs, -16),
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

    // Activate running timer so ActiveTimerBar renders across all audited viewports
    await page.goto('/ar/today');
    await page.getByTestId(`habit-timer-btn-${durId}`).click();
    await expect(page.getByTestId('active-timer-bar')).toBeVisible();
    await expect(page.getByTestId(`stalled-strip-${stalledId}`)).toBeVisible();

    const viewports = [
      { width: 320, height: 568 },
      { width: 360, height: 740 },
      { width: 390, height: 844 },
      { width: 430, height: 932 },
      { width: 768, height: 1024 },
      { width: 1280, height: 800 },
    ] as const;

    const routes = [
      { path: '/ar/today', dir: 'rtl' },
      { path: '/en/today', dir: 'ltr' },
      { path: '/ar/goals/new', dir: 'rtl' },
      { path: '/en/habits/new', dir: 'ltr' },
    ] as const;

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const route of routes) {
        await page.goto(route.path);
        await expect(page.locator('html')).toHaveAttribute('dir', route.dir);
        await expect(page.locator('select')).toHaveCount(0);
        await expect(page.getByTestId('active-timer-bar')).toBeVisible();

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1,
        );
        expect(
          overflow,
          `Horizontal overflow on ${route.path} at ${vp.width}px`,
        ).toBe(false);
      }
    }

    // Stop timer cleanly before closing
    await page.getByTestId('active-timer-stop').click();
    await expect(page.getByTestId('active-timer-bar')).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });
});
