import { expect, test, type Page } from '@playwright/test';

type Api = {
  stats(): { debug: Record<string, number | string | boolean> };
  teleport(x: number, z: number): void;
  claimOutpost(id: string): void;
  shipyardStage(): void;
  travel(to: string): void;
};
const call = (page: Page, fn: string, ...args: (string | number)[]) =>
  page.evaluate(
    ([f, a]) => {
      const api = (window as unknown as { __lastLight: Record<string, ((...x: unknown[]) => void) | undefined> }).__lastLight;
      api[f]?.(...a);
    },
    [fn, args] as const,
  );
const debug = async (page: Page, key: string) =>
  String((await page.evaluate((k) => (window as unknown as { __lastLight: Api }).__lastLight.stats().debug[k], key)) ?? '');

/**
 * The shipyard (B49): the hulk on Gull Bay's slipway asks for the yard and Metalworking; three
 * stages later the trawler is in the water, a mobile outpost. Fast travel puts Rook at its wheel
 * (the boat HUD), and travelling home leaves it at anchor.
 */
test('shipyard: the hulk, the launch, and fast travel to the trawler and back', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&day=3&time=day&flags=-zombies,-audio');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await expect.poll(() => debug(page, 'shipyard'), { timeout: 30_000 }).toBe('0/3'); // the shipyard chunk is in
  await expect.poll(() => debug(page, 'outposts.claimed'), { timeout: 30_000 }).toBe('none');
  const prompt = page.locator('#ui .ll-prompt');
  const feed = page.locator('#ui .ll-feed');

  // The hulk: the yard isn't Rook's yet; claimed, it still needs Metalworking.
  await call(page, 'teleport', 222, 42);
  await expect(prompt).toContainText('claim the shipyard first', { timeout: 20_000 });
  await call(page, 'claimOutpost', 'shipyard');
  await expect(prompt).toContainText('it needs Metalworking', { timeout: 10_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: test.info().outputPath('hulk.png') });

  // Three stages (debug: free and done now): she slides down the slipway, a mobile outpost.
  for (let i = 0; i < 3; i++) await call(page, 'shipyardStage');
  await expect.poll(() => debug(page, 'shipyard'), { timeout: 10_000 }).toBe('3/3 launched');
  await expect(feed).toContainText('slides down the slipway', { timeout: 10_000 });
  await expect.poll(() => debug(page, 'outposts.mobiles'), { timeout: 10_000 }).toMatch(/^vehicle-\d+$/);
  const id = await debug(page, 'outposts.mobiles');

  // From the yard's camp, home; then fast travel to her: Rook is at the wheel, the boat HUD up.
  await call(page, 'teleport', 220, 62);
  await page.waitForTimeout(500);
  await call(page, 'travel', 'home');
  await expect(feed).toContainText('You travelled to home', { timeout: 10_000 });
  await call(page, 'travel', id);
  await expect.poll(() => debug(page, 'vehicle.driving'), { timeout: 20_000 }).toMatch(/^Trawler/i);
  await expect(page.locator('#ui .ll-boat')).toBeVisible({ timeout: 10_000 });
  await expect(feed).not.toContainText('Swimming'); // straight to the wheel, never in the water
  await page.waitForTimeout(800);
  await page.screenshot({ path: test.info().outputPath('trawler.png') });

  // Home again: he's off the boat; she stays, still an outpost.
  await call(page, 'travel', 'home');
  await expect.poll(() => debug(page, 'vehicle.driving'), { timeout: 20_000 }).toBe('none');
  expect(await debug(page, 'outposts.mobiles')).toBe(id);
  expect(errors).toEqual([]);
});
