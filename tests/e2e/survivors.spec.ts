import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; debug: Record<string, number | string | boolean> };
type Api = {
  stats(): Stats;
  teleport(x: number, z: number): void;
  place(structure: string, x: number, z: number): void;
  survivorJoin(role: string): void;
};
const debug = async (page: Page, key: string) =>
  String((await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats())).debug[key]);

/**
 * Survivors (B40, mockup 18): two bunks at home, a mechanic and a cook join; they show in the world
 * with a label over their heads and on the Survivors tab with their roles and chips.
 */
test('survivors: they join, work at the base with a label, and show on the Survivors tab', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&time=day&flags=-zombies');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await expect.poll(() => debug(page, 'survivors'), { timeout: 30_000 }).toBe('none');
  await page.evaluate(() => {
    const a = (window as unknown as { __lastLight: Api }).__lastLight;
    a.place('bunk', 26, 8);
    a.place('bunk', 30, 8);
    a.survivorJoin('mechanic');
    a.survivorJoin('cook');
  });
  await expect.poll(() => debug(page, 'survivors'), { timeout: 10_000 }).toMatch(/:mechanic:.*:cook:/);
  await expect(page.locator('#survivor-tags .ll-survivor-tag').first()).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#ui .ll-feed')).toContainText('has joined the base');

  await page.keyboard.press('Tab');
  await page.getByRole('tab', { name: 'Survivors', exact: true }).click();
  const tab = page.getByRole('region', { name: 'Survivors' });
  await expect(tab).toContainText('Survivors · 2 / 2 beds', { timeout: 20_000 });
  await expect(tab).toContainText('Mechanic');
  await expect(tab).toContainText('Cook');
  await expect(tab).toContainText('Bed ✓');
  expect(errors).toEqual([]);
});
