import { expect, test } from '@playwright/test';

/**
 * Golden screenshot of the mockup-16 look-dev scene (High tier). If the look changes on purpose,
 * re-approve with `npx playwright test tests/visual --update-snapshots` and say why in the PR.
 */
test('look-dev scene matches the approved mockup-16 look', async ({ page }) => {
  test.setTimeout(120_000); // full-size High frames are slow on CI's software GPU
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?lookdev=1&quality=high');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 }); // slow when perf scenes run alongside
  await page.waitForTimeout(300);
  await expect(page).toHaveScreenshot('lookdev-mockup16.png', { mask: [page.locator('#build')], timeout: 30_000 });
});

/** Golden screenshot of the instanced, animated horde (B05), frozen at a fixed animation time. */
test('crowd look-dev: 160 instanced zombies render in the mockup-16 style', async ({ page }) => {
  test.setTimeout(120_000); // full-size High frames are slow on CI's software GPU
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?lookdev=crowd&quality=high');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 }); // slow when perf scenes run alongside
  await page.waitForTimeout(300);
  await expect(page).toHaveScreenshot('lookdev-crowd.png', { mask: [page.locator('#build')], timeout: 30_000 });
});

/** Golden screenshot of Mirror Lake (B26): depth tint, shore foam, waves and fish frozen at a fixed time, a swimmer and a wader. */
test('water look-dev: Mirror Lake renders with depth tint and shore foam', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?lookdev=water&quality=high');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await page.waitForTimeout(300);
  await expect(page).toHaveScreenshot('lookdev-water.png', { mask: [page.locator('#build')], timeout: 30_000 });
});

/** Golden screenshot of an interior (B30): Rook inside a street house, its roof cut away, furniture and floor showing. */
test('interior look-dev: a house with its roof cut away and Rook inside', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?lookdev=interior&quality=high');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await page.waitForTimeout(300);
  await expect(page).toHaveScreenshot('lookdev-interior.png', { mask: [page.locator('#build')], timeout: 30_000 });
});
