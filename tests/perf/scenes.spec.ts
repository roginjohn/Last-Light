import { expect, test, type Page } from '@playwright/test';
import { PERF_BUDGETS, type QualityTier } from '../../src/render/quality';

/**
 * The heavy scenes against every tier's budgets (B58, docs/PERFORMANCE.md). `budgets.spec.ts` checks
 * the opening day and `crowd.spec.ts` the 300-zombie stress scene; these are the worst moments of a
 * real game: a Big Night's horde at home (night 7) and a night in Harbor City, the denser map.
 * Draws, triangles, the sim's time per tick and the heap are checked; real fps is for devices.
 */
type Stats = {
  tick: number;
  frame: number;
  tier: string;
  drawCalls: number;
  triangles: number;
  simMsPerTick: number;
  entities: number;
};
const stats = (page: Page) => page.evaluate(() => (window as unknown as { __lastLight: { stats: () => Stats } }).__lastLight.stats());

/** Small, as the other perf scenes: what's drawn depends on the view, not the pixels (CI's GPU is software). */
const VIEWPORT = { width: 640, height: 360 };

const SCENES = [
  { name: 'Big Night at home', url: '?time=night&day=7', minEntities: 12 },
  { name: 'a Harbor City night', url: '?map=harbor&time=night&day=7', minEntities: 10 },
];

for (const scene of SCENES)
  for (const tier of ['low', 'mobile', 'medium', 'high'] as QualityTier[]) {
    test(`${scene.name} stays within ${tier} budgets`, async ({ page }) => {
      test.setTimeout(300_000); // a software GPU: High takes a second or more per frame
      await page.setViewportSize(VIEWPORT);
      await page.goto(`/${scene.url}&debug=1&seed=7&quality=${tier}&flags=-audio`);
      await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 120_000 });
      await page
        .getByRole('button', { name: 'Start' })
        .click({ timeout: 5_000 })
        .catch(() => {});
      await page.waitForFunction(
        () => ((window as unknown as { __lastLight?: { stats: () => Stats } }).__lastLight?.stats().tick ?? 0) > 5,
        null,
        {
          timeout: 120_000,
        },
      );
      // The night's first waves arrive (a day scene has 6 entities): wait until the horde is out, in game time.
      await expect.poll(async () => (await stats(page)).entities, { timeout: 240_000 }).toBeGreaterThanOrEqual(scene.minEntities);
      const f0 = (await stats(page)).frame;
      await expect.poll(async () => (await stats(page)).frame, { timeout: 60_000 }).toBeGreaterThan(f0 + 3);

      const s = await stats(page);
      const heapMB = await page.evaluate(
        () => ((performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0) / 2 ** 20,
      );
      const b = PERF_BUDGETS[tier];
      console.info(
        `${scene.name} ${tier}: ${s.drawCalls} draws, ${s.triangles} triangles, ${s.entities} entities, sim ${s.simMsPerTick.toFixed(3)} ms/tick, heap ${heapMB.toFixed(0)} MB`,
      );
      expect(s.tier).toBe(tier);
      expect(s.drawCalls).toBeLessThanOrEqual(b.drawCalls);
      expect(s.triangles).toBeLessThanOrEqual(b.triangles);
      expect(s.simMsPerTick).toBeLessThan(b.simMsPerTick);
      expect(heapMB).toBeLessThan(b.heapMB);
    });
  }
