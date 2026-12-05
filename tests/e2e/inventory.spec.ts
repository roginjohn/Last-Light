import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; paused: boolean; debug: Record<string, number | string | boolean> };
const stats = async (page: Page): Promise<Stats> => {
  await page.waitForFunction(() => '__lastLight' in window);
  return page.evaluate(() => (window as unknown as { __lastLight: { stats: () => Stats } }).__lastLight.stats());
};
const debug = async (page: Page, key: string) => (await stats(page)).debug[key];

async function open(page: Page) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await page.keyboard.press('Tab');
  const inv = page.getByRole('dialog', { name: 'Last Light' });
  await expect(inv).toBeVisible({ timeout: 20_000 }); // the menu's chunk may still be loading on one core
  return inv;
}

test('inventory: Tab opens it over a running game; drag the bat onto Primary to wield it; Esc closes', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const inv = await open(page);
  const t0 = (await stats(page)).tick;
  await expect.poll(async () => (await stats(page)).tick).toBeGreaterThan(t0); // the game keeps running
  await expect(inv.getByText(/Backpack · 6 \/ 12 slots/i)).toBeVisible();
  const bat = inv.locator('[data-c=backpack][aria-label*="Baseball bat"]');
  const primary = inv.locator('[data-c=equipment]').filter({ hasText: 'Primary' }); // gear slots are named by what they show (B56)
  const a = await bat.boundingBox(),
    b = await primary.boundingBox();
  if (!a || !b) throw new Error('slots not laid out');
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(primary).toHaveAccessibleName(/^Primary ?: Baseball bat$/); // the label is its own block, so Chromium adds a space
  await expect.poll(() => debug(page, 'player.weapon')).toBe('baseball-bat');
  await expect(inv.locator('[data-c=backpack][aria-label*="Crowbar"]')).toHaveCount(1); // swapped into the bat's slot
  await page.keyboard.press('Escape');
  await expect(inv).toBeHidden();
  expect(errors).toEqual([]);
});

test('inventory by keyboard: arrows, Enter picks up and puts down, Shift+Enter sends to the stash', async ({ page }) => {
  test.setTimeout(120_000);
  const inv = await open(page);
  const first = inv.locator('[data-c=backpack][data-slot="0"]');
  await expect(first).toBeFocused(); // starts on the first backpack slot
  await expect(first).toHaveAttribute('aria-label', /Bandage ×2/);
  await page.keyboard.press('Enter'); // pick up the bandages
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight'); // to slot 8 (empty)
  await expect(inv.locator('[data-c=backpack][data-slot="7"]')).toBeFocused();
  await page.keyboard.press('Enter'); // put them down
  await expect(inv.locator('[data-c=backpack][data-slot="7"]')).toHaveAttribute('aria-label', /Bandage ×2/);
  await expect(first).toHaveAttribute('aria-label', /empty/);
  await page.keyboard.press('Shift+Enter'); // to the stash (Rook is at home)
  await expect(inv.locator('[data-c=backpack][data-slot="7"]')).toHaveAttribute('aria-label', /empty/);
  await expect(inv.locator('[data-c=stash][aria-label*="Bandage"]')).toHaveCount(1);
  await expect.poll(() => debug(page, 'inventory.backpack')).toBe('5/12');
});

test('quickbar: keys 1–5 in the game wield what is bound; the HUD shows the bindings', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low');
  const bar = page.getByRole('list', { name: 'Quickbar' });
  await expect(bar.locator('li')).toHaveCount(5);
  await expect(bar.locator('.ll-slot.active')).toHaveCount(1);
  await page.keyboard.press('Digit2');
  await expect.poll(() => debug(page, 'player.weapon')).toBe('baseball-bat');
  await page.keyboard.press('Digit1');
  await expect.poll(() => debug(page, 'player.weapon')).toBe('crowbar');
});
