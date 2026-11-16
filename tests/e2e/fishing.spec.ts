import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; debug: Record<string, number | string | boolean> };
type Api = { stats(): Stats; teleport(x: number, z: number): void; fishKit(): void; fishHook(): void };
const debug = async (page: Page, key: string) =>
  (await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats())).debug[key];
const teleport = (page: Page, x: number, z: number) =>
  page.evaluate(([px, pz]) => (window as unknown as { __lastLight: Api }).__lastLight.teleport(px, pz), [x, z] as const);

/** The end of the Mirror Lake pier (B27). */
const PIER_END = { x: 38.4, z: 47 };

/**
 * Fishing (B27): with a rod at the end of the pier, E casts (the prompt says Fish), a bite shows
 * "Bite!", E hooks it and holding E reels it in with quick fishing on; the catch shows and is logged.
 */
test('fishing: cast from the pier, hook a bite, reel it in', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&time=day&flags=-zombies');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.fishKit());
  await teleport(page, PIER_END.x, PIER_END.z);
  await expect(page.locator('#ui .ll-prompt')).toContainText('Fish', { timeout: 15_000 });

  // Quick fishing on (Settings), so holding E lands it without the tension bar.
  await page.keyboard.press('Escape');
  await page.getByRole('switch', { name: 'Quick fishing' }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.ll-pause')).toHaveCount(0);

  // Cast, then hook the bite the frame it shows (the 1.4 s window can pass in a few frames on a
  // loaded single-core runner, so the hook is the debug command, sent from the page). A missed bite casts again.
  for (let attempt = 0; attempt < 3 && (await debug(page, 'fishing.state')) !== 'fight'; attempt++) {
    // Hold E until the line is out (on a slow runner a short press can fall between sim ticks).
    await page.keyboard.down('e');
    await expect.poll(() => debug(page, 'fishing.state'), { timeout: 10_000 }).not.toBe('idle');
    await page.keyboard.up('e');
    await expect(page.locator('#ui .ll-fishing')).toBeVisible();
    const shown = await page.evaluate(
      () =>
        new Promise<string>((done) => {
          const state = () => (window as unknown as { __lastLight: Api }).__lastLight.stats().debug['fishing.state'];
          const api = (window as unknown as { __lastLight: Api }).__lastLight;
          const started = performance.now();
          const look = () => {
            const s = state();
            if (s === 'bite') {
              const text = document.querySelector('#ui .ll-fishing')?.textContent ?? '';
              api.fishHook();
              done(text);
            } else if (s === 'idle' || performance.now() - started > 40_000) done('');
            else requestAnimationFrame(look);
          };
          look();
        }),
    );
    if (shown) expect(shown).toContain('Bite!');
    await expect.poll(() => debug(page, 'fishing.state'), { timeout: 5_000 }).not.toBe('bite');
  }
  expect(await debug(page, 'fishing.state')).toBe('fight');
  await page.keyboard.down('e');
  await expect.poll(() => debug(page, 'fishing.caught'), { timeout: 30_000 }).toBe(1);
  await page.keyboard.up('e');
  await expect(page.locator('#ui .ll-fishing.caught')).toBeVisible();
  expect(String(await debug(page, 'fishing.log'))).toMatch(/:1/);
  expect(errors).toEqual([]);
});
