import { expect, test } from '@playwright/test';
import {
  attachPageAuditTrackers,
  skipOnboarding,
} from './helpers';

function buildE2eV11Payload() {
  return {
    v: 11,
    lang: 'ar',
    createdAt: '2026-03-01',
    weekStart: 6,
    tz: 'Africa/Cairo',
    restDow: null,
    periods: [
      {
        id: 'p_e2e_1',
        name: 'فترة الترحيل',
        nameKey: 'q1',
        title: 'ربع تجريبي',
        start: '2026-01-01',
        end: '2026-03-31',
        mainGoalId: 'g_e2e_hours',
        archived: false,
      },
    ],
    goals: [
      {
        id: 'g_e2e_hours',
        name: 'دراسة الإنجليزية v11',
        metric: 'duration',
        unit: 'ساعة',
        total: 100,
        deadline: '2026-12-31',
        periodId: 'p_e2e_1',
        stages: [],
        parentId: null,
        createdAt: '2026-03-01',
        state: 'active',
        fav: true,
        links: [{ label: 'المصدر', url: 'https://example.com/english' }],
        hist: [],
      },
      {
        id: 'g_e2e_minutes',
        name: 'رياضة دقائق v11',
        metric: 'duration',
        unit: 'دقيقة',
        total: 300,
        deadline: '',
        periodId: null,
        stages: [],
        parentId: null,
        createdAt: '2026-03-01',
        state: 'active',
      },
      {
        id: 'g_e2e_pages',
        name: 'قراءة صفحات v11',
        metric: 'count',
        unit: 'صفحة',
        total: 200,
        deadline: '',
        periodId: 'p_e2e_1',
        stages: [],
        parentId: null,
        createdAt: '2026-03-01',
        state: 'active',
      },
      {
        id: 'g_e2e_stages',
        name: 'خطة المراحل v11',
        metric: 'stages',
        unit: '',
        total: 3,
        periodId: 'p_e2e_1',
        stages: [
          { id: 'st_e2e_1', name: 'الخطوة الأولى', at: '2026-03-02' },
          { id: 'st_e2e_2', name: 'الخطوة الثانية', at: '2026-03-05' },
          { id: 'st_e2e_3', name: 'الخطوة الثالثة', at: null },
        ],
        createdAt: '2026-03-01',
        state: 'active',
      },
    ],
    actions: [
      {
        id: 'a_e2e_hours',
        name: 'جلسة إنجليزية v11',
        goalId: 'g_e2e_hours',
        metric: 'duration',
        unit: 'ساعة',
        weekly: 7,
        weight: 2,
        step: 0.25,
        goalSince: '2026-03-01',
        repeat: { type: 'daily' },
        order: 0,
        since: '2026-03-01',
        off: false,
      },
      {
        id: 'a_e2e_minutes',
        name: 'مشي صباحي v11',
        goalId: 'g_e2e_minutes',
        metric: 'duration',
        unit: 'دقيقة',
        weekly: 140,
        weight: 1,
        step: 0.25,
        goalSince: '2026-03-01',
        repeat: { type: 'daily' },
        order: 1,
        since: '2026-03-01',
        off: false,
      },
      {
        id: 'a_e2e_pages',
        name: 'ورد قراءة v11',
        goalId: 'g_e2e_pages',
        metric: 'count',
        unit: 'صفحة',
        weekly: 70,
        weight: 3,
        step: 5,
        goalSince: '2026-03-01',
        repeat: { type: 'daily' },
        order: 2,
        since: '2026-03-01',
        off: false,
      },
    ],
    rows: [
      {
        id: 'r_e2e_1',
        n: 1,
        date: '2026-03-07',
        at: '09:00',
        actionId: 'a_e2e_hours',
        qty: 1.5,
        kind: 'entry',
        source: 'manual',
        supersedes: [],
        voided: false,
      },
      {
        id: 'r_e2e_2',
        n: 2,
        date: '2026-03-07',
        at: '10:00',
        actionId: 'a_e2e_minutes',
        qty: 45,
        kind: 'entry',
        source: 'manual',
        supersedes: [],
        voided: false,
      },
      {
        id: 'r_e2e_3',
        n: 3,
        date: '2026-03-08',
        at: '20:00',
        actionId: 'a_e2e_pages',
        qty: 20,
        kind: 'entry',
        source: 'manual',
        supersedes: [],
        voided: false,
      },
    ],
    weekSnaps: {
      '2026-03-07': {
        at: '2026-03-13T23:59:00Z',
        why: 'close',
        actions: {
          a_e2e_hours: { quota: 7, weight: 2 },
          a_e2e_minutes: { quota: 140, weight: 1 },
          a_e2e_pages: { quota: 70, weight: 3 },
        },
        goals: {
          g_e2e_hours: { total: 100 },
          g_e2e_pages: { total: 200 },
        },
      },
    },
    reasons: {
      '2026-03-09': 'other',
    },
    notes: {
      '2026-03-10': 'ملاحظة يوم مستقلة محفوظة بقاعدة ADR-02',
    },
    rest: {},
    exc: {},
    negatives: [
      {
        id: 'n_e2e_1',
        name: 'سهر',
        weight: 2,
        archived: false,
        since: '2026-03-01',
      },
    ],
    neg: {
      '2026-03-08': {
        n_e2e_1: { v: 1, r: 'tired', note: '' },
      },
    },
    templates: [],
    timers: {},
    meta: {
      lastExportAt: '2026-03-12T10:00:00Z',
      exportReminder: true,
      showRate: true,
      lastTab: 'today',
    },
  };
}

test.describe('Milestone v1.1 Production E2E — Calm Light Theme (ADR-18), Auth & v10/v11 Importer', () => {
  test('47. Calm Light Theme toggle, persistence across reload, and dual-theme responsive/CSP audit at 390x844 & 1280x800 (AR & EN)', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors, externalRequests } =
      attachPageAuditTrackers(page);

    await skipOnboarding(page, 'ar');

    // Starts in calm dark theme by default
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Header quick toggle -> switches to light immediately with exact ADR-18 tokens
    await page.getByTestId('header-theme-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    const lightTokens = await page.evaluate(() => {
      const s = getComputedStyle(document.documentElement);
      const metaTheme = document
        .querySelector('meta[name="theme-color"]')
        ?.getAttribute('content');
      return {
        bg: s.getPropertyValue('--bg').trim(),
        card: s.getPropertyValue('--card').trim(),
        acc: s.getPropertyValue('--acc').trim(),
        accFg: s.getPropertyValue('--acc-fg').trim(),
        amber: s.getPropertyValue('--amber').trim(),
        amberFg: s.getPropertyValue('--amber-fg').trim(),
        metaTheme,
        stored: window.localStorage.getItem('mirror-theme'),
      };
    });
    const normalizeHex = (hex: string) =>
      hex.toLowerCase() === '#fff' ? '#ffffff' : hex.toLowerCase();
    expect(normalizeHex(lightTokens.bg)).toBe('#f5f7fa');
    expect(normalizeHex(lightTokens.card)).toBe('#ffffff');
    expect(normalizeHex(lightTokens.acc)).toBe('#18794e');
    expect(normalizeHex(lightTokens.accFg)).toBe('#ffffff');
    expect(normalizeHex(lightTokens.amber)).toBe('#8a5a00');
    expect(normalizeHex(lightTokens.amberFg)).toBe('#ffffff');
    expect(lightTokens.metaTheme).toBe('#f5f7fa');
    expect(lightTokens.stored).toBe('light');

    // Reload -> persists in light mode (zero flash via /theme-init.js)
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    // Verify 3-way appearance control in SettingsSheet (dark / light / system)
    await page.getByTestId('header-settings-btn').click();
    await expect(page.getByTestId('settings-theme-select')).toBeVisible();
    await page.getByTestId('settings-theme-system').click();
    const storedSystem = await page.evaluate(() =>
      window.localStorage.getItem('mirror-theme'),
    );
    expect(storedSystem).toBe('system');
    await page.getByTestId('settings-theme-light').click();
    await page.getByTestId('settings-close-btn').click();

    // Responsive & zero-console-error audit in BOTH light & dark themes at 390x844 and 1280x800 (AR & EN)
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        window.localStorage.setItem('mirror-theme', t);
      }, theme);
      for (const vp of [
        { width: 390, height: 844 },
        { width: 1280, height: 800 },
      ]) {
        await page.setViewportSize(vp);
        for (const route of ['/ar/today', '/en/today', '/ar/import', '/en/auth']) {
          await page.goto(route);
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
          const expectedDir = route.startsWith('/ar') ? 'rtl' : 'ltr';
          await expect(page.locator('html')).toHaveAttribute('dir', expectedDir);

          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth > window.innerWidth + 1,
          );
          expect(
            overflow,
            `Overflow on ${route} in ${theme} theme at ${vp.width}x${vp.height}`,
          ).toBe(false);
        }
      }
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('48. Auth screen (/ar/auth, /en/auth), Open Redirect guard on /auth/callback, and post-first-log account card (§6 Step 5)', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachPageAuditTrackers(page);

    // 1. Open Redirect defense on /auth/callback?next=//evil.com & https://evil.com
    await page.goto('/auth/callback?next=//evil.com');
    await expect(page).toHaveURL(/http:\/\/127\.0\.0\.1:\d+\/ar\/auth\?status=invalid_link$/);
    await expect(page.getByTestId('auth-invalid-link-banner')).toBeVisible();

    await page.goto('/auth/callback?next=https://evil.com/steal');
    await expect(page).toHaveURL(/http:\/\/127\.0\.0\.1:\d+\/ar\/auth\?status=invalid_link$/);

    // 2. Email validation & calm local-only behavior on /en/auth
    await page.goto('/en/auth');
    await expect(page.getByTestId('auth-screen')).toBeVisible();
    await expect(page.getByTestId('auth-local-only-card')).toBeVisible();

    await page.getByTestId('auth-email-input').fill('invalid-email');
    await page.getByTestId('auth-submit-btn').click();
    await expect(page.getByTestId('auth-email-error')).toBeVisible();

    await page.getByTestId('auth-email-input').fill('mirror@example.com');
    await page.getByTestId('auth-submit-btn').click();
    await expect(
      page.getByTestId('auth-unconfigured-submit-banner'),
    ).toBeVisible();

    // 3. Post-first-log gentle account card appears on Today after 1st log and hides on "Later"
    await skipOnboarding(page, 'ar');
    await expect(page.getByTestId('account-prompt-card')).toHaveCount(0);

    await page.goto('/ar/habits/new');
    await page.getByTestId('habit-form-name').fill('قراءة هادئة');
    await page.getByTestId('habit-form-unit').fill('صفحة');
    await page.getByTestId('habit-form-weekly-target').fill('35');
    await page.getByTestId('habit-form-step').fill('5');
    await page.getByTestId('habit-form-submit').click();

    await page.goto('/ar/today');
    await page.locator('[data-testid^="habit-quick-add-"]').first().click();

    // Non-blocking account card appears below actions after first live log
    await expect(page.getByTestId('account-prompt-card')).toBeVisible();
    await page.getByTestId('account-prompt-later').click();
    await expect(page.getByTestId('account-prompt-card')).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('49. Full v11 JSON migration flow via /ar/import: 6-level report, data arrival in Today/Goals, duplicate rejection & corrupt file path reporting', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachPageAuditTrackers(page);

    await skipOnboarding(page, 'ar');

    // Open importer cleanly from SettingsSheet
    await page.getByTestId('header-settings-btn').click();
    await page.getByTestId('settings-open-v11-import').click();
    await expect(page).toHaveURL(/\/ar\/import$/);
    await expect(page.getByTestId('v11-import-screen')).toBeVisible();

    const v11Payload = buildE2eV11Payload();
    const v11Json = JSON.stringify(v11Payload, null, 2);

    // 1. Upload valid rich v11 JSON file
    await page.getByTestId('v11-import-file-input').setInputFiles({
      name: 'mirror-v11-sample.json',
      mimeType: 'application/json',
      buffer: Buffer.from(v11Json, 'utf8'),
    });

    await expect(page.getByTestId('v11-import-preview')).toBeVisible();
    await expect(page.getByTestId('v11-import-warnings')).toBeVisible();
    await expect(page.getByTestId('v11-import-warnings')).toContainText(
      '2026-03-10',
    );
    await expect(page.getByTestId('v11-import-warnings')).toContainText(
      '2026-03-07',
    );

    // All verification levels green
    await expect(page.getByTestId('v11-level1-status')).toContainText('سليم');
    await expect(page.getByTestId('v11-level2-status')).toContainText('سليم');
    await expect(page.getByTestId('v11-level4-status')).toContainText('سليم');
    await expect(page.getByTestId('v11-level6-status')).toContainText('سليم');

    // Confirm and execute atomic import
    await page.getByTestId('v11-import-confirm-checkbox').check();
    await page.getByTestId('v11-import-execute-btn').click();
    await expect(page.getByTestId('v11-import-success')).toBeVisible();

    // Verify downloadable Markdown migration report triggers cleanly
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('v11-import-download-report-btn').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(
      /^mirror-migration-report-\d{4}-\d{2}-\d{2}\.md$/,
    );

    // Verify imported data actually appears on Goals & Today
    await page.getByTestId('v11-import-open-goals-link').click();
    await expect(page).toHaveURL(/\/ar\/goals$/);
    await expect(page.getByText('دراسة الإنجليزية v11')).toBeVisible();
    await expect(page.getByText('خطة المراحل v11')).toBeVisible();

    await page.goto('/ar/today');
    await expect(page.getByText('جلسة إنجليزية v11')).toBeVisible();
    await expect(page.getByText('مشي صباحي v11')).toBeVisible();
    await expect(page.getByText('ورد قراءة v11')).toBeVisible();

    // 2. Re-uploading exact same v11 file is rejected as duplicate!
    await page.goto('/ar/import');
    await page.getByTestId('v11-import-file-input').setInputFiles({
      name: 'mirror-v11-sample.json',
      mimeType: 'application/json',
      buffer: Buffer.from(v11Json, 'utf8'),
    });
    await expect(page.getByTestId('v11-import-duplicate-banner')).toBeVisible();
    await expect(page.getByTestId('v11-import-execute-btn')).toBeDisabled();

    // 3. Corrupt file with broken actionId reference reports exact first invalid field path!
    const corrupt = buildE2eV11Payload();
    corrupt.rows[0]!.actionId = 'missing_action_id';
    await page.getByTestId('v11-import-file-input').setInputFiles({
      name: 'corrupt.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(corrupt), 'utf8'),
    });
    await expect(page.getByTestId('v11-import-error')).toBeVisible();
    await expect(page.getByTestId('v11-import-error')).toContainText(
      'rows[0].actionId',
    );

    // Existing imported data stayed completely untouched after corrupt file rejection
    await page.goto('/ar/goals');
    await expect(page.getByText('دراسة الإنجليزية v11')).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
