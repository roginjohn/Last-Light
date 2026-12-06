import { expect, test } from '@playwright/test';
import { stats, ticks } from '../support/mobile';

/**
 * Rapid and repeated presses (audit): every menu and mode key mashed in quick succession, as an
 * impatient player or a sticky key would. Nothing may throw, the world may only stop while a menu is
 * up, and Esc must always find the way back to a running game.
 */
test('mashing the menu and mode keys never breaks the game', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=11&quality=low&time=day&flags=-zombies,-audio');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible({ timeout: 60_000 });
  await ticks(page, 3);

  const keys = ['Escape', 'Tab', 'KeyM', 'KeyB', 'KeyP', 'KeyI', 'Escape', 'KeyB', 'Tab', 'Escape', 'KeyP', 'KeyM'];
  for (let round = 0; round < 4; round++) for (const k of keys) await page.keyboard.press(k, { delay: 0 });

  // Back out of whatever is open: Esc (and P, which also leaves photo mode) until the world runs.
  await expect
    .poll(
      async () => {
        const s = await stats(page);
        if (!s.paused && (await page.locator('.ll-photo-panel, [role="dialog"]').count()) === 0) return true;
        await page.keyboard.press('Escape');
        return false;
      },
      { timeout: 60_000, intervals: [300] },
    )
    .toBe(true);
  await ticks(page, 5); // the clock runs again
  expect((await stats(page)).paused).toBe(false);

  // Holding a key down (auto-repeat) is the same press over and over.
  await page.keyboard.down('Tab');
  await page.waitForTimeout(400);
  await page.keyboard.up('Tab');
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await stats(page)).paused, { timeout: 30_000 }).toBe(false);
  expect(errors).toEqual([]);
});
