import { expect, test } from '@playwright/test';
import { stats, ticks } from '../support/mobile';

// Every other spec blocks the worker (playwright.config.ts); this one is about it.
test.use({ serviceWorkers: 'allow' });

/**
 * The offline-ready app on a phone (B58): the B55 desktop test at a phone's size, touch and all. After
 * one visit online the game starts and plays with no network.
 */
test('on a phone, after one visit the game starts and plays offline', async ({ page, context, browserName }) => {
  // Playwright's WebKit can't answer a page from a service worker once it's offline (the reload
  // fails inside the browser), so the iPhone engine is checked by hand on the device (PROGRESS's
  // device list); here it's the Android phone on Chromium.
  test.skip(browserName === 'webkit', 'Playwright WebKit: no offline reload through a service worker');
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?debug=1&seed=7&quality=low&time=day&flags=-zombies,-audio');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 90_000 });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), { timeout: 90_000 }).toBe(true);
  const files = await page.evaluate(async () => {
    const keys = (await caches.keys()).filter((k) => k.startsWith('ll-'));
    return (await (await caches.open(keys[0] ?? '')).keys()).length;
  });
  expect(files).toBeGreaterThan(100);

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 90_000 });
  await page
    .getByRole('button', { name: 'Start' })
    .tap({ timeout: 5_000 })
    .catch(() => {});
  await expect(page.locator('#ui .ll-vitals')).toBeVisible({ timeout: 60_000 });
  const t0 = (await stats(page)).tick;
  await ticks(page, 5);
  expect((await stats(page)).tick).toBeGreaterThan(t0);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  expect(errors).toEqual([]);
  await context.setOffline(false);
});
