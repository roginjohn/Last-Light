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
