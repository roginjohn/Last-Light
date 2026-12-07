import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; focus: { x: number; z: number }; debug: Record<string, number | string | boolean> };
const stats = (page: Page): Promise<Stats> =>
  page.evaluate(() => (window as unknown as { __lastLight: { stats: () => Stats } }).__lastLight.stats());

/**
 * The home lot (B64): Rook walks out through the gate, down the driveway past the mailbox and the
 * van, and onto the main street. Nothing on the lot stops him, and he ends up on the tarmac.
 */
test('from the gate, down the driveway, onto the main street', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies&time=day');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  // Inside the walls, in line with the gate at (25, -1).
  await page.evaluate(() =>
    (window as unknown as { __lastLight: { teleport: (x: number, z: number) => void } }).__lastLight.teleport(27, -1),
  );
  await expect.poll(async () => (await stats(page)).debug['world.pending'], { timeout: 20_000 }).toBe(0);

  // A + W walks along -x at the default 45° camera.
  await page.keyboard.down('KeyA');
  await page.keyboard.down('KeyW');
  await expect.poll(async () => (await stats(page)).focus.x, { timeout: 90_000, intervals: [250] }).toBeLessThan(14);
  await page.keyboard.up('KeyA');
  await page.keyboard.up('KeyW');

  const s = await stats(page);
  expect(Math.abs(s.focus.z + 1)).toBeLessThan(1); // straight out: the gate, mailbox, shed and van are all clear of the line
  expect(String(s.debug['world.tile'])).toBe('street');
  expect(errors).toEqual([]);
});
