import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; debug: Record<string, number | string | boolean> };
type Api = {
  stats(): Stats;
  teleport(x: number, z: number): void;
  tidePlace(x: number, z: number, size?: number, goal?: 'home' | 'wander'): void;
  tideKit(): void;
};
const api = (page: Page) => page.evaluate(() => '__lastLight' in window);
const debug = async (page: Page, key: string) =>
  (await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats())).debug[key];

/** Pixels on the map canvas of a colour: the tide's red mass and path, or a steered tide's green dashes. */
const pixels = (page: Page, kind: 'red' | 'green') =>
  page.getByTestId('map-canvas').evaluate((c, k) => {
    const canvas = c as HTMLCanvasElement;
    const d = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data;
    let n = 0;
    if (d)
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i] ?? 0,
          g = d[i + 1] ?? 0,
          b = d[i + 2] ?? 0;
        if (k === 'red' ? r > 140 && g < 80 && b < 70 : g > 110 && r < 90 && b < 100 && g - r > 50) n++;
      }
    return n;
  }, kind);

/**
 * Horde Tides (B47, mockup 29): a tide set walking on home shows on the map with its red dotted
 * path; a firework set within earshot turns it, and its path goes green.
 */
test('tides: a tide on the map walks for home; a firework steers it away', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&time=day&flags=-zombies,-audio');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await expect.poll(() => api(page)).toBe(true);
  await expect.poll(() => debug(page, 'tides.goal'), { timeout: 20_000 }).toBeDefined(); // the tides loaded

  // A tide south of home, walking for it: spotted, on the map with a red path.
  await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.tidePlace(30, 220, 140, 'home'));
  await expect.poll(() => debug(page, 'tides.goal'), { timeout: 10_000 }).toBe('home');
  await expect.poll(() => debug(page, 'tides.spotted')).toBeGreaterThan(0);
  await page.keyboard.press('KeyM');
  await expect(page.getByRole('tab', { name: 'Map' })).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => pixels(page, 'red'), { timeout: 10_000 }).toBeGreaterThan(80);
  await page.getByTestId('map-canvas').screenshot({ path: test.info().outputPath('tide-home.png') });
  const menu = page.getByRole('dialog', { name: 'Last Light' });
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();

  // A firework east of it, from the pack: the tide turns toward it, and its path on the map goes green.
  await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.teleport(180, 140));
  await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.tideKit());
  await page.keyboard.press('Tab');
  await expect(menu).toBeVisible({ timeout: 20_000 });
  await page.getByRole('tab', { name: 'Backpack' }).click();
  await menu.locator('[data-c=backpack][aria-label*="Firework"]').first().dblclick();
  await expect.poll(() => debug(page, 'tides.lures'), { timeout: 10_000 }).toBe(1);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect.poll(() => debug(page, 'tides.goal'), { timeout: 10_000 }).toBe('lure');
  await expect(page.locator('#ui .ll-feed')).toContainText('turns toward the fireworks', { timeout: 10_000 });
  await page.keyboard.press('KeyM');
  await expect(page.getByRole('tab', { name: 'Map' })).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => pixels(page, 'green'), { timeout: 10_000 }).toBeGreaterThan(40);
  await page.getByTestId('map-canvas').screenshot({ path: test.info().outputPath('tide-steered.png') });
  expect(errors).toEqual([]);
});
