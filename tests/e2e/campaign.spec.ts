import { expect, test, type Page } from '@playwright/test';
import { stats, ticks } from '../support/mobile';

/** The campaign (B39): New game → Custom (two masts) → masts repaired → the rescue is called; a mast's prompt. */

const debug = async (page: Page, key: string) => String((await stats(page)).debug[key]);
type Api = { repairMast(id: string): void; teleport(x: number, z: number): void };
const api = (page: Page, f: (a: Api) => void) => page.evaluate(`(${f.toString()})(window.__lastLight)`);

test('new game as Custom (two masts), repair them, the rescue is called; a mast says what it needs', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=5&quality=low&flags=-zombies');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
  await ticks(page, 3);
  await expect.poll(() => debug(page, 'campaign'), { timeout: 30_000 }).toBe('0/5 playing'); // a Campaign by default
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Save', exact: true }).click({ timeout: 20_000 });
  const save = page.locator('.ll-save');
  await save.getByRole('button', { name: 'New game' }).click();
  await save.locator('[data-mode="custom"]').click();
  await save.locator('input[type=range]').nth(3).fill('2'); // relay masts to repair
  const navigated = page.waitForEvent('framenavigated', { timeout: 30_000 });
  await save.locator('[data-start]').click();
  await navigated;
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await expect.poll(() => debug(page, 'campaign'), { timeout: 30_000 }).toBe('0/2 playing');
  await api(page, (a) => a.repairMast('relay-mast-1'));
  await api(page, (a) => a.repairMast('relay-mast-2'));
  await expect.poll(() => debug(page, 'campaign'), { timeout: 10_000 }).toMatch(/^2\/2 playing final \d+$/);
  await expect(page.locator('#ui .ll-feed')).toContainText('rescue frequency', { timeout: 10_000 });
  // A mast not yet repaired says what it takes.
  await api(page, (a) => a.teleport(241.5, 144));
  await expect(page.locator('#ui .ll-prompt')).toContainText('Relay Mast 3', { timeout: 20_000 });
  expect(errors).toEqual([]);
});
