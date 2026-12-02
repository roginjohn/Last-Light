import { expect, test } from '@playwright/test';

/**
 * The full fish log (B43) on the Character page: every kind listed, the ones not caught yet as
 * "???" with where and when to look (night, a lure, a boat).
 */
test('fish log: every kind, with hints for the ones not caught yet', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&time=day&flags=-zombies');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await page.waitForTimeout(1500); // fishing loads after startup
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Character', exact: true }).click({ timeout: 20_000 });
  const log = page.getByRole('region', { name: 'Fish log' });
  await expect(log).toContainText('0 of', { timeout: 10_000 });
  await expect(log).toContainText('???');
  await expect(log).toContainText('at night');
  await expect(log).toContainText('on a lure');
  await expect(log).toContainText('from a boat, deep water');
  expect(errors).toEqual([]);
});
