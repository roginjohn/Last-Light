import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; debug: Record<string, number | string | boolean> };
type Api = {
  stats(): Stats;
  teleport(x: number, z: number): void;
  skipTo(phase: 'day' | 'dusk' | 'night' | 'dawn'): void;
  gridFix(id?: string): void;
};
const debug = async (page: Page, key: string) =>
  (await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats())).debug[key];
const teleport = (page: Page, x: number, z: number) =>
  page.evaluate(([px, pz]) => (window as unknown as { __lastLight: Api }).__lastLight.teleport(px, pz), [x, z] as const);

/** Warm, bright pixels on the map canvas: streetlights and lit zones glowing through the night tint. */
const warmPixels = (page: Page) =>
  page.getByTestId('map-canvas').evaluate((c) => {
    const canvas = c as HTMLCanvasElement;
    const d = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data;
    let n = 0;
    if (d) for (let i = 0; i < d.length; i += 4) if ((d[i] ?? 0) > 200 && (d[i + 1] ?? 0) > 150 && (d[i + 2] ?? 0) < 190) n++;
    return n;
  });

/**
 * Rekindle the Grid (B46): the Route 9 pump gives nothing while its zone is dark and fuel once the
 * grid reaches it; at night the lit zones' streetlights glow, and the map lights up with them.
 */
test('grid: pump fuel only when powered, and the night map lights up', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&time=day&flags=-zombies,-audio');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await expect.poll(() => debug(page, 'grid.up'), { timeout: 20_000 }).toBe(0); // the grid loaded, all of it down

  // Dark: the pump says so, and gives nothing.
  await teleport(page, 201, -14.5);
  await expect(page.locator('#ui .ll-prompt')).toContainText('no power in Route 9', { timeout: 15_000 });

  // Repaired: Route 9 is lit and the pump gives fuel for a held E.
  await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.gridFix('all'));
  await expect.poll(async () => String(await debug(page, 'grid.lit')), { timeout: 10_000 }).toContain('route-9');
  await expect(page.locator('#ui .ll-prompt')).toContainText('Pump fuel', { timeout: 10_000 });
  await page.keyboard.down('e');
  await expect(page.locator('#ui .ll-feed')).toContainText('+2 fuel', { timeout: 15_000 });
  await page.keyboard.up('e');

  // Night: the streetlights come on; the map darkens and the lit zones glow.
  await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.skipTo('night'));
  await expect.poll(() => debug(page, 'grid.lamps'), { timeout: 15_000 }).toBeGreaterThan(10);
  await page.keyboard.press('KeyM');
  await expect(page.getByRole('tab', { name: 'Map' })).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => warmPixels(page), { timeout: 10_000 }).toBeGreaterThan(200);
  await page.getByTestId('map-canvas').screenshot({ path: test.info().outputPath('night-map.png') });
  expect(errors).toEqual([]);
});
