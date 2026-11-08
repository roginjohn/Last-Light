import { expect, test, type Page } from '@playwright/test';
import { PERF_BUDGETS, type QualityTier } from '../../src/render/quality';

type Stats = {
  tick: number;
  frame: number;
  tier: string;
  drawCalls: number;
  triangles: number;
  simMsPerTick: number;
  entities: number;
  camera: { distance: number };
  visuals: { instances: number; instancesVisible: number };
};
/** Debug-hook stats; waits for the lazily loaded debug overlay to attach `window.__lastLight` first. */
async function stats(page: Page): Promise<Stats> {
  await page.waitForFunction(() => '__lastLight' in window);
  return page.evaluate(() => (window as unknown as { __lastLight: { stats: () => Stats } }).__lastLight.stats());
}

/**
 * The B05 perf scene: 300 instanced, animated zombies ("crowd-300") around Rook, checked at the
 * worst case (camera zoomed fully out, most of the horde on screen) against every countable
 * budget in BUILD_PLAN.md §7.4. Real fps is for your devices (`?bench=1`).
 */
/**
 * Draw calls and triangles depend on what's in view, not on resolution, so perf scenes render at a
 * small 16:9 viewport: the same objects at a quarter of the pixels. CI renders on a software GPU,
 * where full-size High frames (shadows + AO) take seconds.
 */
const VIEWPORT = { width: 640, height: 360 };

for (const tier of ['mobile', 'low', 'medium', 'high'] as QualityTier[]) {
  test(`300-zombie crowd stays within ${tier} budgets`, async ({ page }) => {
    test.setTimeout(240_000); // CI renders on a software GPU: High can take seconds per frame
    await page.setViewportSize(VIEWPORT);
    await page.goto(`/?debug=1&seed=7&quality=${tier}&spawns=crowd-300`);
    await page.waitForFunction(
      () => ((window as unknown as { __lastLight?: { stats: () => { tick: number } } }).__lastLight?.stats().tick ?? 0) > 10,
    );
    await page.mouse.move(VIEWPORT.width / 2, VIEWPORT.height / 2);
    for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 400);
    await expect.poll(async () => (await stats(page)).camera.distance, { timeout: 120_000 }).toBeGreaterThan(33);
    // Draws and triangles describe the last rendered frame: a few frames at full zoom-out are enough.
    const f0 = (await stats(page)).frame;
    await expect.poll(async () => (await stats(page)).frame, { timeout: 120_000 }).toBeGreaterThan(f0 + 3);

    const s = await stats(page);
    const heapMB = await page.evaluate(
      () => ((performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0) / 2 ** 20,
    );
    const b = PERF_BUDGETS[tier];
    console.info(
      `${tier} crowd: ${s.drawCalls} draws, ${s.triangles} triangles, ${s.visuals.instancesVisible}/${s.visuals.instances} zombies drawn, sim ${s.simMsPerTick.toFixed(3)} ms/tick, heap ${heapMB.toFixed(0)} MB`,
    );
    expect(s.tier).toBe(tier);
    expect(s.entities).toBe(301);
    expect(s.visuals.instances).toBe(300);
    expect(s.visuals.instancesVisible).toBeGreaterThan(150);
    expect(s.drawCalls).toBeLessThanOrEqual(b.drawCalls);
    expect(s.triangles).toBeLessThanOrEqual(b.triangles);
    expect(s.simMsPerTick).toBeLessThan(b.simMsPerTick);
    expect(heapMB).toBeLessThan(b.heapMB);
  });
}
