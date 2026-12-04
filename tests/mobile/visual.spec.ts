import { expect, test, type Page } from '@playwright/test';

/**
 * Mobile visual goldens (M2, MOBILE_PLAN §7.1): the phone HUD, pause menu, inventory and rotate card
 * at 852×393 and 750×342. Only the UI is compared: the 3D scene is hidden (its pixels are covered
 * by the look-dev goldens), and the clock, feed and build label, which change with time, are masked.
 * Chromium only: one engine is enough to catch layout regressions, and WebKit's font rendering varies.
 * After an intended change: `npx playwright test tests/mobile/visual.spec.ts --project=mobile-chromium --update-snapshots`.
 */

const SIZES = [
  [852, 393],
  [750, 342],
] as const;

async function open(page: Page, w: number, h: number): Promise<void> {
  await page.setViewportSize({ width: w, height: h });
  await page.goto('/?seed=4&quality=low&time=day');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await page.addStyleTag({ content: '#game { visibility: hidden } body { background: #4b5a46 }' });
}
const masks = (page: Page) => [page.locator('.ll-night'), page.locator('.ll-feed'), page.locator('#build')];

for (const [w, h] of SIZES) {
  test.describe(`${w}×${h}`, () => {
    test.beforeEach(({ browserName }) => test.skip(browserName !== 'chromium', 'goldens are taken on Chromium'));

    test('phone HUD', async ({ page }) => {
      await open(page, w, h);
      // The HUD once its lazy parts are in (the build button, level badge and minimap), so the shot
      // doesn't race them; the minimap's map turns with Rook, so only its frame is compared.
      await expect(page.locator('.ll-minimap')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole('button', { name: 'Build', exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('[aria-label^="Vitals · "]')).toBeVisible({ timeout: 30_000 });
      await expect(page).toHaveScreenshot(`mobile-hud-${w}x${h}.png`, { mask: [...masks(page), page.locator('.ll-minimap canvas')] });
    });

    test('pause menu', async ({ page }) => {
      await open(page, w, h);
      await page.getByRole('button', { name: 'Pause menu' }).tap();
      await page.getByRole('button', { name: 'Got it' }).tap(); // the one-time home-screen tip
      await page.getByRole('button', { name: 'Touch controls', exact: true }).tap();
      await expect(page).toHaveScreenshot(`mobile-pause-${w}x${h}.png`);
    });

    test('inventory', async ({ page }) => {
      await open(page, w, h);
      await page.getByRole('button', { name: 'Inventory' }).tap();
      await page.locator('[data-c=backpack][aria-label*="Baseball bat"]').tap();
      await expect(page).toHaveScreenshot(`mobile-inventory-${w}x${h}.png`);
    });

    test('rotate card (portrait)', async ({ page }) => {
      await open(page, h, w);
      await expect(page.locator('.ll-rotate')).toBeVisible();
      await expect(page).toHaveScreenshot(`mobile-rotate-${h}x${w}.png`);
    });
  });
}
