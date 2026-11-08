import { expect, test } from '@playwright/test';
import { PERF_BUDGETS, type QualityTier } from '../../src/render/quality';

/**
 * Per-tier countable budgets (BUILD_PLAN.md §7.4). CI's software GPU can't measure real fps, so this
 * enforces draw calls and triangles for the playable scene; real fps is checked on devices at gates.
 */
/**
 * Draw calls and triangles depend on what's in view, not on resolution, so perf scenes render at a
 * small 16:9 viewport: the same objects at a quarter of the pixels. CI renders on a software GPU,
 * where full-size High frames (shadows + AO) take seconds.
 */
const VIEWPORT = { width: 640, height: 360 };

for (const tier of ['mobile', 'low', 'medium', 'high'] as QualityTier[]) {
  test(`stays within ${tier} budgets`, async ({ page }) => {
    await page.setViewportSize(VIEWPORT);
    await page.goto(`/?debug=1&seed=7&quality=${tier}`);
    await page.waitForFunction(
      () => ((window as unknown as { __lastLight?: { stats: () => { tick: number } } }).__lastLight?.stats().tick ?? 0) > 10,
    );
    await page.waitForTimeout(500);
    const s = await page.evaluate(() =>
      (window as unknown as { __lastLight: { stats: () => { drawCalls: number; triangles: number; tier: string } } }).__lastLight.stats(),
    );
    expect(s.tier).toBe(tier);
    console.info(`${tier}: ${s.drawCalls} draws, ${s.triangles} triangles`);
    expect(s.drawCalls).toBeLessThanOrEqual(PERF_BUDGETS[tier].drawCalls);
    expect(s.triangles).toBeLessThanOrEqual(PERF_BUDGETS[tier].triangles);
  });
}
