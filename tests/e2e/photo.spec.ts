import { expect, test, type Page } from '@playwright/test';
import { pngInfo } from '../support/png';

type Api = { stats(): { debug: Record<string, number | string | boolean> } };
const debug = async (page: Page, key: string) =>
  String((await page.evaluate((k) => (window as unknown as { __lastLight: Api }).__lastLight.stats().debug[k], key)) ?? '');

/**
 * Photo mode (B54, mockup 21): P opens it over a paused world, the controls change the shot, Enter
 * saves a PNG of the picture with the frame, and P puts the game back as it was.
 */
test('photo mode: open, set up the shot, capture a PNG, leave', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&time=day&flags=-zombies,-audio');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await page
    .getByRole('button', { name: 'Start' })
    .click({ timeout: 5_000 })
    .catch(() => {});
  await expect(page.locator('#ui .ll-vitals')).toBeVisible({ timeout: 20_000 });
  expect(await debug(page, 'photo')).toBe('off');

  await page.keyboard.press('KeyP');
  const panel = page.getByRole('region', { name: 'Photo mode' });
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await expect(panel).toContainText('game paused');
  await expect(page.locator('#ui .ll-vitals')).toBeHidden();
  await expect(page.locator('#build')).toBeHidden();
  await expect.poll(() => debug(page, 'photo'), { timeout: 30_000 }).toBe('none|rook|shown|game|-');

  await panel.getByRole('radio', { name: 'Film' }).click();
  await panel.getByRole('combobox').selectOption('swing');
  await expect.poll(() => debug(page, 'photo'), { timeout: 30_000 }).toBe('film|rook|shown|swing|-');
  await page.keyboard.press('KeyG');
  await expect(panel.locator('.ll-photo-grid')).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press('KeyG');
  await expect(panel.locator('.ll-photo-grid')).toHaveCount(0, { timeout: 20_000 });

  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.keyboard.press('Enter')]);
  expect(download.suggestedFilename()).toMatch(/^last-light-pinewood-hollow-day-1-\d{4}-\d{2}-\d{2}-\d{6}\.png$/);
  const png = await pngInfo(download);
  expect(png).not.toBeNull();
  expect(png?.width).toBeGreaterThanOrEqual(1280);
  expect((png?.width ?? 0) / (png?.height ?? 1)).toBeCloseTo(1280 / 720, 1);
  expect(png?.bytes).toBeGreaterThan(20_000); // a picture, not a blank buffer
  await expect(panel.locator('.ll-photo-saved')).toContainText(download.suggestedFilename(), { timeout: 20_000 });
  await expect.poll(() => debug(page, 'photo'), { timeout: 30_000 }).toBe(`film|rook|shown|swing|${download.suggestedFilename()}`);

  await panel.getByRole('switch', { name: 'Hide HUD and characters' }).click();
  await panel.getByRole('switch', { name: 'Free camera' }).click();
  await expect.poll(() => debug(page, 'photo'), { timeout: 30_000 }).toBe(`film|free|hidden|swing|${download.suggestedFilename()}`);
  await page.screenshot({ path: test.info().outputPath('photo.png') });

  await page.keyboard.press('KeyP');
  await expect(panel).toBeHidden({ timeout: 20_000 });
  await expect(page.locator('#ui .ll-vitals')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#build')).toBeVisible();
  await expect.poll(() => debug(page, 'photo'), { timeout: 30_000 }).toBe('off');
  expect(errors).toEqual([]);
});
