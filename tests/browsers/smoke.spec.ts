import { expect, test, type Page } from '@playwright/test';

/**
 * The browser matrix's smoke run (B58, BUILD_PLAN §5.13 and §7): the same short game on every desktop
 * engine (Chromium, WebKit, Firefox): boot, move, build, save, reload and carry on, fight. The full
 * suite runs on Chromium (and the phone suite on WebKit); this proves the other engines play.
 */
type Debug = Record<string, number | string | boolean>;
type Api = {
  stats(): { tick: number; focus: { x: number; z: number }; debug: Debug };
  spawnZombie(zombie: string, dx: number, dz: number): void;
  place(structure: string, x: number, z: number, rot?: 0 | 1): void;
  giveXp(amount: number): void;
};
const stats = (page: Page) => page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats());
const call = <K extends 'spawnZombie' | 'place' | 'giveXp'>(page: Page, name: K, ...a: Parameters<Api[K]>) =>
  page.evaluate(
    ([n, a]) => ((window as unknown as { __lastLight: Record<string, (...x: unknown[]) => void> }).__lastLight[n] ?? (() => {}))(...a),
    [name, a] as const,
  );

/** Waits until the game has run `n` more ticks (game time, however slow the engine renders). */
async function ticks(page: Page, n: number): Promise<void> {
  const t0 = (await stats(page)).tick;
  await expect.poll(async () => (await stats(page)).tick, { timeout: 90_000 }).toBeGreaterThan(t0 + n);
}

async function boot(page: Page): Promise<void> {
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 120_000 });
  await page
    .getByRole('button', { name: 'Start' })
    .click({ timeout: 5_000 })
    .catch(() => {});
  await expect(page.locator('#ui .ll-vitals')).toBeVisible({ timeout: 60_000 });
  await page.waitForFunction(() => ((window as unknown as { __lastLight?: Api }).__lastLight?.stats().tick ?? 0) > 3, null, {
    timeout: 90_000,
  });
}

test('boot, move, build, save, reload and carry on, fight', async ({ page, browserName }) => {
  test.setTimeout(420_000);
  // Page errors count while the game runs; a request cut off by the reload itself (WebKit reports
  // the page's own blob URLs as "access control" errors then) doesn't.
  const errors: string[] = [];
  let reloading = false;
  page.on('pageerror', (e) => {
    if (!reloading) errors.push(e.message);
  });
  // An engine without WebGL 2 says why in its console (Firefox: the failed context's reason); the log keeps it.
  page.on('console', (m) => {
    if (/webgl/i.test(m.text())) console.info(`[${browserName}] ${m.text()}`);
  });
  await page.setViewportSize({ width: 960, height: 540 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-audio');
  await boot(page);
  expect(await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')), `${browserName} WebGL 2`).toBe(true);

  // Move: Rook walks.
  const at = (await stats(page)).focus;
  await page.keyboard.down('KeyW');
  await ticks(page, 40);
  await page.keyboard.up('KeyW');
  const moved = (await stats(page)).focus;
  expect(Math.hypot(moved.x - at.x, moved.z - at.z)).toBeGreaterThan(1);

  // Build: a wall goes up at home (the build rules place it).
  const walls = Number((await stats(page)).debug['build.walls'] ?? 0);
  await call(page, 'place', 'wood-wall', 36, 4);
  await expect.poll(async () => Number((await stats(page)).debug['build.walls'] ?? 0), { timeout: 30_000 }).toBeGreaterThan(walls);

  // Save: level 2, saved by hand; the reload continues it, wall and all.
  await call(page, 'giveXp', 150);
  await expect.poll(async () => String((await stats(page)).debug['progress.level']), { timeout: 60_000 }).toBe('2');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Save', exact: true }).click({ timeout: 30_000 });
  const save = page.locator('.ll-save');
  const now = save.getByRole('button', { name: 'Save now' });
  await expect(now).toBeEnabled();
  // Wait for this save, not an autosave that caught the game before the level (a slow machine
  // reaches the two-minute autosave by now): the status dates each save from its capture.
  const clicked = await page.evaluate(() => Date.now());
  await now.click();
  await expect
    .poll(async () => Number(await save.getByRole('status').getAttribute('data-saved-at')), { timeout: 30_000 })
    .toBeGreaterThanOrEqual(clicked);
  await expect(save).toContainText(/Saved on day 1 · just now/);
  const built = Number((await stats(page)).debug['build.walls']);
  reloading = true;
  await page.reload();
  await boot(page);
  reloading = false;
  expect(String((await stats(page)).debug['progress.level'])).toBe('2');
  expect(Number((await stats(page)).debug['build.walls'])).toBe(built);

  // Fight: walkers on every side, then swing until one is hit.
  for (const [dx, dz] of [
    [1.3, 0],
    [-1.3, 0],
    [0, 1.3],
    [0, -1.3],
  ] as const)
    await call(page, 'spawnZombie', 'walker', dx, dz);
  await expect
    .poll(
      async () => {
        await page.keyboard.press('KeyF');
        await ticks(page, 10);
        return Number((await stats(page)).debug['combat.hits']);
      },
      { timeout: 180_000, intervals: [0] },
    )
    .toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
