import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; debug: Record<string, number | string | boolean> };
type Api = { stats(): Stats; teleport(x: number, z: number): void; traderVisit(): void };
const debug = async (page: Page, key: string) =>
  String((await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats())).debug[key]);

/**
 * The trader (B41, mockup 19): Mack comes (debug) to the base, his cart stands by the house; E at the
 * cart opens the Trader tab with his offers and trust; with nothing to give, the buttons say what's needed.
 */
test('trader: Mack comes, E at his cart opens the Trader tab with his offers', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&time=day&flags=-zombies');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await expect.poll(() => debug(page, 'trader'), { timeout: 30_000 }).not.toBe('undefined');
  await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.traderVisit());
  await expect.poll(() => debug(page, 'trader.at'), { timeout: 10_000 }).not.toBe('none');
  await expect(page.locator('#ui .ll-feed')).toContainText("Mack's cart is at", { timeout: 10_000 });
  const [x = 0, z = 0] = (await debug(page, 'trader.at')).split(',').map(Number);
  await page.evaluate(([px, pz]) => (window as unknown as { __lastLight: Api }).__lastLight.teleport(px + 1.2, pz), [x, z] as const);
  await expect(page.locator('#ui .ll-prompt')).toContainText('Trade with Mack', { timeout: 20_000 });
  await page.keyboard.down('KeyE');
  const tab = page.getByRole('region', { name: 'Trader' });
  await expect(tab).toBeVisible({ timeout: 20_000 });
  await page.keyboard.up('KeyE');
  await expect(tab).toContainText('Mack the Peddler');
  await expect(tab).toContainText('Trust 1/5');
  await expect(tab.locator('.ll-trade-row')).toHaveCount(5);
  await expect(tab.getByRole('button', { name: /^Need / }).first()).toBeDisabled();
  expect(errors).toEqual([]);
});
