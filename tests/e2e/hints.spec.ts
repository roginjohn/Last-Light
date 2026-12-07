import { expect, test } from '@playwright/test';
import { ticks } from '../support/mobile';

/**
 * Field notes (B65, ADR 0070): the first Brute brings its note under the objective line; it's kept
 * on the Journal's Field notes page; with Hints off in Settings › Gameplay no note comes. Test pages
 * turn hints off, so these turn them back on with `flags=hints`.
 */
test('hints: a field note shows once, and the Journal keeps it', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-audio,hints');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible({ timeout: 60_000 });
  await ticks(page, 3);
  await page.evaluate("window.__lastLight.spawnZombie('brute', 6, 0)");
  const hint = page.locator('#ui .ll-hint');
  await expect(hint).toContainText('A Brute', { timeout: 30_000 });
  await expect(hint).toContainText('Brutes go for the gate');

  await page.keyboard.press('Tab');
  await page.locator('.ll-inv [role="tab"]', { hasText: 'Journal' }).click();
  await page.locator('[data-row="field-notes"]').click();
  await expect(page.locator('[data-entry="brute"]')).toContainText('Brutes go for the gate');
});

test('hints: off in the settings, no note comes', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-audio,hints');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible({ timeout: 60_000 });
  await page.keyboard.press('Escape');
  await page.getByRole('switch', { name: 'Hints' }).click({ timeout: 30_000 });
  await expect(page.getByRole('switch', { name: 'Hints' })).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('Escape');
  await page.evaluate("window.__lastLight.spawnZombie('brute', 6, 0)");
  await ticks(page, 60);
  await expect(page.locator('#ui .ll-hint')).toHaveCount(0);
  expect(await page.evaluate("window.__lastLight.stats().debug['hints']")).toBe('-');
});
