import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; debug: Record<string, number | string | boolean> };
const stats = async (page: Page): Promise<Stats> => {
  await page.waitForFunction(() => '__lastLight' in window);
  return page.evaluate(() => (window as unknown as { __lastLight: { stats: () => Stats } }).__lastLight.stats());
};

test('a night at the base: dusk countdown, walls up, then the first wave arrives (B10)', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto('/?debug=1&seed=4&quality=low&night=first-night');
  const s = await stats(page);
  expect(s.debug['night.phase']).toBe('dusk');
  expect(s.debug['base.standing']).toBe(18);
  await expect(page.getByRole('region', { name: 'Night' })).toContainText('Dusk — they come in');
  await expect(page.getByRole('region', { name: 'Night' })).toContainText('Walls 18/18');
  // Nothing to repair yet: holding E leaves Rook as he is.
  await page.keyboard.down('KeyE');
  await page.waitForFunction(
    (n) => (window as unknown as { __lastLight: { stats: () => Stats } }).__lastLight.stats().tick > n,
    s.tick + 10,
  );
  await page.keyboard.up('KeyE');
  expect((await stats(page)).debug['player.state']).not.toBe('repair');
  // Dusk is 15 s of sim time; then wave 1 spawns at the spawn points.
  await page.waitForFunction(
    () => (window as unknown as { __lastLight: { stats: () => Stats } }).__lastLight.stats().debug['night.phase'] === 'wave',
    null,
    { timeout: 100_000 },
  );
  const w = await stats(page);
  expect(w.debug['night.spawned']).toBe(12);
  await expect(page.getByRole('region', { name: 'Night' })).toContainText('Wave 1 of 2');
  expect(errors).toEqual([]);
});
