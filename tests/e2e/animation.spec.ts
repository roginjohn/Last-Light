import { expect, test } from '@playwright/test';

type AnimState = { step: number; seen: string[]; finite: boolean; total: number };

/** B07 "done when": every clip plays and blends, with no NaN poses, in the real renderer. */
test('animation viewer plays every clip with blends and no NaN poses', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto('/?animdev=1&quality=low');
  await page.waitForFunction(() => '__animdev' in window);
  const state = () => page.evaluate(() => (window as unknown as { __animdev: AnimState }).__animdev);
  const total = (await state()).total;
  // Step through the whole playlist (each step crossfades from the previous one), pausing on each.
  for (let i = 1; i < total; i++) {
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(250);
  }
  const s = await state();
  expect(s.seen).toHaveLength(total);
  expect(s.finite).toBe(true);
  expect(errors).toEqual([]);
});

test('zombies near Rook are hero-posed (look at him, blend clips)', async ({ page }) => {
  await page.goto('/?debug=1&seed=3&spawns=street-demo'); // the sandbox: Rook on the street among its zombies
  await page.waitForFunction(() => '__lastLight' in window);
  const heroes = () =>
    page.evaluate(
      () =>
        (window as unknown as { __lastLight: { stats: () => { debug: Record<string, number> } } }).__lastLight.stats().debug[
          'zombies.heroes'
        ] ?? 0,
    );
  await expect.poll(heroes, { timeout: 20_000 }).toBeGreaterThan(0);
});
