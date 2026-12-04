import { expect, test } from '@playwright/test';
import { auditTargets, stats } from '../support/mobile';
import { pngInfo } from '../support/png';

/**
 * Photo mode on a phone (B54, mockup 21), in Chromium and WebKit: the pause menu opens it, the
 * controls pass the hit-target audit, the shutter saves a PNG, and ✕ brings the HUD back.
 */
test('photo mode by touch: open from the pause menu, shoot, leave', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?debug=1&seed=7&quality=low&time=day&flags=-zombies,-audio');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: 'Pause menu' }).tap();
  await expect(page.getByRole('dialog', { name: /Quick settings/ })).toBeVisible();
  await page.getByRole('button', { name: 'Photo mode', exact: true }).tap();
  const panel = page.getByRole('region', { name: 'Photo mode' });
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#ui .ll-vitals')).toBeHidden();
  await expect.poll(async () => (await stats(page)).debug.photo, { timeout: 30_000 }).toBe('none|rook|shown|game|-');
  expect(await auditTargets(page)).toEqual([]);

  await panel.getByRole('radio', { name: 'Mono' }).tap();
  await expect.poll(async () => (await stats(page)).debug.photo, { timeout: 30_000 }).toBe('mono|rook|shown|game|-');
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 60_000 }),
    panel.getByRole('button', { name: 'Take the photo' }).tap(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^last-light-pinewood-hollow-day-1-.*\.png$/);
  const png = await pngInfo(download);
  expect(png).not.toBeNull();
  const vp = page.viewportSize() ?? { width: 1, height: 1 };
  expect(png?.width).toBeGreaterThanOrEqual(vp.width);
  expect((png?.width ?? 0) / (png?.height ?? 1)).toBeCloseTo(vp.width / vp.height, 1);
  expect(png?.bytes).toBeGreaterThan(20_000);
  await expect(panel.locator('.ll-photo-saved')).toContainText('Saved last-light-', { timeout: 20_000 });

  await panel.getByRole('button', { name: 'Leave photo mode' }).tap();
  await expect(panel).toBeHidden({ timeout: 20_000 });
  await expect(page.locator('#ui .ll-vitals')).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => (await stats(page)).debug.photo, { timeout: 30_000 }).toBe('off');
  expect(errors).toEqual([]);
});
