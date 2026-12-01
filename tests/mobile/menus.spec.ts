import { expect, test, type Page } from '@playwright/test';
import { auditTargets, box, centre, Fingers, slotName, stats, ticks, viewport } from '../support/mobile';

/**
 * Every screen by touch on a phone (M2, MOBILE_PLAN §5, §7.1): the pause menu (each page), the
 * inventory (each segment) and the content warning pass the hit-target audit at the smallest,
 * middle and largest iPhone; scrolling a panel never moves Rook or the page; menus survive rotation.
 */

async function open(page: Page): Promise<void> {
  await page.goto('/?debug=1&seed=4&quality=low');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
  await ticks(page, 3);
}
const pause = (page: Page) => page.getByRole('dialog', { name: /Quick settings|Touch controls|Help/ });
const inventory = (page: Page) => page.getByRole('dialog', { name: 'Last Light' });
const debug = async (page: Page, key: string) => (await stats(page)).debug[key];

// iPhone 13 mini, 13, 17 Pro Max in landscape.
for (const [w, h] of [
  [712, 327],
  [750, 342],
  [838, 390],
] as const) {
  test.describe(`${w}×${h}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await open(page);
    });

    test('pause menu: every page passes the audit', async ({ page }) => {
      await page.getByRole('button', { name: 'Pause menu' }).tap();
      await expect(pause(page)).toBeVisible();
      for (const p of ['Character', 'Settings', 'Touch controls', 'Help', 'Save']) {
        await page.getByRole('button', { name: p, exact: true }).tap();
        expect(await auditTargets(page), p).toEqual([]);
      }
    });

    test('inventory: every segment passes the audit', async ({ page }) => {
      await page.getByRole('button', { name: 'Inventory' }).tap();
      await expect(inventory(page)).toBeVisible();
      for (const s of [/Equipped/, /Backpack ·/, /Stash/]) {
        await page.getByRole('tab', { name: s }).tap();
        await page.locator('.ll-inv-slot:not(.empty)').first().tap(); // fills the action panel
        expect(await auditTargets(page), String(s)).toEqual([]);
      }
    });

    test('skills (B20): every tree passes the audit', async ({ page }) => {
      await page.getByRole('button', { name: 'Inventory' }).tap();
      await page.getByRole('tab', { name: 'Skills', exact: true }).tap();
      for (const tree of ['Scavenger', 'Fighter', 'Engineer', 'Survivor']) {
        await page.getByRole('tab', { name: tree, exact: true }).tap();
        await expect(page.getByRole('region', { name: tree })).toBeVisible();
        expect(await auditTargets(page), tree).toEqual([]);
      }
    });

    test('crafting (B18): recipes, working and tech pass the audit', async ({ page }) => {
      await page.getByRole('button', { name: 'Inventory' }).tap();
      await page.getByRole('tab', { name: 'Crafting', exact: true }).tap();
      await expect(page.getByRole('button', { name: /^Hold to craft/ })).toBeVisible({ timeout: 20_000 });
      for (const pane of [/^Recipes$/, /^Working/, /^Tech$/]) {
        await page.getByRole('tab', { name: pane }).tap();
        expect(await auditTargets(page), String(pane)).toEqual([]);
      }
    });

    test('map (B32): the Map tab, a pin card and the HUD minimap pass the audit', async ({ page, browserName }) => {
      expect(await auditTargets(page), 'HUD with minimap').toEqual([]);
      // Phones have no Map button: the clock opens it (mockup 37), as does the minimap where it fits.
      await page.getByRole('button', { name: 'Clock: open the map' }).tap();
      await expect(page.getByRole('tab', { name: 'Map', exact: true })).toHaveAttribute('aria-selected', 'true');
      const canvas = page.getByTestId('map-canvas');
      await expect(canvas).toBeVisible();
      // Tap Rook's spot: a card for it (a spot, with Set waypoint).
      const c = await box(canvas);
      await page.touchscreen.tap(c.x + c.width / 2, c.y + c.height / 2);
      await expect(page.locator('.ll-map-card')).toBeVisible();
      expect(await auditTargets(page), 'map with card').toEqual([]);
      // A drag pans the map, not the page (multi-touch fingers are Chromium's: CDP).
      if (browserName !== 'chromium') return;
      const before = await page.evaluate(() => window.scrollY);
      const f = await Fingers.on(page);
      await f.drag([c.x + c.width / 2, c.y + c.height / 2], [c.x + c.width / 2 - 80, c.y + c.height / 2 + 20]);
      expect(await page.evaluate(() => window.scrollY)).toBe(before);
    });

    test('radio (B25): the tab with a bench and its messages passes the audit', async ({ page }) => {
      await page.evaluate(() =>
        (window as unknown as { __lastLight: { place(s: string, x: number, z: number): void } }).__lastLight.place('radio-bench', 30, 9),
      );
      await expect.poll(async () => String(await debug(page, 'radio.events')), { timeout: 15_000 }).toContain('weather');
      await page.getByRole('button', { name: 'Inventory' }).tap();
      await page.getByRole('tab', { name: 'Radio', exact: true }).tap();
      await expect(page.getByRole('heading', { name: 'Weather report' })).toBeVisible({ timeout: 20_000 });
      expect(await auditTargets(page)).toEqual([]);
    });

    test('garage (B34): the tab with a vehicle, a picked slot and its parts passes the audit', async ({ page }) => {
      await page.evaluate(() => {
        const ll = (window as unknown as { __lastLight: { place(s: string, x: number, z: number): void; garageKit(): void } }).__lastLight;
        ll.place('garage', 30, 9);
        ll.garageKit();
      });
      await page.getByRole('button', { name: 'Inventory' }).tap();
      await page.getByRole('tab', { name: 'Garage', exact: true }).tap();
      await page.getByRole('button', { name: 'Start a bicycle on the lift' }).tap();
      await page.locator('[data-slot="wheels"]').tap();
      await expect(page.locator('[data-fit="bike-wheels"]')).toBeVisible({ timeout: 15_000 });
      expect(await auditTargets(page)).toEqual([]);
    });
  });
}

test.describe('first launch', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test('the content warning passes the audit in landscape and portrait, and starts the game', async ({ page }) => {
    await page.goto('/?debug=1&seed=4&quality=low');
    const warning = page.getByRole('alertdialog', { name: 'Before you play' });
    await expect(warning).toBeVisible();
    await warning.getByRole('switch').tap(); // lock with a PIN: the keypad field appears
    expect(await auditTargets(page)).toEqual([]);
    const vw = viewport(page);
    await page.setViewportSize({ width: vw.height, height: vw.width });
    await expect(warning).toBeVisible();
    expect(await auditTargets(page)).toEqual([]);
    await expect(warning.getByLabel('4-digit PIN')).toHaveAttribute('inputmode', 'numeric');
    await warning.getByRole('switch').tap(); // no PIN after all
    await page.setViewportSize(vw);
    await warning.getByRole('button', { name: 'Start' }).tap();
    await expect(warning).toHaveCount(0);
    await expect(page.locator('#ui .ll-touch')).toBeVisible();
  });
});

test('touch settings apply at once: size and left-handed layout', async ({ page }) => {
  await open(page);
  const attack = page.locator('.ll-touch [data-touch-action=attack]');
  const before = await box(attack);
  await page.getByRole('button', { name: 'Pause menu' }).tap();
  await page.getByRole('button', { name: 'Touch controls', exact: true }).tap();
  await page.getByRole('radio', { name: 'L', exact: true }).tap();
  await page.getByRole('radio', { name: 'Left-handed' }).tap();
  await page.getByRole('button', { name: 'Resume' }).tap();
  const after = await box(attack);
  expect(after.width).toBeGreaterThan(before.width);
  expect(after.x).toBeLessThan(viewport(page).width / 2); // the arc moved to the left
});

test('inventory by touch: tap an item, then Wield; tap an empty slot to move', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Inventory' }).tap();
  const inv = inventory(page);
  await inv.locator('[data-c=backpack][aria-label*="Baseball bat"]').tap();
  await inv.getByRole('button', { name: 'Wield' }).tap();
  await expect.poll(() => debug(page, 'player.weapon')).toBe('baseball-bat');
  const first = inv.locator('[data-c=backpack]:not(.empty)').first();
  const label = await slotName(first);
  await first.tap();
  await inv.locator('[data-c=backpack].empty').last().tap();
  await expect(inv.locator('[data-c=backpack]').last()).toHaveAttribute('aria-label', new RegExp(label.replace(/[×]/g, '.')));
});

test('inventory: hold to drag an item to another slot', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'a held, moving finger needs the DevTools protocol');
  await open(page);
  await page.getByRole('button', { name: 'Inventory' }).tap();
  const inv = inventory(page);
  const from = await centre(page, '[data-c=backpack][data-slot="0"]');
  const to = await centre(page, '[data-c=backpack][data-slot="10"]');
  const name = await slotName(inv.locator('[data-c=backpack][data-slot="0"]'));
  const f = await Fingers.on(page);
  await f.send('touchStart', [[from[0], from[1], 1]]);
  await expect(page.locator('.ll-inv-ghost')).toBeVisible(); // the long press picked it up
  for (let i = 1; i <= 8; i++)
    await f.send('touchMove', [[from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8, 1]]);
  await f.send('touchEnd', []);
  await expect(inv.locator('[data-c=backpack][data-slot="10"]')).toHaveAttribute('aria-label', `11: ${name}`);
});

test('scrolling a panel scrolls only the panel: Rook and the page stay put', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'a scroll gesture needs the DevTools protocol');
  await open(page);
  await page.getByRole('button', { name: 'Inventory' }).tap(); // the game keeps running behind it
  await page.getByRole('tab', { name: /Stash/ }).tap();
  const panel = page.locator('.ll-inv-scroll');
  const focus0 = (await stats(page)).focus;
  const b = await box(panel);
  const f = await Fingers.on(page);
  const x = b.x + b.width / 2;
  await f.drag([x, b.y + b.height - 20], [x, b.y + 20], 1, 10);
  await f.send('touchEnd', []);
  await expect.poll(() => panel.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => [scrollX, scrollY])).toEqual([0, 0]);
  await ticks(page, 10);
  const focus1 = (await stats(page)).focus;
  expect(Math.hypot(focus1.x - focus0.x, focus1.z - focus0.z)).toBeLessThan(0.01);

  // The pause menu's sheet too.
  await page.getByRole('button', { name: 'Close' }).tap();
  await page.getByRole('button', { name: 'Pause menu' }).tap();
  const sheet = page.locator('.ll-pause .ll-sheet');
  const s = await box(sheet);
  await f.drag([s.x + s.width / 2, s.y + s.height - 20], [s.x + s.width / 2, s.y + 40], 1, 10);
  await f.send('touchEnd', []);
  await expect.poll(() => sheet.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => [scrollX, scrollY])).toEqual([0, 0]);
});

test('menus survive rotation: the inventory stays open in portrait, with its state', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Inventory' }).tap();
  await page.getByRole('tab', { name: /Equipped/ }).tap();
  const vw = viewport(page);
  await page.setViewportSize({ width: vw.height, height: vw.width });
  await expect(inventory(page)).toBeVisible();
  await expect(page.locator('.ll-rotate')).toHaveCount(0); // menus work upright
  await expect(page.getByRole('tab', { name: /Equipped/ })).toHaveAttribute('aria-selected', 'true');
  expect(await auditTargets(page)).toEqual([]);
  await page.setViewportSize(vw);
  await page.getByRole('button', { name: 'Close' }).tap();
  await expect(page.locator('#ui .ll-touch')).toBeVisible();
  await page.getByRole('button', { name: 'Pause menu' }).tap();
  await page.setViewportSize({ width: vw.height, height: vw.width });
  await expect(pause(page)).toBeVisible();
  expect(await auditTargets(page)).toEqual([]);
});
