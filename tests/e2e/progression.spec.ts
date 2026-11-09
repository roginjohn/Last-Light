import { expect, test, type Page } from '@playwright/test';
import { stats, ticks } from '../support/mobile';

/** Progression on desktop (B20): the dawn report pauses the game, perks from it and from the Skills tab. */

const debug = async (page: Page, key: string) => String((await stats(page)).debug[key]);
type Api = { giveXp(n: number): void; skipTo(p: string): void };
const api = (page: Page, f: (a: Api) => void) => page.evaluate(`(${f.toString()})(window.__lastLight)`);

test('dawn: the report pauses the game; a perk from it; Start day resumes; the Skills tab takes points too', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 860 });
  await page.goto('/?debug=1&seed=4&quality=low&night=first-night&day=3&time=night&flags=-zombies');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
  await ticks(page, 3);
  await api(page, (a) => a.giveXp(250));
  await expect.poll(() => debug(page, 'progress.points'), { timeout: 20_000 }).toBe('2'); // a debug command waits for the next frame (slow on one core)
  await expect(page.locator('#ui .ll-lvl')).toHaveText('3'); // the level on the avatar
  await api(page, (a) => a.skipTo('dawn'));
  const report = page.getByRole('dialog', { name: 'Night 3 survived' });
  await expect(report).toBeVisible({ timeout: 20_000 }); // a lazy chunk
  await expect(report).toContainText('Zombies stopped');
  await expect(report).toContainText(/\+\d+ XP/);
  await expect.poll(async () => (await stats(page)).paused).toBe(true);
  // Two points: the skill trees sit beside the report.
  await report.getByRole('button', { name: /^Quiet hands/ }).click();
  await expect.poll(() => debug(page, 'progress.points')).toBe('1');
  await expect(report.getByRole('button', { name: /^Quiet hands/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(report.getByRole('button', { name: /^Deep pockets/ })).toBeEnabled(); // tier 2 opens
  await report.getByRole('button', { name: /^Start day 4/ }).click();
  await expect(report).toHaveCount(0);
  await expect.poll(async () => (await stats(page)).paused).toBe(false);
  // The Skills tab in the inventory: Deep pockets grows the backpack to 14 slots.
  await page.keyboard.press('Tab');
  await page.getByRole('tab', { name: 'Skills', exact: true }).click();
  await page.getByRole('button', { name: /^Deep pockets/ }).click();
  await expect.poll(() => debug(page, 'progress.perks')).toBe('2');
  await expect.poll(() => debug(page, 'inventory.backpack')).toMatch(/\/14$/);
});
