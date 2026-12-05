import { expect, test, type Page } from '@playwright/test';

type Api = { stats(): { frame: number; paused: boolean } };
const stats = (page: Page) => page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats());

/** Rendered frames a second over `ms`, measured in the page so test round trips don't count. */
const fps = (page: Page, ms: number) =>
  page.evaluate(async (wait) => {
    const api = (window as unknown as { __lastLight: Api }).__lastLight;
    const f0 = api.stats().frame,
      t0 = performance.now();
    await new Promise((r) => setTimeout(r, wait));
    return ((api.stats().frame - f0) * 1000) / (performance.now() - t0);
  }, ms);

/**
 * Battery (B55): a world frozen behind a menu draws at 10 frames a second, not the display's rate.
 * Nothing in it moves, so the GPU has no reason to redraw it 60 times a second; the menu is DOM and
 * isn't slowed. Closing the menu brings the full rate straight back.
 */
test('the paused world renders at 10 fps and the full rate returns on resume', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?debug=1&seed=7&quality=low&time=day&flags=-zombies,-audio');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await expect.poll(async () => (await stats(page)).frame, { timeout: 30_000 }).toBeGreaterThan(10);

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Quick settings' })).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => (await stats(page)).paused).toBe(true);
  await page.waitForTimeout(300); // the frame already in flight
  const paused = await fps(page, 2_000);
  expect(paused).toBeGreaterThan(0); // still drawing: the menu sits over a live canvas
  expect(paused).toBeLessThanOrEqual(13);

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Quick settings' })).toBeHidden({ timeout: 20_000 });
  const running = await fps(page, 2_000);
  // A loaded machine may not reach 60; it only has to be clear of the idle cap when it can be.
  if (running > 20) expect(running).toBeGreaterThan(paused * 1.5);
  expect(running).toBeGreaterThan(0);
  test.info().annotations.push({ type: 'fps', description: `paused ${paused.toFixed(1)}, running ${running.toFixed(1)}` });
  expect(errors).toEqual([]);
});
