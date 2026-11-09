import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; debug: Record<string, number | string | boolean> };
const stats = async (page: Page): Promise<Stats> => {
  await page.waitForFunction(() => '__lastLight' in window);
  return page.evaluate(() => (window as unknown as { __lastLight: { stats: () => Stats } }).__lastLight.stats());
};

test('a night at the base: 15 s before nightfall, walls up, then the first wave arrives at nightfall (B10, B12)', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto('/?debug=1&seed=4&quality=low&night=first-night');
  const s = await stats(page);
  expect(s.debug['night.phase']).toBe('waiting');
  expect(s.debug['time.phase']).toBe('dusk');
  expect(s.debug['base.standing']).toBe(18);
  await expect(page.getByRole('region', { name: 'Clock' })).toContainText('Night falls in 0:1');
  await expect(page.getByRole('region', { name: 'Clock' })).toContainText('Walls 18/18');
  // Nothing to repair yet: holding E leaves Rook as he is.
  await page.keyboard.down('KeyE');
  await page.waitForFunction(
    (n) => (window as unknown as { __lastLight: { stats: () => Stats } }).__lastLight.stats().tick > n,
    s.tick + 10,
  );
  await page.keyboard.up('KeyE');
  expect((await stats(page)).debug['player.state']).not.toBe('repair');
  // 15 s of dusk left; at nightfall wave 1 spawns at the spawn points.
  await page.waitForFunction(
    () => (window as unknown as { __lastLight: { stats: () => Stats } }).__lastLight.stats().debug['night.phase'] === 'wave',
    null,
    { timeout: 100_000 },
  );
  const w = await stats(page);
  expect(w.debug['night.spawned']).toBe(12);
  await expect(page.getByRole('region', { name: 'Clock' })).toContainText('Wave 1 of 2');
  expect(errors).toEqual([]);
});

test('the default page is the day/night loop: morning at home; ?time=night starts the waves straight away (B12)', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto('/?debug=1&seed=4&quality=low');
  const s = await stats(page);
  expect(s.debug['time.phase']).toBe('day');
  expect(s.debug['time.day']).toBe(1);
  expect(s.debug['base.standing']).toBe(18);
  await expect(page.getByRole('region', { name: 'Clock' })).toContainText(/Day 1 · 06:\d\d/);
  await expect(page.getByRole('region', { name: 'Clock' })).toContainText('Dusk in');
  await page.goto('/?debug=1&seed=4&quality=low&time=night');
  await expect.poll(async () => (await stats(page)).debug['night.phase']).toBe('wave');
  expect((await stats(page)).debug['night.spawned']).toBe(12);
  expect(errors).toEqual([]);
});

test('the night director (B19): night 7 is a Big Night; the dusk forecast is what comes; between waves H rings the bell', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&night=first-night&day=7');
  const s = await stats(page);
  expect(s.debug['night.number']).toBe(7);
  expect(s.debug['night.big']).toBe(true);
  const card = page.getByRole('region', { name: /^Tonight/ });
  await expect(card).toContainText('Big Night');
  await expect(card).toContainText('Horde boss');
  // Build mode shows tonight too (it hides the HUD).
  await page.keyboard.press('KeyB');
  await expect(page.getByText(/Night 7 · Big Night · \d+ zombies · 3 waves/)).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press('Escape');
  // Nightfall: wave 1 spawns exactly what the forecast's first wave said.
  const forecast = String(s.debug['night.forecast']).split(' | ');
  const first = (forecast[0] ?? '').split(', ').reduce((n, part) => n + Number(part.split(' ')[0]), 0);
  await expect.poll(async () => (await stats(page)).debug['night.phase'], { timeout: 100_000 }).toBe('wave');
  expect((await stats(page)).debug['night.spawned']).toBe(first);
  await expect(page.getByRole('region', { name: 'Clock' })).toContainText('Night 7');
  // Clear the wave (debug): the gap shows the next wave and the bell; H calls it now.
  await page.evaluate(() => (window as unknown as { __lastLight: { clearWave(): void } }).__lastLight.clearWave());
  await expect.poll(async () => (await stats(page)).debug['night.phase']).toBe('gap');
  await expect(page.getByRole('region', { name: /^Next wave/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Ring the bell/ })).toBeVisible();
  await page.keyboard.press('KeyH');
  await expect.poll(async () => (await stats(page)).debug['night.bells']).toBe(1);
  expect((await stats(page)).debug['night.phase']).toBe('wave');
  expect((await stats(page)).debug['night.wave']).toBe(1);
  expect(errors).toEqual([]);
});
