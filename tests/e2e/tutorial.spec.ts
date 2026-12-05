import { expect, test, type Page } from '@playwright/test';
import { ticks } from '../support/mobile';

/**
 * The Pinewood tutorial (B59, ADR 0064) in the running game: the coach card teaches in order, never
 * asks again for something done out of order, keeps its place across a save and reload, can be
 * skipped (and stays skipped), and Help starts it over. Test pages (`?seed=`) turn it off, so this
 * one turns it back on with `flags=tutorial`.
 */
type Api = {
  teleport(x: number, z: number): void;
  place(structure: string, x: number, z: number, rot?: 0 | 1): void;
  stats(): { debug: Record<string, unknown>; focus: { x: number; z: number } };
};
const call = (page: Page, f: (a: Api) => unknown) => page.evaluate(`(${f.toString()})(window.__lastLight)`);
const step = async (page: Page) => String(await call(page, (a) => a.stats().debug['tutorial.step']));

async function boot(page: Page): Promise<void> {
  await expect(page.locator('#ui .ll-vitals')).toBeVisible({ timeout: 60_000 });
  await ticks(page, 3);
}

async function saveNow(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Save', exact: true }).click({ timeout: 30_000 });
  const save = page.locator('.ll-save');
  const clicked = await page.evaluate(() => Date.now());
  await save.getByRole('button', { name: 'Save now' }).click();
  await expect
    .poll(async () => Number(await save.getByRole('status').getAttribute('data-saved-at')), { timeout: 30_000 })
    .toBeGreaterThanOrEqual(clicked);
  await page.keyboard.press('Escape');
  await expect(page.locator('#ui')).toHaveAttribute('data-menu', 'none', { timeout: 30_000 });
}

test('tutorial: teaches in order, survives a reload, skips, and Help replays it', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies,-audio,tutorial');
  await boot(page);
  const coach = page.locator('#ui .ll-coach');
  await expect(coach).toContainText('Step 1 of 4', { timeout: 30_000 });
  await expect(coach).toContainText('W A S D');

  // Walking a few metres teaches "move"; the next step names the key in use.
  await call(page, (a) => a.teleport(a.stats().focus.x + 8, a.stats().focus.z));
  await expect(coach).toContainText('Step 2 of 4', { timeout: 30_000 });
  await expect(coach.locator('kbd')).toHaveText('E');

  // A wall built early isn't asked for again: still "search", but "build" is already done.
  await call(page, (a) => a.place('wood-wall', 36, 4));
  await ticks(page, 10);
  expect(await step(page)).toBe('search');

  // Its place is part of the save.
  await saveNow(page);
  await page.reload();
  await boot(page);
  await expect(coach).toContainText('Step 2 of 4', { timeout: 30_000 });

  // Skip: gone, and gone after a reload too (the save and the account both remember).
  await coach.getByRole('button', { name: 'Skip tutorial' }).click();
  await expect(coach).toHaveCount(0);
  await expect(page.locator('#ui .ll-feed')).toContainText('Tutorial skipped');
  await saveNow(page);
  await page.reload();
  await boot(page);
  await ticks(page, 20);
  await expect(coach).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('last-light:tutorial'))).toBe('done');

  // Help starts it over from the first step.
  await page.keyboard.press('Escape');
  await page.locator('#ui [data-page-tab]', { hasText: 'Help' }).click({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Play the tutorial again' }).click();
  await expect(page.getByText('Tutorial restarted.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(coach).toContainText('Step 1 of 4', { timeout: 30_000 });
  expect(errors).toEqual([]);
});

test('tutorial: off on test pages, so nothing else sees the card', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies,-audio');
  await boot(page);
  await ticks(page, 20);
  await expect(page.locator('#ui .ll-coach')).toHaveCount(0);
  expect(await step(page)).toBe('undefined');
});

test('tutorial: dusk starts the test, the night is survived, dawn completes it', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies,-audio,tutorial');
  await boot(page);
  const coach = page.locator('#ui .ll-coach');
  await expect(coach).toContainText('Step 1 of 4', { timeout: 30_000 });
  const skip = (phase: string) => page.evaluate(`window.__lastLight.skipTo(${JSON.stringify(phase)})`);
  await skip('dusk');
  await expect(coach).toContainText('The first night', { timeout: 30_000 });
  await expect(coach).toContainText('Night is coming');
  await skip('night');
  await expect(coach).toContainText('Survive until dawn', { timeout: 30_000 });
  await skip('dawn');
  await expect.poll(() => step(page), { timeout: 60_000 }).toBe('done');
  expect(await page.evaluate(() => localStorage.getItem('last-light:tutorial'))).toBe('done');
});
