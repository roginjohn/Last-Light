import { expect, test, type Page } from '@playwright/test';

type Api = {
  stats(): { debug: Record<string, number | string | boolean> };
  give(item: string, count?: number, key?: number): void;
};
const debug = async (page: Page, key: string) =>
  String((await page.evaluate((k) => (window as unknown as { __lastLight: Api }).__lastLight.stats().debug[k], key)) ?? '');

/** Milliseconds until Rook's hand shows `id` (−1 if it doesn't within 5 s), timed in the page frame by frame. */
const shownAfter = (page: Page, id: string) =>
  page.evaluate(async (want) => {
    const api = (window as unknown as { __lastLight: Api }).__lastLight;
    const t0 = performance.now();
    while (performance.now() - t0 < 5000) {
      if (api.stats().debug['render.heldItem'] === want) return performance.now() - t0;
      await new Promise((r) => requestAnimationFrame(r));
    }
    return -1;
  }, id);

const ITEMS = [
  'baseball-bat',
  'spiked-bat',
  'machete',
  'fire-axe',
  'crowbar',
  'pickaxe',
  'wrench',
  'watering-can',
  'watering-can-full',
  'improvised-rod',
  'fiberglass-rod',
  'carbon-rod',
  'fish-spear',
  'slingshot',
  'bow',
  'crossbow',
  'pistol',
  'shotgun',
  'rifle',
];

/**
 * Held items (B63): the quickbar and Rook's hands agree. Each weapon and tool, bound to key 1 and
 * picked, shows in his hand (read through the debug API) soon after the key; the crowbar shows only
 * while it's the one picked; the flashlight goes in the other hand when it's on.
 */
test('held items: every weapon and tool picked on the quickbar shows in his hand', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&day=3&time=day&flags=-zombies,-audio');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await expect.poll(() => debug(page, 'render.heldItem'), { timeout: 20_000 }).toBe('crowbar'); // his first weapon

  const times: Record<string, number> = {};
  for (const id of ITEMS) {
    await page.evaluate((item) => (window as unknown as { __lastLight: Api }).__lastLight.give(item, 1, 1), id);
    await page.waitForTimeout(150); // the give and the bind land on the next tick
    await page.keyboard.press('Digit1');
    times[id] = await shownAfter(page, id);
    expect(times[id], `${id} never showed`).toBeGreaterThanOrEqual(0);
    if (id !== 'crowbar') expect(await debug(page, 'render.heldItem')).not.toBe('crowbar');
  }
  await test.info().attach('swap-times.json', { body: JSON.stringify(times, null, 1), contentType: 'application/json' });
  // The swap itself is 0.3 s (unit-tested); this allows for the key's trip through input and the sim on a slow runner.
  for (const [id, ms] of Object.entries(times)) expect(ms, id).toBeLessThan(1500);

  // The flashlight, switched on, is in his other hand; off, the hand is empty.
  if ((await debug(page, 'stealth.light')) !== 'none') {
    await page.keyboard.press('KeyL');
    await expect.poll(() => debug(page, 'render.offHand'), { timeout: 5_000 }).toBe('flashlight');
    await page.keyboard.press('KeyL');
    await expect.poll(() => debug(page, 'render.offHand'), { timeout: 5_000 }).toBe('');
  }
  await page.screenshot({ path: test.info().outputPath('held.png') });
  expect(errors).toEqual([]);
});
