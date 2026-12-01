import { expect, test, type Page } from '@playwright/test';
import { auditTargets, stats, ticks, viewport } from '../support/mobile';

/** Phone layout (M1, MOBILE_PLAN §5, §7.1): hit targets on the smallest to largest iPhone, and the rotate card. */

async function open(page: Page): Promise<void> {
  await page.goto('/?debug=1&seed=4&quality=low');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
  await expect(page.locator('#ui .ll-touch')).toBeVisible();
  await ticks(page, 3);
}

// iPhone 13 mini, 13, 17 Pro Max: the range of landscape Safari viewports. Then Android Chrome in
// landscape with its toolbar showing: a small 360-wide phone, a Galaxy S (360×800) and a Pixel (412×915).
for (const [w, h] of [
  [712, 327],
  [750, 342],
  [838, 390],
  [640, 300],
  [800, 304],
  [915, 356],
] as const) {
  test(`HUD hit targets at ${w}×${h}: at least 44 pt, on screen, uncovered, not overlapping`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page);
    expect(await auditTargets(page)).toEqual([]);
    // Next to a lootable the context button joins the arc (B14): still no overlaps.
    await page.evaluate(() =>
      (window as unknown as { __lastLight: { teleport(x: number, z: number): void } }).__lastLight.teleport(9, -4.6),
    );
    await expect(page.locator('.ll-touch [data-touch-action=interact]')).toBeVisible();
    expect(await auditTargets(page)).toEqual([]);
    // With Scout along, his button joins the top bar (B24): it still fits.
    await page.evaluate(() => (window as unknown as { __lastLight: { scoutJoin(): void } }).__lastLight.scoutJoin());
    await expect(page.getByRole('button', { name: 'Scout: commands' })).toBeVisible();
    expect(await auditTargets(page)).toEqual([]);
  });
}

test('driving (B35): the arc becomes Horn, Brake and Lights, the context button gets in and out; targets still pass', async ({ page }) => {
  await page.setViewportSize({ width: 712, height: 327 });
  await open(page);
  type Api = { teleport(x: number, z: number): void; vehicleReady(k: string): void };
  await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.teleport(188, 40));
  await expect.poll(async () => String((await stats(page)).debug['vehicle.driving']), { timeout: 30_000 }).toBe('none');
  await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.vehicleReady('pickup'));
  const context = page.locator('.ll-touch [data-touch-action=interact]');
  await expect(context).toBeVisible({ timeout: 20_000 });
  await context.tap();
  await expect(page.locator('.ll-touch [data-touch-action=attack]')).toHaveAttribute('aria-label', 'Horn', { timeout: 20_000 });
  await expect(page.locator('.ll-touch [data-touch-action=dodge]')).toHaveAttribute('aria-label', 'Brake');
  await expect(page.locator('.ll-touch [data-touch-action=flashlight]')).toHaveAttribute('aria-label', 'Lights');
  await expect(page.locator('.ll-touch [data-touch-action=swapWeapon]')).toHaveCount(0);
  expect(await auditTargets(page)).toEqual([]);
});

test('portrait shows the rotate card and pauses (menus still open); landscape resumes', async ({ page }) => {
  await open(page);
  const vw = viewport(page);
  await page.setViewportSize({ width: vw.height, height: vw.width });
  await expect(page.locator('#ui')).toHaveAttribute('data-size', 'phone-portrait');
  await expect(page.locator('.ll-rotate')).toBeVisible();
  await expect(page.locator('#ui .ll-touch')).toHaveCount(0);
  await expect.poll(async () => (await stats(page)).paused).toBe(true);
  // Menus work upright: Pause and Inventory stay reachable above the card (M2).
  expect(await auditTargets(page)).toEqual([]);
  await page.getByRole('button', { name: 'Pause menu' }).tap();
  await expect(page.getByRole('dialog', { name: 'Quick settings' })).toBeVisible();
  await page.getByRole('button', { name: 'Resume' }).tap();
  await expect(page.locator('.ll-rotate')).toBeVisible();
  await page.setViewportSize(vw);
  await expect(page.locator('.ll-rotate')).toHaveCount(0);
  await expect.poll(async () => (await stats(page)).paused).toBe(false);
  await expect(page.locator('#ui .ll-touch')).toBeVisible();
});

test('a key press switches to keyboard mode (touch arc hidden); a touch brings it back', async ({ page }) => {
  await open(page);
  await page.keyboard.press('KeyW');
  await expect(page.locator('#ui')).toHaveAttribute('data-input', 'keyboard');
  await expect(page.locator('#ui .ll-touch')).toHaveCount(0);
  await page.touchscreen.tap(400, 150);
  await expect(page.locator('#ui')).toHaveAttribute('data-input', 'touch');
});
