import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; debug: Record<string, number | string | boolean> };
type Api = { stats(): Stats; teleport(x: number, z: number): void };
const debug = async (page: Page, key: string) =>
  (await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats())).debug[key];
const teleport = (page: Page, x: number, z: number) =>
  page.evaluate(([px, pz]) => (window as unknown as { __lastLight: Api }).__lastLight.teleport(px, pz), [x, z] as const);

/** Water (B26): Mirror Lake is drawn, Rook swims in it (with a feed line) and wades at the river's ford. */
test('water: swim in Mirror Lake, wade at the ford', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&time=day&flags=-zombies');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  expect(await debug(page, 'player.water')).toBe(0);

  await teleport(page, 55, 47); // deep water east of the lake's island (B33)
  await expect.poll(() => debug(page, 'player.water'), { timeout: 15_000 }).toBe(2);
  expect(Number(await debug(page, 'water.depth'))).toBeGreaterThan(1);
  await expect(page.locator('#ui .ll-feed')).toContainText('Swimming', { timeout: 15_000 });

  await teleport(page, -28, -44); // the river's western ford
  await expect.poll(() => debug(page, 'player.water'), { timeout: 15_000 }).toBe(1);
  expect(errors).toEqual([]);
});
