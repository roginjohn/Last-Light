import { inflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { stats } from '../support/mobile';

/**
 * The iPhone flicker (audit, ADR 0066). Resizing a WebGL canvas clears it, and a cleared canvas that
 * reaches the screen is a black frame: on iOS Safari for nearly every resize, in Chromium whenever the
 * resize lands after the frame's draw. Dynamic resolution used to resize the canvas after the draw at
 * every scale step, and every layout event resized it twice. These run on the phone projects,
 * including WebKit with the iPhone 17 Pro Max profile.
 */

type Hook = { __lastLight: { renderScale(s: number | null): void; stats(): { frame: number } } };
const renderScale = (page: Page, s: number | null) => page.evaluate((v) => (window as unknown as Hook).__lastLight.renderScale(v), s);
const frame = () => (window as unknown as Hook).__lastLight.stats().frame;
/** Waits for `n` more drawn frames. */
async function frames(page: Page, n: number): Promise<void> {
  const f0 = await page.evaluate(frame);
  await page.waitForFunction((t) => (window as unknown as Hook).__lastLight.stats().frame >= t, f0 + n, { timeout: 60_000 });
}
const resizes = async (page: Page) => Number((await stats(page)).debug['render.canvasResizes']);
const canvasSize = (page: Page) =>
  page.evaluate(() => {
    const c = document.getElementById('game') as HTMLCanvasElement;
    return `${c.width}x${c.height}`;
  });

/** The screen's colour at one point (a PNG of one pixel, decoded here). */
async function pixel(page: Page, x: number, y: number): Promise<[number, number, number]> {
  const png = await page.screenshot({ clip: { x, y, width: 1, height: 1 } });
  const idat: Buffer[] = [];
  for (let o = 8; o < png.length;) {
    const len = png.readUInt32BE(o);
    if (png.toString('ascii', o + 4, o + 8) === 'IDAT') idat.push(png.subarray(o + 8, o + 8 + len));
    o += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)); // one row: filter byte, then the pixel
  return [raw[1] ?? 0, raw[2] ?? 0, raw[3] ?? 0];
}

test.beforeEach(async ({ page }) => {
  await page.goto('/?debug=1&seed=7&quality=mobile&time=day&flags=-zombies,-audio');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  await frames(page, 5);
  await page.evaluate(() => document.getElementById('debug-overlay')?.remove());
});

test('a render-scale change never resizes or clears the canvas', async ({ page }) => {
  test.setTimeout(180_000);
  const size = await canvasSize(page);
  const before = await resizes(page);
  const vp = page.viewportSize() ?? { width: 800, height: 400 };
  for (const s of [0.7, 0.85, 0.6, 1, 0.75]) {
    await renderScale(page, s);
    await frames(page, 3);
    expect(await canvasSize(page)).toBe(size);
    // The picture is on screen at every step (the sky and ground: never the cleared buffer's black).
    const [r, g, b] = await pixel(page, Math.floor(vp.width / 2), Math.floor(vp.height / 3));
    expect(r + g + b, `scale ${s}`).toBeGreaterThan(30);
  }
  expect(await resizes(page)).toBe(before);
  await expect.poll(async () => (await stats(page)).debug['render.scaled'], { timeout: 15_000 }).toBe(true); // drawn smaller, offscreen
  await renderScale(page, 1);
  await frames(page, 3);
  expect((await stats(page)).debug['render.scaled']).toBe(false); // full size: straight to the canvas again
});

test('layout events resize the canvas only when its size changes, once', async ({ page }) => {
  test.setTimeout(180_000);
  const before = await resizes(page);
  // Safari fires these for its toolbars, the keyboard and rotation, often with no size change.
  await page.evaluate(() => {
    for (let i = 0; i < 5; i++) window.dispatchEvent(new Event('resize'));
    window.visualViewport?.dispatchEvent(new Event('resize'));
  });
  await frames(page, 5);
  expect(await resizes(page)).toBe(before);

  const vp = page.viewportSize() ?? { width: 800, height: 400 };
  await page.setViewportSize({ width: vp.width, height: vp.height - 40 }); // the toolbar showing
  await frames(page, 5);
  const after = await resizes(page);
  expect(after - before).toBeGreaterThanOrEqual(1);
  expect(after - before).toBeLessThanOrEqual(2); // was 4 per change: two listeners, two writes each
  await expect.poll(() => canvasSize(page)).not.toBe('0x0');
});
