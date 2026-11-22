import { expect, test, type Page } from '@playwright/test';

type Stats = { debug: Record<string, number | string | boolean> };
type Api = { stats(): Stats; teleport(x: number, z: number): void };
const debug = async (page: Page, key: string) =>
  (await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats())).debug[key];
const teleport = (page: Page, x: number, z: number) =>
  page.evaluate(([px, pz]) => (window as unknown as { __lastLight: Api }).__lastLight.teleport(px, pz), [x, z] as const);

/**
 * Interiors (B30): a street house is hollow; inside it, its roof is cut away (one roof hidden),
 * and the "Search house" spot is inside by the shelf; outside again, the roof is back.
 */
test('interiors: go into a house, the roof cuts away; the search is inside; out again, the roof is back', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&time=day&flags=-zombies');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await teleport(page, -10, -6.5); // the porch of the house at (-11, -11.5)
  await expect.poll(() => debug(page, 'world.roofsHidden'), { timeout: 10_000 }).toBe(0);
  await teleport(page, -8.4, -12.8); // inside, by the shelf
  await expect.poll(() => debug(page, 'world.roofsHidden'), { timeout: 10_000 }).toBe(1);
  await expect(page.locator('#ui .ll-prompt')).toContainText('Search house', { timeout: 10_000 });
  await teleport(page, -10, -6.5);
  await expect.poll(() => debug(page, 'world.roofsHidden'), { timeout: 10_000 }).toBe(0);
  expect(errors).toEqual([]);
});
