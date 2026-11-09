import { expect, test, type Page } from '@playwright/test';
import { stats, ticks } from '../support/mobile';

/** Build mode on desktop (B17): B opens it; a ghost follows the mouse; click places, R rotates, U upgrades, X demolishes. */

const debug = async (page: Page, key: string) => String((await stats(page)).debug[key]);

/** Moves the mouse over the yard until the ghost fits (Rook is at home, mid-screen). */
async function aimAtYard(page: Page): Promise<void> {
  for (const [x, y] of [
    [520, 420],
    [560, 440],
    [740, 420],
    [700, 300],
  ] as const) {
    await page.mouse.move(x, y);
    await expect.poll(() => debug(page, 'build.ghost'), { timeout: 15_000 }).not.toBe('none'); // frames can be slow on one core
    if ((await debug(page, 'build.ghost')).endsWith(' ok')) return;
  }
  throw new Error(`no spot fits: ${await debug(page, 'build.ghost')}`);
}

test('build mode: place a plank wall, upgrade it to scrap, demolish it for a refund; Esc and B leave', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
  await ticks(page, 3);
  const walls = Number(await debug(page, 'build.walls'));
  await page.keyboard.press('KeyB');
  await expect.poll(() => debug(page, 'build.open')).toBe('true');
  await expect(page.getByText('Build mode')).toBeVisible({ timeout: 20_000 }); // a lazy chunk on first open
  await expect(page.locator('#ui .ll-vitals')).toHaveCount(0); // the build panels replace the HUD
  await expect(page.getByRole('button', { name: /^Plank wall/ })).toHaveAttribute('aria-pressed', 'true');
  await aimAtYard(page);
  const before = await debug(page, 'build.ghost');
  await page.keyboard.press('KeyR');
  await expect.poll(() => debug(page, 'build.ghost')).not.toBe(before); // rotated
  await page.keyboard.press('KeyR');
  await aimAtYard(page);
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(async () => Number(await debug(page, 'build.walls'))).toBe(walls + 1);
  await expect.poll(() => debug(page, 'build.last')).toBe('Built Plank wall');
  // The new wall is under the cursor now: upgrade it, then take it down.
  await expect.poll(() => debug(page, 'build.target')).toBe('wood-wall');
  await page.keyboard.press('KeyU');
  await expect.poll(() => debug(page, 'build.target')).toBe('scrap-wall');
  await expect.poll(() => debug(page, 'build.last')).toBe('Upgraded to Scrap wall');
  await page.keyboard.press('KeyX');
  await expect.poll(() => debug(page, 'build.last')).toBe('Demolished · got back 4 scrap metal, 4 nails');
  await expect.poll(() => debug(page, 'build.walls')).toBe(String(walls)); // the count of standing segments is back
  await page.keyboard.press('Escape');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
  await expect.poll(() => debug(page, 'build.open')).toBe('false');
  await page.keyboard.press('KeyB');
  await expect.poll(() => debug(page, 'build.open')).toBe('true');
  await page.keyboard.press('KeyB');
  await expect.poll(() => debug(page, 'build.open')).toBe('false');
});
