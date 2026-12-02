import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; debug: Record<string, number | string | boolean> };
type Api = {
  stats(): Stats;
  teleport(x: number, z: number): void;
  place(structure: string, x: number, z: number): void;
  farmKit(): void;
  farmGrow(days: number): void;
};
const debug = async (page: Page, key: string) =>
  (await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats())).debug[key];
/** E held until a debug value changes (a short press can fall between sim ticks on a slow runner). */
const pressUntil = async (page: Page, key: string, not: unknown) => {
  await page.keyboard.down('e');
  await expect.poll(() => debug(page, key), { timeout: 10_000 }).not.toBe(not);
  await page.keyboard.up('e');
};

/**
 * Farming (B28): a garden bed at home; the card's seed picker chooses corn; E plants it; it grows
 * (debug days) to ready; E harvests it, and the bed is empty again.
 */
test('farming: pick seeds, plant, grow, harvest', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&time=day&flags=-zombies');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await page.evaluate(() => {
    const a = (window as unknown as { __lastLight: Api }).__lastLight;
    a.place('garden-bed', 30, 6);
    a.farmKit();
    a.teleport(30, 7.4);
  });
  await expect.poll(() => debug(page, 'farming.beds'), { timeout: 10_000 }).toBe(1);
  const card = page.locator('#ui .ll-garden');
  await expect(card).toBeVisible({ timeout: 10_000 });
  await card.getByRole('radio', { name: /Corn/ }).click();
  await expect(card.getByRole('radio', { name: /Corn/ })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#ui .ll-prompt')).toContainText('Plant corn');

  await pressUntil(page, 'farming.bed', 'empty 0 100');
  expect(String(await debug(page, 'farming.bed'))).toMatch(/^corn 0/);
  await expect(card).toContainText('Growing');

  await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.farmGrow(6));
  await expect.poll(async () => String(await debug(page, 'farming.bed')), { timeout: 10_000 }).toMatch(/^corn 3/);
  await expect(card).toContainText('Ready to harvest');
  await expect(page.locator('#ui .ll-prompt')).toContainText('Harvest corn');
  // Hold E until the bed is empty (waiting for "any change" could stop at the water ticking down).
  await page.keyboard.down('e');
  await expect.poll(async () => String(await debug(page, 'farming.bed')), { timeout: 10_000 }).toMatch(/^empty/);
  await page.keyboard.up('e');
  await expect(page.locator('#ui .ll-feed')).toContainText('Harvest');
  expect(errors).toEqual([]);
});
