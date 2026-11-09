import { expect, test, type Page } from '@playwright/test';
import { stats, ticks } from '../support/mobile';

/**
 * Crafting on desktop (B18): the Crafting tab, hold to craft by hand, a station built in build mode,
 * a station recipe that's missing a part and Track for it, and the tech tree.
 */

const debug = async (page: Page, key: string) => String((await stats(page)).debug[key]);
const crafting = async (page: Page) => {
  await page.keyboard.press('Tab');
  await page.getByRole('tab', { name: 'Crafting', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Hold to craft|^Crafting…/ })).toBeVisible({ timeout: 20_000 }); // a lazy chunk on first open
};

/** Moves the mouse over the yard until the ghost fits (Rook is at home, mid-screen). */
async function aimAtYard(page: Page): Promise<void> {
  for (const [x, y] of [
    [520, 420],
    [560, 440],
    [740, 420],
    [700, 300],
    [480, 300],
  ] as const) {
    await page.mouse.move(x, y);
    await expect.poll(() => debug(page, 'build.ghost'), { timeout: 15_000 }).not.toBe('none');
    if ((await debug(page, 'build.ghost')).endsWith(' ok')) return;
  }
  throw new Error(`no spot fits: ${await debug(page, 'build.ghost')}`);
}

test('crafting: hold to craft a bandage; letting go pauses', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
  await ticks(page, 3);
  await crafting(page);
  await page.getByRole('button', { name: /^Bandage/ }).click();
  const hold = page.getByRole('button', { name: /^Hold to craft · 3 s: Bandage/ });
  const box = await hold.boundingBox();
  if (!box) throw new Error('no hold button');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect.poll(() => debug(page, 'craft.hand')).toMatch(/^bandage .* held$/);
  await page.mouse.up();
  await expect.poll(() => debug(page, 'craft.hand')).toMatch(/^bandage [\d.]+$/); // paused, progress kept
  await page.mouse.down();
  await expect.poll(() => debug(page, 'craft.last'), { timeout: 30_000 }).toBe('Crafted Bandage');
  await page.mouse.up();
  await expect.poll(() => debug(page, 'craft.hand')).toBe('none');
});

test('crafting: build a sawhorse; its recipe needs logs, so Track them; Workbench I needs wire', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
  await ticks(page, 3);
  // Build mode → Stations → Sawhorse.
  await page.keyboard.press('KeyB');
  await expect(page.getByText('Build mode')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('tab', { name: 'Stations' }).click();
  await page.getByRole('button', { name: /^Sawhorse/ }).click();
  await aimAtYard(page);
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(() => debug(page, 'build.last')).toBe('Built Sawhorse');
  await page.keyboard.press('Escape');
  await expect.poll(() => debug(page, 'build.open')).toBe('false');
  // Crafting: the Sawhorse chip is ticked; planks need logs.
  await crafting(page);
  await expect(page.getByRole('button', { name: '✓ Sawhorse' })).toBeVisible();
  await page.getByRole('button', { name: /^Planks ×3/ }).click();
  await expect(page.getByRole('button', { name: /^Add to queue · 5 s \(missing parts\)/ })).toBeDisabled();
  await page.getByRole('button', { name: 'Track logs on map' }).click();
  // The tech tree: Workbench I needs wire.
  const bench = page.locator('.ll-craft-tech', { hasText: 'Workbench I' }).first();
  await expect(bench.getByRole('button', { name: 'Learn' })).toBeDisabled();
  await expect(bench).toContainText('0 / 1');
  await page.keyboard.press('Escape');
  const track = page.locator('#ui .ll-track');
  await expect(track).toContainText('Logs');
  await expect(track).toContainText('Found in:');
  await track.getByRole('button', { name: 'Stop tracking' }).click();
  await expect(track).toHaveCount(0);
});
