import { expect, type Locator, type Page } from '@playwright/test';

export const LOCAL_USER_ID = '00000000-0000-0000-0000-000000000000';

/**
 * Helper to complete onboarding via UI cleanly or skip directly into Today.
 */
export async function skipOnboarding(page: Page, locale: 'ar' | 'en' = 'ar') {
  await page.goto(`/${locale}/onboarding`);
  await page
    .getByTestId(locale === 'ar' ? 'onboarding-choose-ar' : 'onboarding-choose-en')
    .click();
  await page.getByTestId('onboarding-skip-btn').click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/today$`));
  await expect(page.getByTestId('today-screen')).toBeVisible();
}

/**
 * Seeds rows directly into browser IndexedDB (`mirror_db`) for deterministic E2E setup
 * (e.g. historical logs 10 days ago for arrival rate, expired paused goals, etc.).
 */
export async function seedIndexedDbRows(
  page: Page,
  tables: Record<string, Record<string, unknown>[]>,
) {
  await page.evaluate(async (payload) => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('mirror_db');
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const storeNames = Object.keys(payload).filter((name) =>
          db.objectStoreNames.contains(name),
        );
        if (storeNames.length === 0) {
          db.close();
          resolve();
          return;
        }
        const tx = db.transaction(storeNames, 'readwrite');
        for (const name of storeNames) {
          const store = tx.objectStore(name);
          for (const row of payload[name] ?? []) {
            store.put(row);
          }
        }
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      };
    });
  }, tables);
}

/** Reads all rows of a given IndexedDB store in `mirror_db`. */
export async function readIndexedDbStore<T = Record<string, unknown>>(
  page: Page,
  storeName: string,
): Promise<T[]> {
  return page.evaluate(async (name) => {
    return new Promise<T[]>((resolve, reject) => {
      const req = indexedDB.open('mirror_db');
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(name)) {
          db.close();
          resolve([]);
          return;
        }
        const tx = db.transaction([name], 'readonly');
        const store = tx.objectStore(name);
        const getAllReq = store.getAll();
        getAllReq.onsuccess = () => {
          db.close();
          resolve(getAllReq.result as T[]);
        };
        getAllReq.onerror = () => {
          db.close();
          reject(getAllReq.error);
        };
      };
    });
  }, storeName);
}

/** Returns local YYYY-MM-DD for offset days from now in Africa/Cairo (or specified tz). */
export function localIsoDateOffset(
  deltaDays: number,
  timeZone = 'Africa/Cairo',
): string {
  const dt = new Date(Date.now() + deltaDays * 86_400_000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(dt);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/** Attaches listeners tracking console errors, page errors, CSP violations, and external font/network requests. */
export function attachPageAuditTrackers(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const externalRequests: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('request', (req) => {
    const url = req.url();
    if (
      url.startsWith('http://') ||
      url.startsWith('https://')
    ) {
      try {
        const parsed = new URL(url);
        if (
          parsed.hostname !== '127.0.0.1' &&
          parsed.hostname !== 'localhost'
        ) {
          externalRequests.push(url);
        }
      } catch {
        // Ignore
      }
    }
  });

  return { consoleErrors, pageErrors, externalRequests };
}

/**
 * Selects an option from our custom portal-based `<Select>` component
 * by clicking the combobox trigger and choosing `[data-option-value="..."]`.
 */
export async function selectCustomOption(
  page: Page,
  triggerOrTestId: string | Locator,
  value: string,
) {
  const trigger =
    typeof triggerOrTestId === 'string'
      ? page.getByTestId(triggerOrTestId)
      : triggerOrTestId;
  await trigger.waitFor({ state: 'visible' });
  const role = await trigger.getAttribute('role');
  if (role === 'radiogroup') {
    await trigger
      .locator(`[role="radio"][data-option-value=${JSON.stringify(value)}]`)
      .click();
    return;
  }
  await trigger.click();
  const listbox = page.locator('[role="listbox"]').last();
  await expect(listbox).toBeVisible();
  const option = listbox.locator(
    `[role="option"][data-option-value=${JSON.stringify(value)}]`,
  );
  await option.click();
  await expect(listbox).toBeHidden();
}

/** Opens a custom `<Select>` portal, returns its option locators, and keeps it open for assertions/closing. */
export async function openCustomSelectListbox(
  page: Page,
  triggerOrTestId: string | Locator,
): Promise<Locator> {
  const trigger =
    typeof triggerOrTestId === 'string'
      ? page.getByTestId(triggerOrTestId)
      : triggerOrTestId;
  await trigger.click();
  const listbox = page.locator('[role="listbox"]').last();
  await expect(listbox).toBeVisible();
  return listbox;
}
