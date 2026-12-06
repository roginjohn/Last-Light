import { expect, test, type Page } from '@playwright/test';

type Stats = { focus: { x: number; z: number }; debug: Record<string, number | string | boolean> };
const stats = (page: Page): Promise<Stats> =>
  page.evaluate(() => (window as unknown as { __lastLight: { stats: () => Stats } }).__lastLight.stats());
const teleport = (page: Page, x: number, z: number) =>
  page.evaluate(
    (p) => (window as unknown as { __lastLight: { teleport: (x: number, z: number) => void } }).__lastLight.teleport(p.x, p.z),
    { x, z },
  );

/**
 * The full-map soak (B31): Rook visits all 144 tiles of Pinewood Hollow, row by row, twice. Every
 * tile is built in the worker and unloaded behind him; the ring stays nine tiles; the second lap
 * leaves GPU memory where the first did; nothing throws.
 */
test('soak: streaming every tile of the 12×12 map leaks nothing', async ({ page }) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies,-audio');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  const settle = async () => {
    await expect.poll(async () => (await stats(page)).debug['world.pending'], { timeout: 30_000 }).toBe(0);
  };
  await settle();
  const frame = () =>
    page.evaluate(() => (window as unknown as { __lastLight: { stats: () => { frame: number } } }).__lastLight.stats().frame);
  /** Waits for `n` more rendered frames: the GPU counts only what has been drawn. */
  const frames = async (n: number) => {
    const f0 = Number(await frame());
    await expect.poll(frame, { intervals: [20] }).toBeGreaterThanOrEqual(f0 + n);
  };
  const visit = async (col: number, row: number) => {
    await teleport(page, -264 + col * 48 + 24, -264 + row * 48 + 24);
    await settle();
    // Draw each tile before moving on, so the first lap warms everything it shows. On CI's software
    // GPU a tile could otherwise be left before its first frame, and its textures counted in lap two
    // as growth (B60: 18 → 21 textures, a lap with no leak).
    await frames(1);
  };
  /** A serpentine lap over every tile; returns the tiles Rook stood in. */
  const lap = async () => {
    const seen = new Set<string>();
    for (let row = 0; row < 12; row++)
      for (let i = 0; i < 12; i++) {
        await visit(row % 2 ? 11 - i : i, row);
        const s = await stats(page);
        seen.add(String(s.debug['world.tile']));
        expect(Number(s.debug['world.loaded'])).toBeLessThanOrEqual(9);
      }
    await visit(0, 0);
    await frames(6);
    return seen;
  };
  // The first lap warms what's built once and kept (water surfaces and the bridge as they come near,
  // shared materials); the second must add nothing: the same ring loaded, the same GPU memory.
  expect((await lap()).size).toBe(144);
  const before = await stats(page);
  await lap();
  const after = await stats(page);
  expect(after.debug['world.inline']).toBe(0); // every tile came from the worker
  expect(Number(after.debug['world.loads'])).toBeGreaterThan(288);
  // A leaked tile would add dozens of geometries, and a lap visits 144: hundreds. The count itself
  // wobbles on a software GPU (it counts what the last frames drew): B54 measured lap-to-lap growth
  // of 4–35 on main and on its branch alike (and a start between 98 and 148), so the slack is 48.
  expect(Number(after.debug['render.geometries'])).toBeLessThanOrEqual(Number(before.debug['render.geometries']) + 48);
  expect(Number(after.debug['render.textures'])).toBeLessThanOrEqual(Number(before.debug['render.textures']) + 2);
  expect(errors).toEqual([]);
});

/** The dev map editor (B31): paint a kit, see the content checks, export the map file. */
test('map editor: paints a kit and exports a map that passes the content checks', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?editor=1');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  await expect(page.locator('#map-editor')).toBeVisible();
  await expect(page.getByText('Content checks: OK')).toBeVisible();
  type Editor = { paint: (c: number, r: number, k: string) => boolean; kitAt: (c: number, r: number) => string; json: () => string };
  expect(await page.evaluate(() => (window as unknown as { __mapEditor: Editor }).__mapEditor.paint(0, 0, 'quarry'))).toBe(true);
  expect(await page.evaluate(() => (window as unknown as { __mapEditor: Editor }).__mapEditor.kitAt(0, 0))).toBe('quarry');
  // Clicking a hand-placed tile (the street) leaves it alone.
  const box = (await page.locator('#map-editor canvas').boundingBox()) ?? { x: 0, y: 0 };
  await page.mouse.click(box.x + 5.5 * 48, box.y + 5.5 * 48);
  expect(await page.evaluate(() => (window as unknown as { __mapEditor: Editor }).__mapEditor.kitAt(5, 5))).toBe('street');
  // Right-click a tile: its kit's template, with props to place.
  await page.mouse.click(box.x + 2.5 * 48, box.y + 6.5 * 48, { button: 'right' });
  await expect(page.getByText(/^Kit "town": \d+ props$/)).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export map JSON' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('pinewood.json');
  const json = await page.evaluate(() => (window as unknown as { __mapEditor: Editor }).__mapEditor.json());
  expect((JSON.parse(json) as { layout: string[] }[])[0]?.layout[0]?.[0]).toBe('Q');
  expect(errors).toEqual([]);
});

/**
 * The map (B32): M opens the Map tab with the fog of war; walking reveals tiles; a pin's card sets
 * the waypoint, which the minimap then points to; seen tiles and the waypoint survive a save and reload.
 */
test('map: fog reveals as Rook walks, a waypoint set from a pin, both kept across a reload', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies,-audio');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible({ timeout: 60_000 });
  const debug = async (k: string) => String((await stats(page)).debug[k]);
  // Home's tile and its eight neighbours (columns 5–7) are known from the start.
  await expect.poll(() => debug('map.explored')).toBe('9');
  await expect(page.locator('#ui .ll-minimap canvas')).toBeVisible();
  // Walk (teleport) west to the street's west end: that tile and Millbrook's first (12 m away) reveal.
  await teleport(page, -60, 0);
  await expect.poll(() => debug('map.explored')).toBe('11');
  const seen = await debug('map.explored');
  await page.keyboard.press('KeyM');
  await expect(page.getByRole('tab', { name: 'Map' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('map-explored')).toHaveText(`${seen} / 144`);
  // Tap the Home pin (it's where the map's projection puts it): its card sets the waypoint.
  const canvas = page.getByTestId('map-canvas');
  const box = (await canvas.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  // The map opens centred on Rook at 2 px/m, north up: home is 90 m east of him.
  await page.mouse.click(box.x + box.width / 2 + 90 * 2, box.y + box.height / 2);
  const card = page.locator('.ll-map-card');
  await expect(card.getByRole('heading')).toHaveText('Home');
  await expect(card).toContainText('90 m E');
  await card.getByRole('button', { name: 'Set waypoint' }).click();
  await expect.poll(() => debug('map.waypoint')).toBe('30,0');
  await expect(card.getByRole('button', { name: 'Clear waypoint' })).toBeVisible();
  // Back in the game the minimap names it.
  await page.keyboard.press('KeyM');
  await expect(page.locator('#ui .ll-minimap span')).toHaveText('Waypoint 90 m E');
  // Save, reload: the same tiles seen, the same waypoint.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Save', exact: true }).click({ timeout: 20_000 });
  await page.locator('.ll-save').getByRole('button', { name: 'Save now' }).click();
  await expect(page.locator('.ll-save')).toContainText(/Saved on day 1/);
  await page.reload();
  await expect(page.locator('#ui .ll-vitals')).toBeVisible({ timeout: 60_000 });
  await page.waitForFunction(() => '__lastLight' in window);
  await expect.poll(() => debug('map.explored')).toBe(seen);
  await expect.poll(() => debug('map.waypoint')).toBe('30,0');
});
