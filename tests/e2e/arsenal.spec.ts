import { expect, test, type Page } from '@playwright/test';

type Api = { stats(): { debug: Record<string, number | string | boolean> } };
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
 * The combat toolkit (B50): a pistol raised in Rook's second hand shows its rounds on the HUD; a
 * shot spends one and warns that it carried; the swap key lowers it back to the melee weapon.
 */
test('arsenal: raise a pistol, fire a round, lower it', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&day=3&time=day&flags=-zombies,-audio');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await expect.poll(() => debug(page, 'arsenal'), { timeout: 30_000 }).toMatch(/^lowered/); // the arsenal chunk is in

  await call(page, 'arsenalKit', 'pistol', 12);
  await expect.poll(() => debug(page, 'arsenal'), { timeout: 10_000 }).toMatch(/^pistol 12/);
  const ammo = page.locator('#ui .ll-weapon-ammo');
  await expect(ammo).toHaveText('12 pistol rounds', { timeout: 10_000 });
  await expect(page.locator('#ui .ll-weapon')).toContainText('Pistol');

  await page.keyboard.down('KeyF');
  await page.waitForTimeout(150);
  await page.keyboard.up('KeyF');
  await expect(ammo).toHaveText('11 pistol rounds', { timeout: 10_000 });
  await expect(page.locator('#ui .ll-feed')).toContainText('That shot carried', { timeout: 10_000 });
  await page.screenshot({ path: test.info().outputPath('pistol.png') });

  // Swap lowers it: the melee weapon is back in hand, no ammo line.
  await page.keyboard.press('KeyX');
  await expect.poll(() => debug(page, 'arsenal'), { timeout: 10_000 }).toMatch(/^lowered/);
  await expect(ammo).toHaveCount(0);
  expect(errors).toEqual([]);
});
