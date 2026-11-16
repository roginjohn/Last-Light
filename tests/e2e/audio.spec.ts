import { expect, test, type Page } from '@playwright/test';

type Stats = { debug: Record<string, number | string | boolean> };
type Api = { stats(): Stats };
const debug = async (page: Page, key: string) =>
  (await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats())).debug[key];

/**
 * Sound (B29): it starts on the first click; by day the birds and wind play; a swing plays an
 * effect; Settings has the Sound section with its sliders. (Headless browsers can't judge the mix:
 * that's for the gate.)
 */
test('audio: starts on the first click, day ambience, effects, the Sound settings', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&time=day&flags=-zombies');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await expect.poll(() => debug(page, 'audio.state'), { timeout: 15_000 }).toBeTruthy(); // the audio chunk loaded
  await page.mouse.click(640, 360); // the first click: sound starts (and Rook swings)
  await expect.poll(() => debug(page, 'audio.state'), { timeout: 10_000 }).toBe('running');
  await expect.poll(async () => String(await debug(page, 'audio.loops')), { timeout: 15_000 }).toContain('amb-day');
  // A swing (F) plays an effect once the effects have loaded (they load when sound starts).
  await expect
    .poll(
      async () => {
        await page.keyboard.press('f');
        return Number(await debug(page, 'audio.played'));
      },
      { timeout: 20_000, intervals: [700] },
    )
    .toBeGreaterThan(0);

  await page.keyboard.press('Escape');
  const sound = page.getByRole('heading', { name: 'Sound' });
  await expect(sound).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('slider', { name: 'Master volume' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Mute in the background' })).toBeVisible();
  expect(errors).toEqual([]);
});
