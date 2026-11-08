import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/** Size of the "street-demo" spawn group, read from the content data the game ships. */
const DEMO_ZOMBIES =
  (
    JSON.parse(readFileSync(new URL('../../src/content/spawns/test-scenes.json', import.meta.url), 'utf8')) as {
      id: string;
      members: unknown[];
    }[]
  ).find((g) => g.id === 'street-demo')?.members.length ?? 0;

type Stats = {
  tick: number;
  paused: boolean;
  entities: number;
  focus: { x: number; z: number };
  features: string[];
  camera: { mode: string; distance: number };
  visuals: { live: number; created: number; free: number };
};
const stats = (page: Page) => page.evaluate(() => (window as unknown as { __lastLight: { stats: () => Stats } }).__lastLight.stats());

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
  await expect(page.locator('#build')).toContainText('Last Light · B04');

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
  expect(s0.features).toContain('sandbox');
  expect(s0.entities).toBe(1 + DEMO_ZOMBIES);

  // Pause stops the simulation; resume restarts it.
  await page.keyboard.press('Escape');
  await expect(page.locator('#pause')).toBeVisible();
  const pausedAt = (await stats(page)).tick;
  await page.waitForTimeout(600);
  expect((await stats(page)).tick).toBe(pausedAt);
  await page.keyboard.press('Escape');
  await expect(page.locator('#pause')).toBeHidden();
  await expect.poll(async () => (await stats(page)).tick).toBeGreaterThan(pausedAt);

  // Holding D moves the probe toward screen-right: world direction (+x, -z) for the 45° camera.
  const before = (await stats(page)).focus;
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(1200);
  await page.keyboard.up('KeyD');
  const after = (await stats(page)).focus;
  const alongRight = (after.x - before.x - (after.z - before.z)) / Math.SQRT2;
  expect(alongRight).toBeGreaterThan(2.5);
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
  await expect.poll(async () => (await stats(page)).camera.distance).toBeGreaterThan(d0 + 3);
  await page.keyboard.press('F4');
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});

test('feature flags can switch a feature off from the URL', async ({ page }) => {
  await page.goto('/?debug=1&flags=-sandbox,-zombies');
  await expect(page.locator('#debug-overlay')).toContainText('features');
  const s = await stats(page);
  expect(s.features).not.toContain('sandbox');
  expect(s.features).not.toContain('zombies');
  expect(s.entities).toBe(0);
});

test('zombies are spawned from content data and drawn through pooled visuals', async ({ page }) => {
  await page.goto('/?debug=1&flags=-sandbox');
  await page.waitForFunction(
    () => ((window as unknown as { __lastLight?: { stats: () => { tick: number } } }).__lastLight?.stats().tick ?? 0) > 5,
  );
  const s = await stats(page);
  expect(s.features).toContain('zombies');
  expect(s.entities).toBe(DEMO_ZOMBIES);
  expect(s.visuals.live).toBe(DEMO_ZOMBIES);
  expect(s.visuals.created).toBe(DEMO_ZOMBIES);
});
