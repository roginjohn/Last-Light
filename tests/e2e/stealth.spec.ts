import { expect, test, type Page } from '@playwright/test';
import { stats, ticks } from '../support/mobile';

/** Noise, light and stealth on desktop (B15). */

const debug = async (page: Page, key: string) => (await stats(page)).debug[key];

test('flashlight: L and the HUD button switch it; it drinks the battery', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
  const button = page.getByRole('button', { name: /^Flashlight/ });
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('KeyL');
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => debug(page, 'stealth.light')).toMatch(/^on /);
  await ticks(page, 60);
  expect(Number(String(await debug(page, 'stealth.light')).replace(/\D/g, ''))).toBeLessThan(100);
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  // Walking makes a little noise; standing still none (the noise ring follows it).
  await page.keyboard.down('KeyW');
  await expect.poll(() => debug(page, 'stealth.loudness')).toBe(3);
  await page.keyboard.up('KeyW');
  await expect.poll(() => debug(page, 'stealth.loudness'), { timeout: 5000 }).toBe(0);
});

test('the "?" and "!" markers match what the zombies know', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&time=night'); // the first wave hunts Rook at once
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
  await expect.poll(() => debug(page, 'ai.alerted'), { timeout: 30_000 }).toBeGreaterThan(0);
  for (let i = 0; i < 5; i++) {
    const s = await stats(page);
    expect(s.debug['stealth.markers']).toBe(`${s.debug['ai.suspicious']}?/${s.debug['ai.alerted']}!`);
    await ticks(page, 10);
  }
});
