import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { stats, ticks } from '../support/mobile';

/** Saves (B21): continue after a reload; export, new game, import. */

const debug = async (page: Page, key: string) => String((await stats(page)).debug[key]);
const giveXp = (page: Page, n: number) =>
  page.evaluate((x) => (window as unknown as { __lastLight: { giveXp(n: number): void } }).__lastLight.giveXp(x), n);
const URL_ = '/?debug=1&seed=4&quality=low&flags=-zombies';

/** Does something that restarts the game (New game, Import), and waits for the new page to be ready. */
async function reloads(page: Page, act: () => Promise<unknown>): Promise<void> {
  const navigated = page.waitForEvent('framenavigated', { timeout: 30_000 });
  await act();
  await navigated;
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
}

async function savePage(page: Page) {
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Save', exact: true }).click({ timeout: 20_000 });
  return page.locator('.ll-save');
}

test('save, reload, continue; export, new game, import the file back', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(URL_);
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
  await ticks(page, 3);
  await giveXp(page, 150);
  await expect.poll(() => debug(page, 'progress.level'), { timeout: 20_000 }).toBe('2');
  let save = await savePage(page);
  await expect(save).toContainText('Not saved yet');
  await save.getByRole('button', { name: 'Save now' }).click();
  await expect(save).toContainText(/Saved on day 1 · just now/);
  // Reload: the save loads before the first tick.
  await reloads(page, () => page.reload());
  await expect.poll(() => debug(page, 'progress.level')).toBe('2');
  await expect(page.locator('#ui .ll-lvl')).toHaveText('2');
  // Export it.
  save = await savePage(page);
  await expect(save).toContainText('Saved on day 1');
  const download = page.waitForEvent('download');
  await save.getByRole('button', { name: 'Export save' }).click();
  const file = await (await download).path();
  const exported = JSON.parse(readFileSync(file, 'utf8')) as { version: number; game: { progression: { level: number } } };
  expect(exported.version).toBe(1);
  expect(exported.game.progression.level).toBe(2);
  // New game (asks first): back to level 1.
  await save.getByRole('button', { name: 'New game' }).click();
  await reloads(page, () => save.getByRole('button', { name: 'Delete and start over' }).click());
  await expect.poll(() => debug(page, 'progress.level')).toBe('1');
  // Import the exported file: the game restarts into it.
  save = await savePage(page);
  await reloads(page, () => save.locator('input[type=file]').setInputFiles(file));
  await expect.poll(() => debug(page, 'progress.level')).toBe('2');
});

test('test pages never touch the save: ?time= starts fresh and shows no Save page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&time=day');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);
});
