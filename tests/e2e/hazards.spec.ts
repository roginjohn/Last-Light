import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; debug: Record<string, number | string | boolean> };
type Api = {
  stats(): Stats;
  teleport(x: number, z: number): void;
  ignite(wall: number): void;
  strike(): void;
};
const debug = async (page: Page, key: string) =>
  (await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats())).debug[key];

/**
 * Hazards (B44): a wall catches fire (the feed says so, flames burn); lightning strikes; walking
 * into a toxic zone without a mask builds toxin (the HUD chip shows it).
 */
test('hazards: fire, lightning, toxic air', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&time=day&flags=-zombies');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await expect.poll(() => debug(page, 'hazards.burning'), { timeout: 20_000 }).toBe(0); // hazards loaded

  await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.ignite(0));
  await expect.poll(() => debug(page, 'hazards.burning'), { timeout: 15_000 }).toBeGreaterThan(0);
  await expect(page.locator('#ui .ll-feed')).toContainText('Fire!', { timeout: 15_000 });

  await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.strike());
  await expect(page.locator('#ui .ll-feed')).toContainText('Lightning', { timeout: 15_000 });

  await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.teleport(-144, 144)); // St. Agnes quarantine
  await expect(page.locator('#ui .ll-feed')).toContainText('toxic air', { timeout: 20_000 });
  await expect(page.locator('#ui .ll-hazard-chips')).toContainText('Toxin', { timeout: 20_000 });
  expect(errors).toEqual([]);
});
