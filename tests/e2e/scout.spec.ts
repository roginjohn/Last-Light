import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; debug: Record<string, number | string | boolean> };
type Api = { stats(): Stats; teleport(x: number, z: number): void };
const stats = (page: Page): Promise<Stats> => page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats());
const debug = async (page: Page, key: string) => (await stats(page)).debug[key];

/**
 * Scout (B24): he waits by the shop on day 2 and joins when Rook comes close; G opens his command
 * menu and the number keys pick a command there (not the quickbar); the HUD's Scout button does the same.
 */
test('Scout: found on day 2, then commanded with G and 1–5, and with the Scout button', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&day=2&time=day&flags=-zombies');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await expect.poll(() => debug(page, 'scout.mode'), { timeout: 15_000 }).toBe('wait');
  expect(await debug(page, 'scout.found')).toBe(false);
  await expect(page.locator('#ui .ll-scout')).toHaveCount(0);

  await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.teleport(22.5, 5.5));
  await expect.poll(() => debug(page, 'scout.found'), { timeout: 15_000 }).toBe(true);
  const card = page.locator('#ui .ll-scout');
  await expect(card).toContainText('Scout');
  await expect(card).toContainText('Follow');

  // G, then 2: Stay. The quickbar's slot 2 isn't used meanwhile.
  const weapon = await debug(page, 'player.weapon');
  await page.keyboard.press('KeyG');
  await expect(card.getByRole('button', { name: /Guard/ })).toBeVisible();
  await page.keyboard.press('Digit2');
  await expect.poll(() => debug(page, 'scout.command'), { timeout: 15_000 }).toBe('stay');
  expect(await debug(page, 'player.weapon')).toBe(weapon);
  await expect(card.getByRole('button', { name: /Guard/ })).toHaveCount(0); // the menu closed

  // The Scout button, then Follow.
  await page.getByRole('button', { name: 'Scout: commands' }).click();
  await card.getByRole('button', { name: /Follow/ }).click();
  await expect.poll(() => debug(page, 'scout.command'), { timeout: 15_000 }).toBe('follow');
  expect(Number(await debug(page, 'scout.bond'))).toBeGreaterThanOrEqual(2);
  expect(errors).toEqual([]);
});
