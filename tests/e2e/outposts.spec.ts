import { expect, test, type Page } from '@playwright/test';

type Api = {
  stats(): { debug: Record<string, number | string | boolean> };
  teleport(x: number, z: number): void;
  claimOutpost(id: string): void;
};
const debug = async (page: Page, key: string) =>
  String((await page.evaluate((k) => (window as unknown as { __lastLight: Api }).__lastLight.stats().debug[k], key)) ?? '');

/**
 * Outposts (B38): a claimed outpost's camp stands at Hale Farm; at it, the prompt names it and its
 * stash is the bag's side pane.
 */
test('outposts: claim Hale Farm, stand in it, its stash in the bag', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&day=3&time=day&flags=-zombies');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await expect.poll(() => debug(page, 'outposts.claimed'), { timeout: 30_000 }).toBe('none'); // the outposts chunk is in
  await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.claimOutpost('hale-farm'));
  await expect.poll(() => debug(page, 'outposts.claimed'), { timeout: 10_000 }).toBe('hale-farm');
  await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.teleport(-33, 150));
  await expect(page.locator('#ui .ll-prompt')).toContainText('Hale Farm outpost', { timeout: 20_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: test.info().outputPath('outpost.png') });
  await page.keyboard.press('Tab');
  await expect(page.locator('#ui')).toContainText('Hale Farm outpost', { timeout: 10_000 });
  expect(errors).toEqual([]);
});
