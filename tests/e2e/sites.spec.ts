import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; debug: Record<string, number | string | boolean> };
type Api = { stats(): Stats; siteGo(site: string, point?: string): void };
const api = (page: Page) => page.evaluate(() => '__lastLight' in window);
const debug = async (page: Page, key: string) =>
  (await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats())).debug[key];
const go = (page: Page, site: string, point?: string) =>
  page.evaluate(([s, p]) => (window as unknown as { __lastLight: Api }).__lastLight.siteGo(s ?? '', p), [site, point] as const);

/** Holds E until `key` reads `want` (the hold finishes), then lets go. Holds are game time, which runs slower than real time under load. */
async function holdUntil(page: Page, key: string, want: number | boolean) {
  await page.keyboard.down('KeyE');
  await expect.poll(() => debug(page, key), { timeout: 45_000 }).toBe(want);
  await page.keyboard.up('KeyE');
}

/**
 * Signature sites (B48): the Millbrook police station's lock-and-key route in the real game. Rook
 * searches records for the cell keys (the teach room's hint shows), unlocks the cells door with
 * them, takes the armory key from the sergeant's desk, unlocks the armory and opens its lockers.
 */
test('sites: the police station from records to the armory', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&time=day&flags=-zombies,-audio');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await expect.poll(() => api(page)).toBe(true);
  await expect.poll(() => debug(page, 'sites.police-station.used'), { timeout: 20_000 }).toBe(0); // the sites loaded
  const prompt = page.locator('#ui .ll-prompt');
  const feed = page.locator('#ui .ll-feed');

  // Records (the teach room): its hint, and the cell keys in the cabinet.
  await go(page, 'police-station', 'records-cabinet');
  await expect.poll(() => debug(page, 'sites.room'), { timeout: 10_000 }).toBe('records');
  await expect(feed).toContainText('A Screamer, on its own', { timeout: 10_000 });
  await expect(prompt).toContainText('Search records cabinet', { timeout: 10_000 });
  await holdUntil(page, 'sites.police-station.used', 1);
  await expect(feed).toContainText('Found cell keys', { timeout: 10_000 });

  // The cells door, from the hallway: it opens with the keys.
  await go(page, 'police-station', 'door:4');
  await expect(prompt).toContainText('Unlock the cells door with the cell keys', { timeout: 10_000 });
  await holdUntil(page, 'sites.police-station.opened', 1);
  await expect(feed).toContainText('The cells door opens', { timeout: 10_000 });

  // The sergeant's desk in the cells: the armory key. The armory door, without and then with it.
  await go(page, 'police-station', 'sergeant-desk');
  await holdUntil(page, 'sites.police-station.used', 2);
  await go(page, 'police-station', 'door:5');
  await holdUntil(page, 'sites.police-station.opened', 2);

  // The armory lockers: the site is done, and the roof is cut away over Rook inside.
  await go(page, 'police-station', 'armory-lockers');
  await expect(prompt).toContainText('Open the armory lockers', { timeout: 10_000 });
  await holdUntil(page, 'sites.police-station.done', true);
  await expect(feed).toContainText('Millbrook police station: done', { timeout: 10_000 });
  await page.screenshot({ path: test.info().outputPath('police-armory.png') });
  expect(errors).toEqual([]);
});
