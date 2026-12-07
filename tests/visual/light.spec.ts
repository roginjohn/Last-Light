import { expect, test, type Page } from '@playwright/test';

/**
 * Light and atmosphere (B66). Goldens of the look-dev street on Medium at four times of day in three
 * weathers (light, grade, mist, particles and sway frozen at a fixed moment), the midnight contrast
 * check, and reduced flashing in the game. If the look changes on purpose, re-approve with
 * `npx playwright test tests/visual/light.spec.ts --update-snapshots` and say why in the PR.
 */
const HOURS: [number, string][] = [
  [0, 'midnight'],
  [20.1, 'night1-2006'],
  [5.6, 'dawn'],
  [12, 'noon'],
];
const WEATHERS = ['clear', 'fog', 'rain'];

for (const [hour, label] of HOURS) {
  test(`light golden: ${label} (${WEATHERS.join(', ')})`, async ({ page }) => {
    test.setTimeout(180_000); // three Medium frames on CI's software GPU
    await page.setViewportSize({ width: 640, height: 360 });
    for (const weather of WEATHERS) {
      await page.goto(`/?lookdev=1&quality=medium&hour=${hour}&weather=${weather}`);
      await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
      await page.waitForTimeout(200);
      await expect(page).toHaveScreenshot(`light-${label}-${weather}.png`, { mask: [page.locator('#build')], timeout: 30_000 });
    }
  });
}

type Contrast = { ratio: number; pixels: number; object: number; behind: number } | null;
const contrast = (page: Page, name: string) =>
  page.evaluate((n) => (window as unknown as { __lookdev: { contrast(n: string): Contrast } }).__lookdev.contrast(n), name);

/** The B66 done-when: at midnight with no flashlight, Rook, the fence and a zombie within 10 m stand out. */
for (const tier of ['low', 'medium'] as const) {
  test(`midnight without a flashlight: Rook, the fence and a near zombie stand out (${tier})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 960, height: 540 });
    await page.goto(`/?lookdev=1&quality=${tier}&hour=0&contrast=1`);
    await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
    for (const name of ['rook', 'fence-near', 'zombie-near']) {
      const c = await contrast(page, name);
      expect(c?.pixels ?? 0, `${name} is on screen`).toBeGreaterThan(200);
      expect(c?.ratio ?? 0, `${name} contrast ${JSON.stringify(c)}`).toBeGreaterThanOrEqual(2);
    }
  });
}

type Api = { stats(): { debug: Record<string, unknown> }; holdLight(h: number | null, w?: string): void };
const atmosphere = async (page: Page) =>
  JSON.parse(
    String(await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats().debug['look.atmosphere'])),
  ) as {
    motes: string;
    pulse: number;
  } | null;

/** Fireflies pulse at night, and hold steady with reduced flashing on (B56 setting). */
for (const reduce of [false, true]) {
  test(`night fireflies ${reduce ? 'hold steady with reduced flashing' : 'pulse'}`, async ({ page }) => {
    await page.addInitScript((r) => {
      localStorage.setItem('last-light.settings', JSON.stringify({ contentWarningSeen: true, reduceFlashing: r }));
    }, reduce);
    await page.goto('/?debug=1&seed=7&quality=medium&day=3&time=night&flags=-zombies,-audio');
    await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
    await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.holdLight(0, 'clear'));
    await expect.poll(async () => (await atmosphere(page))?.motes, { timeout: 20_000 }).toBe('fireflies');
    const a = await atmosphere(page);
    if (reduce) expect(a?.pulse).toBe(0);
    else expect(a?.pulse ?? 0).toBeGreaterThan(0);
  });
}
