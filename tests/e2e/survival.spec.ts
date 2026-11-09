import { expect, test, type Page } from '@playwright/test';
import { stats } from '../support/mobile';

/** Survival on desktop (B16): the meters show, drinking from the quickbar uses an item, infection is a setting. */

const debug = async (page: Page, key: string) => (await stats(page)).debug[key];

test('food and water meters; drinking from the quickbar uses a bottle; the infection setting saves', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
  await expect(page.getByRole('meter', { name: 'Food' })).toBeVisible();
  await expect(page.getByRole('meter', { name: 'Water' })).toBeVisible();
  await expect.poll(async () => Number(await debug(page, 'survival.water')), { timeout: 20_000 }).toBeLessThan(100); // drains
  const slot = page.locator('.ll-quickbar [data-touch-action=quick5]');
  await expect(slot).toContainText('2');
  await page.keyboard.press('Digit5'); // water bottle
  await expect(page.locator('#ui .ll-feed')).toContainText('Used Water bottle');
  await expect(slot).not.toContainText('2');
  await page.keyboard.press('Escape');
  await page.getByRole('switch', { name: 'Infection (Hard)' }).click();
  await expect(page.getByRole('switch', { name: 'Infection (Hard)' })).toHaveAttribute('aria-checked', 'true');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('last-light.settings') ?? '{}') as { infection?: boolean });
  expect(saved.infection).toBe(true);
});
