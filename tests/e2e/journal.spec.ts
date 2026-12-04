import { expect, test, type Page } from '@playwright/test';

type Api = { stats(): { debug: Record<string, number | string | boolean> }; journalFind(set: string): void };
const find = (page: Page, set: string) => page.evaluate((s) => (window as unknown as { __lastLight: Api }).__lastLight.journalFind(s), set);
const debug = async (page: Page, key: string) =>
  String((await page.evaluate((k) => (window as unknown as { __lastLight: Api }).__lastLight.stats().debug[k], key)) ?? '');

/**
 * The journal (B53, mockup 22): finds land in the feed, a complete set says so, and the Journal tab
 * shows the pages, Rook's logbook and the day's challenges (the same for everyone on that date).
 */
test('journal: finds, a complete set, the Journal tab and its challenges', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&time=day&flags=-zombies,-audio');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await page
    .getByRole('button', { name: 'Start' })
    .click({ timeout: 5_000 })
    .catch(() => {});
  // The journal chunk is in once its debug value shows (the start line is already in the logbook).
  await expect.poll(() => debug(page, 'journal'), { timeout: 30_000 }).toMatch(/^0:0:[1-9]/);
  const feed = page.locator('#ui .ll-feed');

  for (let i = 0; i < 5; i++) await find(page, 'hale-family');
  await expect.poll(() => debug(page, 'journal'), { timeout: 10_000 }).toMatch(/^5:/);
  await expect(feed).toContainText('Hale family complete', { timeout: 10_000 });

  await page.keyboard.press('Tab');
  await page.getByRole('tab', { name: 'Journal', exact: true }).click({ timeout: 20_000 });
  const panel = page.getByRole('region', { name: 'Journal' });
  await expect(panel).toContainText('Hale family', { timeout: 10_000 });
  await expect(panel.locator('[data-row="hale-family"]')).toContainText('5 / 5');
  await expect(panel.locator('[data-entry="hale-1"]')).toContainText('Ruth Hale');
  await expect(panel).toContainText('Set complete');
  await expect(panel.locator('[data-challenge]')).toHaveCount(5); // 3 today, 2 this week
  await panel.locator('[data-row="logbook"]').click();
  await expect(panel.locator('.ll-jr-page article').first()).toBeVisible();
  await panel.getByRole('tab', { name: 'Rewards' }).click();
  await expect(panel.locator('[data-look]')).not.toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('journal.png') });
  expect(errors).toEqual([]);
});
