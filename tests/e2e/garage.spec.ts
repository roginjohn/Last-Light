import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; debug: Record<string, number | string | boolean> };
type Api = {
  stats(): Stats;
  teleport(x: number, z: number): void;
  place(structure: string, x: number, z: number): void;
  garageKit(): void;
};
const ll = (page: Page) => ({
  place: (s: string, x: number, z: number) =>
    page.evaluate(([s, x, z]) => (window as unknown as { __lastLight: Api }).__lastLight.place(s as string, x as number, z as number), [
      s,
      x,
      z,
    ] as const),
  kit: () => page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.garageKit()),
  teleport: (x: number, z: number) =>
    page.evaluate(([x, z]) => (window as unknown as { __lastLight: Api }).__lastLight.teleport(x, z), [x, z] as const),
});
const debug = async (page: Page, key: string) =>
  (await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats())).debug[key];

/**
 * The Garage (B34): a garage at home, Rusty stripped at Hale Farm and hauled onto the lift, a part
 * fitted from the Garage tab.
 */
test('garage: strip Rusty, fit an engine on the lift', async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&day=3&time=day&flags=-zombies');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await ll(page).place('garage', 30, 9);
  await ll(page).kit();
  await expect.poll(() => debug(page, 'garage.vehicles'), { timeout: 15_000 }).toBe('');

  // Rusty at Hale Farm: hold E beside it.
  await ll(page).teleport(-48, 144.4);
  await expect(page.locator('#ui .ll-prompt')).toContainText('Strip Rusty for its frame', { timeout: 30_000 });
  await page.keyboard.down('KeyE');
  await expect(page.locator('#ui .ll-feed')).toContainText('Rusty is stripped', { timeout: 90_000 });
  await page.keyboard.up('KeyE');
  expect(await debug(page, 'garage.vehicles')).toBe('Rusty:2');

  // Home: the Garage tab, the engine slot, a V6.
  await ll(page).teleport(30, 4);
  await page.waitForTimeout(500);
  await page.keyboard.press('Tab');
  await page.getByRole('tab', { name: 'Garage', exact: true }).click();
  const tab = page.getByRole('region', { name: 'Garage · base station' });
  await expect(tab).toContainText('Pickup "Rusty" · 2 / 9 parts', { timeout: 20_000 });
  await tab.locator('[data-slot="engine"]').click();
  await tab.locator('[data-fit="engine-v6"]').click();
  await expect.poll(() => debug(page, 'garage.job'), { timeout: 10_000 }).toContain('install engine');
  // 20 s of lift work in game time: slower than that on a slow runner.
  await expect.poll(() => debug(page, 'garage.vehicles'), { timeout: 150_000 }).toBe('Rusty:3');
  await expect(tab).toContainText('Pickup "Rusty" · 3 / 9 parts', { timeout: 10_000 });
  expect(errors).toEqual([]);
});
