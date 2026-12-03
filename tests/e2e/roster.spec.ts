import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; debug: Record<string, number | string | boolean> };
type Api = {
  stats(): Stats;
  teleport(x: number, z: number): void;
  spawnZombie(zombie: string, dx: number, dz: number): void;
};
const api = (page: Page) => page.evaluate(() => Object.keys((window as unknown as { __lastLight: Api }).__lastLight));
const debug = async (page: Page, key: string) =>
  (await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats())).debug[key];
const spawn = (page: Page, zombie: string, dx: number, dz: number) =>
  page.evaluate(([z, x, y]) => (window as unknown as { __lastLight: Api }).__lastLight.spawnZombie(z as string, x as number, y as number), [
    zombie,
    dx,
    dz,
  ] as const);

/**
 * The full roster (B45): a Screamer in sight draws breath and shrieks; a Crawler under Rook's feet
 * grabs his legs; the field guide on the Character page lists the types he has met; walking up to a
 * roaming horde puts it on the map.
 */
test('roster: screamer, crawler, field guide, horde', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&time=day');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  expect(await api(page)).toContain('spawnZombie');
  await expect.poll(() => debug(page, 'roster.met'), { timeout: 20_000 }).toBeDefined(); // roster loaded

  await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.teleport(188, 40)); // open road
  await page.waitForTimeout(1500);
  await spawn(page, 'screamer', 0, 6);
  await expect(page.locator('#ui .ll-feed')).toContainText('drawing breath', { timeout: 15_000 });
  await expect(page.locator('#ui .ll-feed')).toContainText('shrieked', { timeout: 15_000 });
  await expect.poll(() => debug(page, 'roster.shrieks'), { timeout: 10_000 }).toBeGreaterThan(0);

  await spawn(page, 'crawler', 0, 1.2);
  await expect(page.locator('#ui .ll-feed')).toContainText('grabbed your legs', { timeout: 15_000 });

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Character', exact: true }).click({ timeout: 20_000 });
  const guide = page.getByRole('region', { name: 'Field guide' });
  await expect(guide).toContainText('met', { timeout: 10_000 });
  await expect(guide.locator('li[data-zombie="screamer"]')).toContainText('Kill it quietly');
  await expect(guide.locator('li[data-zombie="bloater"]')).toContainText('Not met yet');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  const [hx = 0, hz = 0] =
    String(await debug(page, 'roster.hordes'))
      .split(' ')[0]
      ?.split(':')
      .map(Number) ?? [];
  await page.evaluate(([x, z]) => (window as unknown as { __lastLight: Api }).__lastLight.teleport(x + 40, z), [hx, hz] as const);
  await expect(page.locator('#ui .ll-feed')).toContainText('roaming horde', { timeout: 20_000 });
  expect(errors).toEqual([]);
});
