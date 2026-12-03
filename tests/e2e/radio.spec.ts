import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; debug: Record<string, number | string | boolean> };
type Api = {
  stats(): Stats;
  teleport(x: number, z: number): void;
  place(structure: string, x: number, z: number): void;
  radioDrop(x: number, z: number): void;
};
const debug = async (page: Page, key: string) =>
  (await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats())).debug[key];

/**
 * Radio events (B25): a radio bench hears the morning's messages; the Radio tab shows them; a
 * supply crate comes down and Rook holds E beside it to open it.
 */
test('radio: build a bench, read the messages, open a supply crate', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&day=5&time=day&flags=-zombies');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await expect.poll(() => debug(page, 'radio.weather'), { timeout: 15_000 }).toBe('clear');
  expect(await debug(page, 'radio.events')).toBe(''); // no bench, no radio

  // A bench: this morning's messages come in, and the feed says so.
  await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.place('radio-bench', 30, 9));
  await expect.poll(() => debug(page, 'radio.events'), { timeout: 15_000 }).toContain('weather');
  await expect(page.locator('#ui .ll-feed')).toContainText('The radio:', { timeout: 15_000 });

  // The Radio tab: the weather report with its forecast, and the rest.
  await page.keyboard.press('Tab');
  await page.getByRole('tab', { name: 'Radio', exact: true }).click();
  const tab = page.getByRole('region', { name: /Radio bench · Day 5/ });
  await expect(tab.getByRole('heading', { name: 'Weather report' })).toBeVisible({ timeout: 20_000 });
  await expect(tab.getByRole('list', { name: 'Forecast' }).getByRole('listitem')).toHaveCount(5);
  await page.keyboard.press('Escape');

  // A crate beside Rook: down, then held open.
  await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.teleport(28, 4));
  await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.radioDrop(26.5, 4));
  await expect.poll(() => debug(page, 'radio.drop'), { timeout: 15_000 }).toBe('here down');
  await expect(page.locator('#ui .ll-prompt')).toContainText('Open supply crate', { timeout: 15_000 });
  await page.keyboard.down('KeyE');
  await expect(page.locator('#ui .ll-feed')).toContainText('Supply crate:', { timeout: 20_000 });
  await page.keyboard.up('KeyE');
  expect(errors).toEqual([]);
});
