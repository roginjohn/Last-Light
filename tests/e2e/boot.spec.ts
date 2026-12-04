import { CURRENT_BATCH } from '../../src/core/batch';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const readContent = <T>(file: string): T => JSON.parse(readFileSync(new URL(`../../src/content/${file}`, import.meta.url), 'utf8')) as T;
/** Size of the "street-demo" spawn group, read from the content data the game ships. */
const DEMO_ZOMBIES =
  readContent<{ id: string; members: unknown[] }[]>('spawns/test-scenes.json').find((g) => g.id === 'street-demo')?.members.length ?? 0;
const WALK_SPEED = readContent<{ walkSpeed: number }>('balance/player.json').walkSpeed;

type Stats = {
  tick: number;
  paused: boolean;
  entities: number;
  focus: { x: number; z: number };
  features: string[];
  camera: { mode: string; distance: number };
  visuals: { live: number; created: number; free: number; instances: number; instancesVisible: number };
  debug: Record<string, number | string | boolean>;
};
/** Debug-hook stats; waits for the lazily loaded debug overlay to attach `window.__lastLight` first. */
async function stats(page: Page): Promise<Stats> {
  await page.waitForFunction(() => '__lastLight' in window);
  return page.evaluate(() => (window as unknown as { __lastLight: { stats: () => Stats } }).__lastLight.stats());
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}

test('boots, renders the scene and shows the build label', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#build')).toContainText(`Last Light · ${CURRENT_BATCH}`);

  await page.waitForTimeout(500);
  // Decode a real screenshot (the renderer doesn't keep its drawing buffer, which is faster).
  const png = (await page.screenshot({ clip: { x: 400, y: 200, width: 400, height: 300 } })).toString('base64');
  const distinctColors = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d');
    if (!ctx) return 0;
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set<number>();
    for (let i = 0; i < px.length; i += 16) seen.add(((px[i] ?? 0) << 16) | ((px[i + 1] ?? 0) << 8) | (px[i + 2] ?? 0));
    return seen.size;
  }, png);
  expect(distinctColors).toBeGreaterThan(5);
  expect(errors).toEqual([]);
});

test('debug overlay, pause and movement work', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/?debug=1&seed=7');
  await expect(page.locator('#debug-overlay')).toContainText('fps');
  await expect.poll(async () => (await stats(page)).tick).toBeGreaterThan(5);
  const s0 = await stats(page);
  expect(s0.features).toContain('player');
  expect(s0.entities).toBe(1 + DEMO_ZOMBIES);

  // Pause stops the simulation; resume restarts it.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Quick settings' })).toBeVisible();
  const pausedAt = (await stats(page)).tick;
  await page.waitForTimeout(600);
  expect((await stats(page)).tick).toBe(pausedAt);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Quick settings' })).toBeHidden();
  await expect.poll(async () => (await stats(page)).tick).toBeGreaterThan(pausedAt);

  // Holding D moves Rook toward screen-right: world direction (+x, -z) for the 45° camera.
  // Measured in sim ticks, not wall time: a slow CI GPU runs fewer ticks per second (stalls are capped).
  // From the open road east of home: the yard's north-east corner holds the safehouse (B51).
  await page.evaluate(() => (window as unknown as { __lastLight: { teleport(x: number, z: number): void } }).__lastLight.teleport(40, 1));
  await expect.poll(async () => Math.round((await stats(page)).focus.x)).toBe(40);
  await page.waitForTimeout(500); // the camera settles
  const s1 = await stats(page);
  await page.keyboard.down('KeyD');
  await expect.poll(async () => (await stats(page)).tick, { timeout: 20_000 }).toBeGreaterThan(s1.tick + 30);
  await page.keyboard.up('KeyD');
  const s2 = await stats(page);
  const alongRight = (s2.focus.x - s1.focus.x - (s2.focus.z - s1.focus.z)) / Math.SQRT2;
  const expected = WALK_SPEED * (s2.tick - s1.tick) * 0.05; // 20 Hz ticks
  expect(alongRight).toBeGreaterThan(expected * 0.6); // allows for the frame or two before input lands
  expect(alongRight).toBeLessThan(expected * 1.1);
  expect(errors).toEqual([]);
});

test('camera: V toggles orthographic, wheel zooms, F4 shake is safe', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/?debug=1&seed=3');
  await expect.poll(async () => (await stats(page)).tick).toBeGreaterThan(3);
  expect((await stats(page)).camera.mode).toBe('perspective');
  await page.keyboard.press('KeyV');
  await expect.poll(async () => (await stats(page)).camera.mode).toBe('orthographic');
  await page.keyboard.press('KeyV');
  await expect.poll(async () => (await stats(page)).camera.mode).toBe('perspective');
  const d0 = (await stats(page)).camera.distance;
  await page.mouse.move(640, 360);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 120);
  // On a busy runner wheel events can share a frame, so only the direction of the zoom is checked.
  await expect.poll(async () => (await stats(page)).camera.distance, { timeout: 10_000 }).toBeGreaterThan(d0 + 1);
  await page.keyboard.press('F4');
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});

test('feature flags can switch a feature off from the URL', async ({ page }) => {
  await page.goto('/?debug=1&flags=-player,-zombies');
  await expect(page.locator('#debug-overlay')).toContainText('features');
  const s = await stats(page);
  expect(s.features).not.toContain('player');
  expect(s.features).not.toContain('zombies');
  expect(s.entities).toBe(0);
});

test('zombies are spawned from content data and drawn as instanced crowds', async ({ page }) => {
  await page.goto('/?debug=1&flags=-player');
  await page.waitForFunction(
    () => ((window as unknown as { __lastLight?: { stats: () => { tick: number } } }).__lastLight?.stats().tick ?? 0) > 5,
  );
  const s = await stats(page);
  expect(s.features).toContain('zombies');
  expect(s.entities).toBe(DEMO_ZOMBIES);
  expect(s.visuals.live).toBe(DEMO_ZOMBIES);
  expect(s.visuals.instances).toBe(DEMO_ZOMBIES);
  expect(s.visuals.created).toBe(0); // no per-zombie meshes: all instanced
});

test('benchmark measures the 300-zombie scene and reports a result', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/?bench=1&quality=low');
  await expect(page.locator('#benchmark')).toHaveAttribute('data-done', 'true', { timeout: 40_000 });
  const text = await page.locator('#benchmark textarea').inputValue();
  expect(text).toContain('tier low · target 30 fps');
  expect(text).toMatch(/avg \d+\.\d fps · 1% low \d+\.\d fps/);
  expect(text).toContain('300 zombies');
});

test('Rook: sprint, dodge (spends stamina) and crouch; the street has colliders', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/?debug=1&seed=5&flags=-zombies');
  await expect.poll(async () => (await stats(page)).tick).toBeGreaterThan(3);
  expect((await stats(page)).debug['world.colliders']).toBeGreaterThan(30);
  const state = async () => (await stats(page)).debug['player.state'];

  await page.keyboard.down('KeyS');
  await page.keyboard.down('ShiftLeft');
  await expect.poll(state, { timeout: 20_000 }).toBe('sprint');
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.up('KeyS');
  await expect.poll(state, { timeout: 20_000 }).toBe('idle');

  const before = Number((await stats(page)).debug['player.stamina']);
  await page.keyboard.press('Space');
  await expect.poll(async () => Number((await stats(page)).debug['player.stamina']), { timeout: 20_000 }).toBeLessThan(before - 15);

  await page.keyboard.press('KeyC');
  await expect.poll(state, { timeout: 20_000 }).toBe('crouch');
  await page.keyboard.press('KeyC');
  await expect.poll(state, { timeout: 20_000 }).toBe('idle');
  expect(errors).toEqual([]);
});
