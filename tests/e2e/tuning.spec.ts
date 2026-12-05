import { expect, test } from '@playwright/test';

/** The dev tuning panel (B57, `?tune=1`): can tonight's walls hold, and a 100-campaign harness run. */

test('the tuning panel answers "can tonight’s walls hold" and runs 100 campaigns', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?tune=1&seed=4&quality=low&flags=-zombies');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
  const panel = page.locator('[data-tune]');
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await panel.getByRole('button', { name: 'Can tonight’s walls hold?' }).click();
  await expect(panel.locator('pre')).toContainText('Walls alone:');
  await expect(panel.locator('pre')).toContainText('With Rook defending');
  await panel.getByRole('button', { name: 'Run 100 campaigns' }).click();
  await expect(panel.locator('pre')).toContainText('clean wins', { timeout: 60_000 });
  await expect(panel.locator('pre')).toContainText(/normal bands/);
  expect(errors).toEqual([]);
});
