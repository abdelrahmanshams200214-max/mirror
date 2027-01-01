import { expect, test } from '@playwright/test';
import {
  attachPageAuditTrackers,
  LOCAL_USER_ID,
  localIsoDateOffset,
  seedIndexedDbRows,
  skipOnboarding,
} from './helpers';

test.describe('PWA Service Worker Offline Reload (ADR-11), Viewports & Auto-Resume Audit', () => {
  test('41. PWA Service Worker caches App Shell and reloads /ar/today completely OFFLINE with logged data intact', async ({
    page,
    context,
  }) => {
    const { consoleErrors, pageErrors } = attachPageAuditTrackers(page);

    await skipOnboarding(page, 'ar');
    await page.goto('/ar/habits/new');
    await page.getByTestId('habit-form-name').fill('ورد أوفلاين');
    await page.getByTestId('habit-form-unit').fill('صفحة');
    await page.getByTestId('habit-form-weekly-target').fill('70');
    await page.getByTestId('habit-form-step').fill('10');
    await page.getByTestId('habit-form-submit').click();

    await page.goto('/ar/today');
    await page.locator('[data-testid^="habit-quick-add-"]').first().click();
    const totalEl = page.locator('[data-testid^="habit-day-total-"]').first();
    await expect(totalEl).toContainText('10 صفحة');

    // Wait for /sw.js to be active, controlling the page, and having warmed static assets
    await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) {
        throw new Error('serviceWorker unsupported');
      }
      const reg = await navigator.serviceWorker.ready;
      const worker = reg.active ?? navigator.serviceWorker.controller;
      if (!worker) throw new Error('no active service worker');

      const urls: string[] = [];
      document.querySelectorAll('script[src], link[href]').forEach((el) => {
        const raw = el.getAttribute('src') ?? el.getAttribute('href');
        if (raw && raw.startsWith('/_next/static/')) urls.push(raw);
      });
      await new Promise<void>((resolve) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => resolve();
        worker.postMessage({ type: 'WARM_ASSETS', urls }, [channel.port2]);
        setTimeout(resolve, 2500);
      });
    });

    // Ensure controller is attached before switching offline
    const hasController = await page.evaluate(
      () => Boolean(navigator.serviceWorker.controller),
    );
    if (!hasController) {
      await page.reload();
      await page.waitForFunction(() =>
        Boolean(navigator.serviceWorker.controller),
      );
    }

    // Go completely OFFLINE and reload!
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });

    await expect(page.getByTestId('today-screen')).toBeVisible();
    await expect(page.getByTestId('offline-badge')).toBeVisible();
    await expect(page.getByText('ورد أوفلاين')).toBeVisible();
    await expect(
      page.locator('[data-testid^="habit-day-total-"]').first(),
    ).toContainText('10 صفحة');

    await context.setOffline(false);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('42. Responsive AR (RTL) Mobile audit at 320px & 390x844: 0 overflow, 0 console/CSP/font errors, >=48px targets', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors, externalRequests } =
      attachPageAuditTrackers(page);

    await skipOnboarding(page, 'ar');

    for (const vp of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      for (const route of ['/ar/today', '/ar/goals', '/ar/periods', '/ar/habits', '/ar/progress', '/ar/progress/obstacles']) {
        await page.goto(route);
        await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth >
            window.innerWidth + 1,
        );
        expect(overflow, `Horizontal overflow on ${route} at ${vp.width}px`).toBe(
          false,
        );

        const navLinks = page.getByTestId('mobile-bottom-nav').locator('a');
        await expect(navLinks).toHaveCount(5);
        for (let i = 0; i < 5; i++) {
          const box = await navLinks.nth(i).boundingBox();
          expect(box).not.toBeNull();
          expect(box!.height).toBeGreaterThanOrEqual(48);
          expect(box!.width).toBeGreaterThanOrEqual(48);
        }
      }
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('43. Responsive EN (LTR) Mobile audit at 320px & 390x844: 0 overflow, 0 console/CSP/font errors, >=48px targets', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors, externalRequests } =
      attachPageAuditTrackers(page);

    await skipOnboarding(page, 'en');

    for (const vp of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      for (const route of ['/en/today', '/en/goals', '/en/periods', '/en/habits', '/en/progress', '/en/progress/obstacles']) {
        await page.goto(route);
        await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');

        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth >
            window.innerWidth + 1,
        );
        expect(overflow, `Horizontal overflow on ${route} at ${vp.width}px`).toBe(
          false,
        );

        const navLinks = page.getByTestId('mobile-bottom-nav').locator('a');
        await expect(navLinks).toHaveCount(5);
        for (let i = 0; i < 5; i++) {
          const box = await navLinks.nth(i).boundingBox();
          expect(box).not.toBeNull();
          expect(box!.height).toBeGreaterThanOrEqual(48);
          expect(box!.width).toBeGreaterThanOrEqual(48);
        }
      }
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('44. Tablet 768x1024 audit on AR RTL & EN LTR: 0 overflow, 0 console errors, desktop rail active', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors, externalRequests } =
      attachPageAuditTrackers(page);
    await page.setViewportSize({ width: 768, height: 1024 });
    await skipOnboarding(page, 'ar');

    for (const route of ['/ar/today', '/ar/goals', '/ar/progress', '/en/periods', '/en/habits', '/en/progress/obstacles']) {
      await page.goto(route);
      await expect(page.getByTestId('desktop-nav')).toBeVisible();
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflow, `Horizontal overflow on ${route} at 768px`).toBe(false);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('45. Desktop 1280x800 audit on AR RTL & EN LTR: 0 overflow, 0 external requests, ADR-20 quiet obsidian dark tokens & IBM Plex Sans Arabic active', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors, externalRequests } =
      attachPageAuditTrackers(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await skipOnboarding(page, 'ar');

    for (const route of ['/ar/today', '/ar/goals', '/en/today', '/en/goals']) {
      await page.goto(route);
      const tokens = await page.evaluate(() => {
        const s = getComputedStyle(document.documentElement);
        return {
          bg: s.getPropertyValue('--bg').trim(),
          acc: s.getPropertyValue('--acc').trim(),
          accFg: s.getPropertyValue('--acc-fg').trim(),
          amber: s.getPropertyValue('--amber').trim(),
          amberFg: s.getPropertyValue('--amber-fg').trim(),
          fontFamily: s.fontFamily,
          overflow:
            document.documentElement.scrollWidth > window.innerWidth + 1,
        };
      });
      expect(tokens.bg).toBe('#080c10');
      expect(tokens.acc).toBe('#34d399');
      expect(tokens.accFg).toBe('#022c22');
      expect(tokens.amber).toBe('#fbbf24');
      expect(tokens.amberFg).toBe('#080c10');
      if (route.startsWith('/ar')) {
        expect(tokens.fontFamily).toContain('IBM Plex Sans Arabic');
      }
      expect(tokens.overflow).toBe(false);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('46. Expired paused goal auto-resumes on app open and shows calm in-app notice banner (§3.2 #5)', async ({
    page,
  }) => {
    await skipOnboarding(page, 'ar');
    const nowIso = new Date().toISOString();
    const expiredId = '77777777-7777-4777-8777-777777777771';

    await seedIndexedDbRows(page, {
      goals: [
        {
          id: expiredId,
          user_id: LOCAL_USER_ID,
          period_id: null,
          parent_goal_id: null,
          name: 'هدف مستأنف تلقائيًا',
          note: null,
          measure_type: 'count',
          unit: 'صفحة',
          total_target: 100,
          deadline: null,
          status: 'paused',
          paused_from: localIsoDateOffset(-10),
          paused_until: localIsoDateOffset(-2),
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
    });

    await page.goto('/ar/today');
    await expect(page.getByTestId('auto-resumed-banner')).toBeVisible();
    await expect(page.getByTestId('auto-resumed-banner')).toContainText(
      'هدف مستأنف تلقائيًا',
    );
  });
});
