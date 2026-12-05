import { expect, test, type Page } from '@playwright/test';
import { ticks } from '../support/mobile';

/**
 * The Accessibility page (B56, ADR 0061, GAME_PLAN §18) in the running game: text size scales the
 * UI, reduced motion and colour-blind cues mark the UI layer, subtitles caption a real sound (a
 * supply crate landing) with its side, and it all survives a reload.
 */
type Api = { teleport(x: number, z: number): void; radioDrop(x: number, z: number): void };
const api = (page: Page, f: (a: Api) => void) => page.evaluate(`(${f.toString()})(window.__lastLight)`);

test('accessibility: text size, reduced motion, colour-blind cues and subtitles apply at once and persist', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible({ timeout: 60_000 });
  await ticks(page, 3);
  const ui = page.locator('#ui');
  const hpWidth = async () => (await page.locator('#ui .ll-vitals').boundingBox())?.width ?? 0;
  const before = await hpWidth();

  await page.keyboard.press('Escape');
  await page.locator('#ui [data-page-tab]', { hasText: 'Accessibility' }).click({ timeout: 30_000 });
  await expect(page.locator('#ll-pm-title')).toHaveText('Accessibility');
  await page.getByRole('radiogroup', { name: 'Text size' }).getByRole('radio', { name: '150%' }).click();
  await page.getByRole('radiogroup', { name: 'Reduce motion' }).getByRole('radio', { name: 'On' }).click();
  await page.getByRole('radiogroup', { name: 'Colour-blind cues' }).getByRole('radio', { name: 'Red-green' }).click();
  await page.getByRole('switch', { name: 'Subtitles for sounds' }).click();
  await expect(ui).toHaveAttribute('data-motion', 'reduced');
  await expect(ui).toHaveAttribute('data-vision', 'redgreen');
  await page.keyboard.press('Escape');
  await expect(ui).toHaveAttribute('data-menu', 'none', { timeout: 30_000 });
  await expect.poll(hpWidth).toBeGreaterThan(before * 1.4); // the HUD is half as big again

  // A crate lands beside Rook: the caption says so, with an arrow when it's to one side.
  await api(page, (a) => a.teleport(28, 4));
  await ticks(page, 3);
  await api(page, (a) => a.radioDrop(40, 4));
  const caption = page.locator('#ui .ll-captions');
  await expect(caption).toContainText('Supply crate lands', { timeout: 30_000 });
  await expect(caption).toHaveAttribute('role', 'log');

  await page.reload();
  await expect(page.locator('#ui .ll-vitals')).toBeVisible({ timeout: 60_000 });
  await expect(ui).toHaveAttribute('data-vision', 'redgreen');
  await expect(ui).toHaveAttribute('data-motion', 'reduced');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('last-light.settings') ?? '{}'))).toMatchObject({
    textScale: 1.5,
    reduceMotion: 'on',
    colorVision: 'redgreen',
    subtitles: true,
  });
  expect(errors).toEqual([]);
});
