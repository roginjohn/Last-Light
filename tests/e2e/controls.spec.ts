import { expect, test } from '@playwright/test';
import { stats, ticks } from '../support/mobile';

/** Desktop controls added with M1: Q/R turn the camera in 45° steps; a mouse never brings up the touch arc. */

test('Q and R turn the camera 45° at a time; the mouse keeps the desktop HUD', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
  await expect(page.locator('#ui')).toHaveAttribute('data-size', 'desktop');
  await ticks(page, 3);
  // The keys set the camera's goal in 45° steps; the camera then eases there (slowly on a starved CPU).
  const goal = async () => ((await stats(page)).camera.yawGoal + 360) % 360;
  const yaw0 = await goal();
  await page.keyboard.press('KeyR');
  await expect.poll(goal).toBe((yaw0 + 45) % 360);
  await page.keyboard.press('KeyQ');
  await expect.poll(goal).toBe(yaw0 % 360);
  await page.keyboard.press('KeyQ');
  await expect.poll(goal).toBe((yaw0 + 315) % 360);
  await expect // and the camera follows
    .poll(async () => Math.abs((((((await stats(page)).camera.yaw - (await goal())) % 360) + 540) % 360) - 180), { timeout: 30_000 })
    .toBeLessThanOrEqual(1);
  await page.mouse.click(640, 360);
  await expect(page.locator('#ui')).toHaveAttribute('data-input', 'keyboard');
  await expect(page.locator('#ui .ll-touch')).toHaveCount(0);
  await expect(page.locator('#ui .ll-actions')).toBeVisible();
});
