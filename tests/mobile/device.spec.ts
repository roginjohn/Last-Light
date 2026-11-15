import { expect, test, type Page } from '@playwright/test';
import { PERF_BUDGETS } from '../../src/render/quality';
import { stats, ticks } from '../support/mobile';

/**
 * Device checks from the mobile performance pass: what a phone actually draws on a busy night, the
 * top bar on small Android screens, and coming back from a lost graphics context (phones drop it
 * when the page sits in the background).
 */

type Hook = { __lastLight: { scoutJoin(): void } };
const scoutJoin = (page: Page) => page.evaluate(() => (window as unknown as Hook).__lastLight.scoutJoin());

test('a night at home with Scout stays within the phone tier’s draw budget', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'draw counts are the same on every engine; one is enough');
  await page.goto('/?debug=1&seed=7&quality=mobile&time=night&day=5');
  await ticks(page, 10);
  await scoutJoin(page);
  await expect.poll(async () => (await stats(page)).debug['scout.found'], { timeout: 15_000 }).toBe(true);
  await ticks(page, 20);
  const s = await stats(page);
  console.info(`phone night: ${s.drawCalls} draws, ${s.triangles} triangles`);
  // Rook and Scout are one skinned mesh each per kind of surface (they were ~80 draws between them).
  expect(s.drawCalls).toBeLessThanOrEqual(PERF_BUDGETS.mobile.drawCalls);
  expect(s.drawCalls).toBeLessThanOrEqual(90);
  expect(s.triangles).toBeLessThanOrEqual(PERF_BUDGETS.mobile.triangles);
});

// A small 360-wide Android phone, the iPhone 13 mini, and a large phone: five top buttons at night.
for (const [w, h] of [
  [640, 300],
  [712, 327],
  [926, 428],
] as const) {
  test(`the clock fits between the vitals and the top buttons at ${w}×${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/?debug=1&seed=7&quality=low&time=night&day=5');
    await ticks(page, 5);
    await scoutJoin(page);
    await expect(page.getByRole('button', { name: 'Scout: commands' })).toBeVisible();
    const box = (sel: string) =>
      page.evaluate((q) => {
        const r = document.querySelector(q)?.getBoundingClientRect();
        return { left: r?.left ?? NaN, right: r?.right ?? NaN };
      }, sel);
    const [clock, vitals, top] = await Promise.all([box('#ui .ll-night'), box('#ui .ll-vitals'), box('#ui .ll-top')]);
    expect(clock.left).toBeGreaterThanOrEqual(vitals.right);
    expect(clock.right).toBeLessThanOrEqual(top.left);
    await expect(page.locator('#ui .ll-night strong')).toContainText('Night 5'); // the title always shows
  });
}

test('the game comes back after the graphics context is lost and restored', async ({ page }) => {
  await page.goto('/?debug=1&seed=7&quality=low');
  await ticks(page, 10);
  const before = await stats(page);
  expect(before.drawCalls).toBeGreaterThan(0);
  const supported = await page.evaluate(() => {
    const gl = (document.getElementById('game') as HTMLCanvasElement).getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_lose_context');
    (window as unknown as { __lose: WEBGL_lose_context | null }).__lose = ext ?? null;
    ext?.loseContext();
    return !!ext;
  });
  test.skip(!supported, 'this engine can’t simulate a lost context');
  await expect.poll(async () => (await stats(page)).drawCalls, { timeout: 15_000 }).toBe(0);
  await page.evaluate(() => (window as unknown as { __lose: WEBGL_lose_context | null }).__lose?.restoreContext());
  await expect.poll(async () => (await stats(page)).drawCalls, { timeout: 30_000 }).toBeGreaterThan(before.drawCalls * 0.5);
  const tick = (await stats(page)).tick;
  await expect.poll(async () => (await stats(page)).tick, { timeout: 15_000 }).toBeGreaterThan(tick); // and the game runs on
});
