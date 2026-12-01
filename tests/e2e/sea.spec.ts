import { expect, test, type Page } from '@playwright/test';

type Api = {
  stats(): { debug: Record<string, number | string | boolean> };
  teleport(x: number, z: number): void;
  vehicleReady(kind: string): void;
};
const ll = (page: Page) => ({
  teleport: (x: number, z: number) =>
    page.evaluate(([x, z]) => (window as unknown as { __lastLight: Api }).__lastLight.teleport(x, z), [x, z] as const),
  ready: (kind: string) => page.evaluate((k) => (window as unknown as { __lastLight: Api }).__lastLight.vehicleReady(k), kind),
});
const driving = async (page: Page) =>
  String((await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats())).debug['vehicle.driving']);

/**
 * The sea (B37): a ready motorboat waits at the Gull Bay jetty; E from the jetty gets in, the boat HUD
 * (mockup 24) shows knots, the engine's noise, fuel with minutes left and the hull; W takes it out.
 */
test('sea: the motorboat at the Gull Bay jetty, the boat HUD, out onto the bay', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&day=3&time=day&flags=-zombies');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await ll(page).teleport(261.5, -84);
  await expect.poll(() => driving(page), { timeout: 30_000 }).toBe('none'); // the driving chunk is in
  await ll(page).ready('motorboat');
  await expect(page.locator('#ui .ll-prompt')).toContainText('Get in Motorboat', { timeout: 20_000 });
  await page.keyboard.press('KeyE');
  await expect.poll(() => driving(page), { timeout: 20_000 }).toContain('Motorboat');
  const hud = page.getByRole('status', { name: 'Motorboat' });
  await expect(hud).toContainText('knots');
  await expect(hud).toContainText('engine noise');
  await expect(hud).toContainText('min');
  await expect(hud).toContainText('Hull');
  await page.keyboard.down('KeyW');
  await expect.poll(async () => Number(/(\d+) km\/h/.exec(await driving(page))?.[1] ?? 0), { timeout: 60_000 }).toBeGreaterThan(5);
  await page.keyboard.up('KeyW');
  await page.screenshot({ path: test.info().outputPath('sea.png') });
  expect(errors).toEqual([]);
});
