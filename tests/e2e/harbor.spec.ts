import { expect, test, type Page } from '@playwright/test';

type Api = {
  stats(): { focus: { x: number; z: number }; debug: Record<string, number | string | boolean> };
  teleport(x: number, z: number): void;
};
const teleport = (page: Page, x: number, z: number) =>
  page.evaluate(([a, b]) => (window as unknown as { __lastLight: Api }).__lastLight.teleport(a, b), [x, z] as const);
const stats = (page: Page) => page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats());
const debug = async (page: Page, key: string) => String((await stats(page)).debug[key] ?? '');

/**
 * Harbor City (B52): the second map. Rook starts on the Ferry Street garage's roof (his base up
 * there, walls and all); the zipline off it drops him to the street; the street fires burn.
 */
test('harbor: the rooftop home, the zipline down to the street, and a street fire', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&time=day&map=harbor&flags=-zombies,-audio');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await page
    .getByRole('button', { name: 'Start' })
    .click({ timeout: 5_000 })
    .catch(() => {});
  await expect.poll(() => debug(page, 'world.tile'), { timeout: 30_000 }).toBe('ferry-street');
  await expect(page.locator('#ui')).toContainText('Walls 6/6', { timeout: 20_000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: test.info().outputPath('rooftop-home.png') });

  // The zipline's top, at the garage roof's edge: hold E and he rides it down to the street.
  await teleport(page, 34.3, 34.3);
  const prompt = page.locator('#ui .ll-prompt');
  await expect(prompt).toContainText('Ride the zipline', { timeout: 20_000 });
  await page.keyboard.down('KeyE');
  await expect.poll(() => debug(page, 'zipline'), { timeout: 10_000 }).toMatch(/^ferry-drop/);
  await page.keyboard.up('KeyE');
  await page.screenshot({ path: test.info().outputPath('zipline.png') });
  await expect.poll(() => debug(page, 'zipline'), { timeout: 20_000 }).toBe('');
  const f = (await stats(page)).focus;
  expect(Math.hypot(f.x - 70, f.z - 82)).toBeLessThan(3);
  await expect(page.locator('#ui .ll-feed')).toContainText('Down the line', { timeout: 10_000 });

  // A street fire that never goes out: standing in it hurts.
  await teleport(page, -24, -64);
  await expect.poll(async () => Number(await debug(page, 'player.health')), { timeout: 15_000 }).toBeLessThan(99);
  await page.screenshot({ path: test.info().outputPath('street-fire.png') });
  expect(errors).toEqual([]);
});
