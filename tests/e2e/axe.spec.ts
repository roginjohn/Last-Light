import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ticks } from '../support/mobile';

/**
 * Axe on the menus (B56, ADR 0061): every pause-menu page, every inventory tab, the dawn report, the
 * new-game setup and the content warning pass axe's WCAG 2.1 A and AA rules. The game's canvas is
 * left out: axe checks the UI layer (#ui) over it.
 */
type Api = { skipTo(p: string): void };
const api = (page: Page, f: (a: Api) => void) => page.evaluate(`(${f.toString()})(window.__lastLight)`);

async function check(page: Page, where: string): Promise<void> {
  const r = await new AxeBuilder({ page }).include('#ui').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const found = r.violations.map(
    (v) =>
      `${where}: ${v.id} (${v.impact}) ${v.nodes
        .map((n) => n.target.join(' '))
        .slice(0, 4)
        .join(' | ')}`,
  );
  expect.soft(found, found.join('\n')).toEqual([]);
}

test('axe: the HUD, the pause menu (every page), the new-game setup, the inventory (every tab)', async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible({ timeout: 60_000 });
  await ticks(page, 3);
  await check(page, 'hud');

  await page.keyboard.press('Escape');
  const menu = page.locator('#ui .ll-pause'); // its name follows the page shown
  await expect(menu).toBeVisible({ timeout: 30_000 });
  const rail = menu.locator('[data-page-tab]');
  const pages = await rail.count();
  for (let i = 0; i < pages; i++) {
    await rail.nth(i).click();
    await expect(rail.nth(i)).toHaveAttribute('aria-current', 'page');
    await check(page, `pause page ${(await rail.nth(i).textContent())?.trim()}`);
  }
  await menu.getByRole('button', { name: 'Save', exact: true }).click();
  await page.locator('.ll-save').getByRole('button', { name: 'New game' }).click();
  await expect(page.locator('.ll-save [data-start]')).toBeVisible();
  await check(page, 'new game');
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden({ timeout: 30_000 });

  await page.keyboard.press('Tab');
  await expect(page.locator('#ui')).toHaveAttribute('data-menu', 'inventory', { timeout: 30_000 });
  const tabs = page.locator('.ll-inv [role="tablist"]').first().getByRole('tab');
  const n = await tabs.count();
  for (let i = 0; i < n; i++) {
    const tab = tabs.nth(i);
    if (await tab.isDisabled()) continue;
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await page.waitForTimeout(300); // lazy tabs
    await check(page, `inventory tab ${(await tab.textContent())?.trim()}`);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('#ui')).toHaveAttribute('data-menu', 'none', { timeout: 30_000 });
});

test('axe: the dawn report', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&night=first-night&day=3&time=night&flags=-zombies');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible({ timeout: 60_000 });
  await ticks(page, 3);
  await api(page, (a) => a.skipTo('dawn'));
  await expect(page.locator('#ui')).toHaveAttribute('data-menu', 'dawn', { timeout: 30_000 });
  await expect(page.getByRole('dialog', { name: /survived/ })).toBeVisible({ timeout: 20_000 });
  await check(page, 'dawn report');
});

test.describe('first launch', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test('axe: the content warning', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 960, height: 540 });
    await page.goto('/?debug=1&seed=4&quality=low');
    await expect(page.getByRole('alertdialog', { name: 'Before you play' })).toBeVisible({ timeout: 60_000 });
    await check(page, 'content warning');
  });
});
