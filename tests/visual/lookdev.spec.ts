import { expect, test } from '@playwright/test';

/**
 * Golden screenshot of the mockup-16 look-dev scene (High tier). If the look changes on purpose,
 * re-approve with `npx playwright test tests/visual --update-snapshots` and say why in the PR.
 */
test('look-dev scene matches the approved mockup-16 look', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?lookdev=1&quality=high');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await page.waitForTimeout(300);
  await expect(page).toHaveScreenshot('lookdev-mockup16.png', { mask: [page.locator('#build')], timeout: 30_000 });
});
