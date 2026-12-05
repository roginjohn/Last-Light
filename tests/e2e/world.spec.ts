import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; frame: number; focus: { x: number; z: number }; debug: Record<string, number | string | boolean> };
const stats = (page: Page): Promise<Stats> =>
  page.evaluate(() => (window as unknown as { __lastLight: { stats: () => Stats } }).__lastLight.stats());

/**
 * Tiles and streaming (B22): Rook walks the street across three tiles. Each tile ahead was built in
 * the tile worker (none on the main thread), tiles behind are disposed, and the walk is seamless:
 * no collider edge stops him at a tile border and no frame stalls while tiles come and go.
 */
test('walk across three tiles: streamed by the worker, seamless, no stalls', async ({ page }) => {
  test.setTimeout(200_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  // Boot waited for the ring around home: the home tile and its eight neighbours (B31: home is inside the map).
  let s = await stats(page);
  expect(s.debug['world.tile']).toBe('street-east');
  expect(s.debug['world.loaded']).toBe(9);
  expect(s.debug['world.pending']).toBe(0);

  // Start in the west tile, on the road's free lane north of the parked cars.
  await page.evaluate(() =>
    (window as unknown as { __lastLight: { teleport: (x: number, z: number) => void } }).__lastLight.teleport(-27, -3.2),
  );
  await expect.poll(async () => (await stats(page)).debug['world.pending'], { timeout: 20_000 }).toBe(0);
  s = await stats(page);
  expect(s.debug['world.tile']).toBe('street-west');
  const unloadsBefore = Number(s.debug['world.unloads']);

  // Watch frame gaps while walking.
  await page.evaluate(() => {
    const w = window as unknown as { __gaps: number[] };
    w.__gaps = [];
    let last = performance.now();
    const tick = (t: number) => {
      w.__gaps.push(t - last);
      last = t;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  // D + S walks along +x at the default 45° camera.
  await page.keyboard.down('KeyD');
  await page.keyboard.down('KeyS');
  const seen = new Set<string>();
  await expect
    .poll(
      async () => {
        const now = await stats(page);
        seen.add(String(now.debug['world.tile']));
        return now.focus.x;
      },
      { timeout: 120_000, intervals: [250] }, // game time: a slow runner draws few frames, so Rook walks slower
    )
    .toBeGreaterThan(24.3);
  await page.keyboard.up('KeyD');
  await page.keyboard.up('KeyS');

  s = await stats(page);
  expect([...seen]).toEqual(['street-west', 'street', 'street-east']);
  expect(Math.abs(s.focus.z + 3.2)).toBeLessThan(1); // straight along the road: nothing at the borders pushed him aside
  await expect.poll(async () => (await stats(page)).debug['world.pending'], { timeout: 20_000 }).toBe(0);
  s = await stats(page);
  expect(s.debug['world.inline']).toBe(0); // every tile came from the worker
  expect(Number(s.debug['world.unloads'])).toBeGreaterThan(unloadsBefore); // the west column went
  expect(s.debug['world.loaded']).toBe(9);

  // No stall: the worst frame gap stays far from a main-thread tile build (CI renders on a software GPU).
  const gaps = await page.evaluate(() => (window as unknown as { __gaps: number[] }).__gaps);
  const sorted = [...gaps].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const worst = sorted[sorted.length - 1] ?? 0;
  console.info(`frames ${gaps.length}, median ${median.toFixed(1)} ms, worst ${worst.toFixed(1)} ms`);
  expect(worst).toBeLessThan(Math.max(500, median * 8));
  expect(errors).toEqual([]);
});
