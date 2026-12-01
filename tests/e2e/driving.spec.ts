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
const kmh = async (page: Page) => Number(/(\d+) km\/h/.exec(await driving(page))?.[1] ?? 0);

/**
 * Driving (B35): a ready pickup on the Route 9 highway; E gets in, W drives (the HUD shows the speed),
 * Space brakes, E gets out.
 */
test('driving: get in, drive up the highway, brake, get out', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&day=3&time=day&flags=-zombies');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await ll(page).teleport(188, 40);
  await expect.poll(() => driving(page), { timeout: 30_000 }).toBe('none'); // the driving chunk is in
  await ll(page).ready('pickup');
  await expect(page.locator('#ui .ll-prompt')).toContainText('Get in Pickup', { timeout: 20_000 });
  await page.keyboard.press('KeyE');
  await expect.poll(() => driving(page), { timeout: 20_000 }).toContain('Pickup');
  await expect(page.getByRole('status', { name: 'Pickup' })).toContainText('km/h');
  await page.keyboard.down('KeyD'); // the camera's right is along the highway at the default yaw
  await page.keyboard.down('KeyW');
  await expect.poll(() => kmh(page), { timeout: 60_000 }).toBeGreaterThan(15);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('KeyD');
  await page.keyboard.down('Space');
  await expect.poll(() => kmh(page), { timeout: 60_000 }).toBe(0);
  await page.keyboard.up('Space');
  await expect(page.locator('#ui .ll-prompt')).toContainText('Get out', { timeout: 20_000 });
  await page.keyboard.press('KeyE');
  await expect.poll(() => driving(page), { timeout: 20_000 }).toBe('none');
  await expect(page.locator('#ui .ll-prompt')).toContainText('Get in Pickup', { timeout: 20_000 });
  expect(errors).toEqual([]);
});
