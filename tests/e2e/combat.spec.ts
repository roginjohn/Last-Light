import { expect, test, type Page } from '@playwright/test';

type Debug = Record<string, number | string | boolean>;
const debug = async (page: Page): Promise<Debug> => {
  await page.waitForFunction(() => '__lastLight' in window);
  return page.evaluate(() => (window as unknown as { __lastLight: { stats: () => { debug: Debug } } }).__lastLight.stats().debug);
};
const tick = (page: Page) =>
  page.evaluate(() => (window as unknown as { __lastLight: { stats: () => { tick: number } } }).__lastLight.stats().tick);

/**
 * Steps toward screen-right (where the arena walker stands) and swings, until `done` or out of tries.
 * If none of Rook's swings land for a few tries he has walked past it (or it past him): he turns back.
 * A slow single-core runner can overshoot, and a swing goes the way he faces.
 *
 * "Landed" is the weapon wearing down, not `combat.hits`: that counts the zombies' claws on Rook too,
 * so a walker clawing him from behind kept resetting the count and he never turned round (B59).
 */
async function fight(page: Page, done: (d: Debug) => boolean): Promise<Debug> {
  let key = 'KeyD',
    wear = Infinity,
    dry = 0;
  for (let i = 0; i < 80; i++) {
    const d = await debug(page);
    if (done(d)) return d;
    const w = Number(d['player.durability']);
    [dry, wear] = w < wear ? [0, w] : [dry + 1, wear];
    if (dry >= 6) [key, dry] = [key === 'KeyD' ? 'KeyA' : 'KeyD', 0];
    await page.keyboard.down(key);
    const t0 = await tick(page);
    await page.waitForFunction(
      (n) => (window as unknown as { __lastLight: { stats: () => { tick: number } } }).__lastLight.stats().tick > n,
      t0 + 2,
    );
    await page.keyboard.up(key);
    await page.keyboard.press('KeyF');
    const t1 = await tick(page);
    await page.waitForFunction(
      (n) => (window as unknown as { __lastLight: { stats: () => { tick: number } } }).__lastLight.stats().tick > n,
      t1 + 12,
    );
  }
  return debug(page);
}

test('fighting a test zombie: hits, a kill, blood decals and damage numbers', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto('/?debug=1&seed=4&quality=low&spawns=arena');
  const d = await fight(page, (x) => Number(x['combat.kills']) > 0);
  expect(Number(d['combat.hits'])).toBeGreaterThan(0);
  expect(Number(d['combat.kills']), `hits ${String(d['combat.hits'])}`).toBeGreaterThan(0);
  expect(Number(d['fx.decals'])).toBeGreaterThan(0);
  expect(Number(d['player.durability'])).toBeLessThan(120);
  expect(await page.locator('#fx-overlay .damage-number').count()).toBe(24); // the fixed pool
  expect(errors).toEqual([]);
});

test('gore Off: hits land but leave no blood decals', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto('/?debug=1&seed=4&quality=low&spawns=arena&gore=off');
  const d = await fight(page, (x) => Number(x['combat.hits']) >= 2);
  expect(Number(d['combat.hits'])).toBeGreaterThanOrEqual(2);
  expect(Number(d['fx.decals'])).toBe(0);
});

test('zombies hunt: they notice Rook, chase, surround and claw him (B09)', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto('/?debug=1&seed=7&quality=low&spawns=arena');
  await expect.poll(async () => Number((await debug(page))['zombies.chasing']), { timeout: 60_000 }).toBeGreaterThan(0);
  await expect.poll(async () => Number((await debug(page))['player.health']), { timeout: 60_000 }).toBeLessThan(100);
  expect(errors).toEqual([]);
});
