import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * The opening (B65, ADR 0070): a real game (no `?seed=`) starts on the title over a dusk scene of the
 * cabin; New game plays the 45-second intro, which one key, click or the Skip button ends at once and
 * hands control back with the tutorial's first step; a saved game is continued from the title; with
 * motion reduced the intro's shots are still panels. Axe checks the title and the intro.
 */
const ui = (page: Page) => page.locator('#ui');

async function title(page: Page, url = '/?quality=low&flags=-audio'): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(url);
  await expect(ui(page)).toHaveAttribute('data-menu', 'title', { timeout: 90_000 });
  await expect(page.locator('.ll-title h1')).toHaveText('Last Light');
}

async function axe(page: Page, where: string): Promise<void> {
  const r = await new AxeBuilder({ page }).include('#ui').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const found = r.violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`);
  expect.soft(found, found.join('\n')).toEqual([]);
}

test('opening: the title, its credits and settings, then New game and a one-key skip', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await title(page);
  // A first game: nothing to continue.
  await expect(page.locator('[data-opening="continue"]')).toHaveCount(0);
  await expect(page.locator('#ui .ll-vitals')).toHaveCount(0); // the HUD steps aside
  await axe(page, 'title');

  await page.locator('[data-opening="credits"]').click();
  await expect(page.locator('.ll-title-credits')).toContainText('Credits');
  await page.getByRole('button', { name: 'Back' }).click();

  // Settings over the title, and back to it.
  await page.locator('[data-opening="settings"]').click();
  await expect(ui(page)).toHaveAttribute('data-menu', 'settings');
  await page.keyboard.press('Escape');
  await expect(ui(page)).toHaveAttribute('data-menu', 'title');

  // New game: the intro, the radio on black first.
  await page.locator('[data-opening="new"]').click();
  await expect(ui(page)).toHaveAttribute('data-menu', 'intro');
  const intro = page.locator('.ll-intro');
  await expect(intro).toHaveAttribute('data-beat', '1');
  await expect(intro).toContainText('This is Crew 7, Route 9');
  await axe(page, 'intro');
  await page.waitForTimeout(800);

  // One press: the game, its HUD and the tutorial's first step.
  await page.keyboard.press('KeyK');
  await expect(ui(page)).toHaveAttribute('data-menu', 'none', { timeout: 10_000 });
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
  await expect(page.locator('#ui .ll-coach')).toContainText('Day 1 · Step 1 of 7', { timeout: 30_000 });
  await expect(page.locator('#ui .ll-goal')).toContainText('Look around the yard');
  expect(errors).toEqual([]);
});

test('opening: a click skips the intro too, and the intro plays on by itself', async ({ page }) => {
  test.setTimeout(180_000);
  // ?intro=1 is a fresh game's intro, as New game's reload gives: no title.
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?quality=low&flags=-audio&intro=1');
  await expect(ui(page)).toHaveAttribute('data-menu', 'intro', { timeout: 90_000 });
  const intro = page.locator('.ll-intro');
  await expect(intro).toHaveAttribute('data-beat', '2', { timeout: 20_000 });
  await expect(intro).toContainText('Pinewood');
  await page.mouse.click(640, 400);
  await expect(ui(page)).toHaveAttribute('data-menu', 'none', { timeout: 10_000 });
});

test('opening: with motion reduced the shots are still panels', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?quality=low&flags=-audio&intro=1');
  await expect(ui(page)).toHaveAttribute('data-menu', 'intro', { timeout: 90_000 });
  await expect(page.locator('.ll-intro')).toHaveAttribute('data-still', 'true');
  await page.getByRole('button', { name: /Skip/ }).click();
  await expect(ui(page)).toHaveAttribute('data-menu', 'none', { timeout: 10_000 });
});

test('opening: a saved game is continued from the title', async ({ page }) => {
  test.setTimeout(240_000);
  await title(page);
  await page.locator('[data-opening="new"]').click();
  await page.waitForTimeout(800);
  await page.keyboard.press('Escape'); // Esc skips too
  await expect(ui(page)).toHaveAttribute('data-menu', 'none', { timeout: 10_000 });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Save', exact: true }).click({ timeout: 30_000 });
  const save = page.locator('.ll-save');
  const clicked = await page.evaluate(() => Date.now());
  await save.getByRole('button', { name: 'Save now' }).click();
  await expect
    .poll(async () => Number(await save.getByRole('status').getAttribute('data-saved-at')), { timeout: 30_000 })
    .toBeGreaterThanOrEqual(clicked);

  await page.reload();
  await expect(ui(page)).toHaveAttribute('data-menu', 'title', { timeout: 90_000 });
  const cont = page.locator('[data-opening="continue"]');
  await expect(cont).toHaveText('Continue · Day 1');
  // New game asks how to play first (there's a game to start over from).
  await page.locator('[data-opening="new"]').click();
  await expect(page.locator('.ll-title .ll-newgame')).toBeVisible();
  await page.getByRole('button', { name: 'Keep playing' }).click();
  await cont.click();
  await expect(ui(page)).toHaveAttribute('data-menu', 'none', { timeout: 10_000 });
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
});
