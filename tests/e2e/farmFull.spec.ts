import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; debug: Record<string, number | string | boolean> };
type Api = { stats(): Stats; teleport(x: number, z: number): void; place(structure: string, x: number, z: number): void; farmKit(): void };
const debug = async (page: Page, key: string) =>
  String((await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats())).debug[key]);

/** Full farming (B42, mockup 27): a field plot holds eighteen; its card names it, shows the soil and the outdoor risks; compost raises the soil. */
test('full farming: a field plot, eighteen plants, its card with soil and risks; compost raises the soil', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&time=day&flags=-zombies');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await page.evaluate(() => {
    const a = (window as unknown as { __lastLight: Api }).__lastLight;
    a.place('field', 30, 6);
    a.farmKit();
    a.teleport(30, 7.8);
  });
  await expect.poll(() => debug(page, 'farming.beds'), { timeout: 10_000 }).toBe('1');
  const card = page.locator('#ui .ll-garden');
  await expect(card).toContainText('Field', { timeout: 10_000 });
  await expect(card).toContainText('Soil ★☆☆');
  await expect(card).toContainText('crows by day');
  await page.keyboard.down('e');
  await expect.poll(() => debug(page, 'farming.bed'), { timeout: 10_000 }).not.toMatch(/^empty/);
  await page.keyboard.up('e');
  await expect(card).toContainText('· 18');
  // Planted: E now works the compost in.
  await expect(page.locator('#ui .ll-prompt')).toContainText('Fertilize', { timeout: 10_000 });
  await page.waitForTimeout(500); // past the input's tap latch, so this is a fresh press
  await page.keyboard.down('e');
  await expect(card).toContainText('Soil ★★☆', { timeout: 10_000 });
  await page.keyboard.up('e');
  expect(errors).toEqual([]);
});
