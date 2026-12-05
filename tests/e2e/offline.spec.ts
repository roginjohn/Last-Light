import { expect, test, type Page } from '@playwright/test';

type Api = { stats(): { tick: number } };
const tick = (page: Page) => page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats().tick);

// Every other spec blocks the worker (playwright.config.ts); this one is about it.
test.use({ serviceWorkers: 'allow' });

/**
 * Offline-ready app (B55, ADR 0060): after one visit online the worker holds the whole build, so the
 * game starts and plays with no network, menus (lazy chunks) included.
 */
test('after one visit the game starts and plays offline', async ({ page, context }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const url = '/?debug=1&seed=7&quality=low&time=day&flags=-zombies,-audio';
  await page.goto(url);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });

  // The worker installs (every file of the build in one cache) and takes the page.
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), { timeout: 60_000 }).toBe(true);
  const cached = await page.evaluate(async () => {
    const keys = (await caches.keys()).filter((k) => k.startsWith('ll-'));
    const cache = await caches.open(keys[0] ?? '');
    const urls = (await cache.keys()).map((r) => new URL(r.url).pathname);
    return { caches: keys.length, files: urls.length, index: urls.includes('/index.html'), maps: urls.some((u) => u.endsWith('.map')) };
  });
  expect(cached.caches).toBe(1);
  expect(cached.files).toBeGreaterThan(100); // code, styles, icons, manifest and the sounds
  expect(cached.index).toBe(true);
  expect(cached.maps).toBe(false);

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  await page
    .getByRole('button', { name: 'Start' })
    .click({ timeout: 5_000 })
    .catch(() => {});
  await expect(page.locator('#ui .ll-vitals')).toBeVisible({ timeout: 30_000 });
  const t0 = await tick(page);
  await expect.poll(() => tick(page), { timeout: 60_000 }).toBeGreaterThan(t0 + 5);

  // Menus are lazy chunks: they come from the cache too.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Quick settings' })).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Quick settings' })).toBeHidden({ timeout: 30_000 });
  await page.keyboard.press('Tab');
  await expect(page.getByRole('dialog', { name: 'Last Light' })).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  expect(errors).toEqual([]);
  await context.setOffline(false);
});
