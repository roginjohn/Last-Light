import { expect, test } from '@playwright/test';

test('boots, renders the scene and shows the build label', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#build')).toContainText('Last Light · B01');

  // The canvas must contain rendered pixels (not a blank clear color).
  await page.waitForTimeout(500);
  const distinctColors = await page.evaluate(() => {
    const c = document.getElementById('game') as HTMLCanvasElement;
    const gl = c.getContext('webgl2');
    if (!gl) return 0;
    const px = new Uint8Array(4 * 64 * 64);
    gl.readPixels(Math.floor(c.width / 2) - 32, Math.floor(c.height / 2) - 32, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const seen = new Set<number>();
    for (let i = 0; i < px.length; i += 4) seen.add(((px[i] ?? 0) << 16) | ((px[i + 1] ?? 0) << 8) | (px[i + 2] ?? 0));
    return seen.size;
  });
  expect(distinctColors).toBeGreaterThan(5);
  expect(errors).toEqual([]);
});
