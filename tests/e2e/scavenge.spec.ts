import { expect, test, type Page } from '@playwright/test';
import { stats, ticks } from '../support/mobile';

/** Scavenging on desktop (B14): hold E at a lootable; tools gate what can be opened or gathered. */

const debug = async (page: Page, key: string) => (await stats(page)).debug[key];
type Hook = { __lastLight: { teleport(x: number, z: number): void } };
const teleport = (page: Page, x: number, z: number) =>
  page.evaluate((p) => (window as unknown as Hook).__lastLight.teleport(p.x, p.z), { x, z });
const prompt = (page: Page) => page.locator('#ui .ll-prompt');

test('hold E: pry the crate open (a fire axe inside), chop a tree with it; no pickaxe, no mining', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
  await ticks(page, 3);

  await teleport(page, 9, -4.6); // the crates by the ruined house
  await expect(prompt(page)).toContainText('Pry crate');
  await expect(prompt(page)).toContainText('Hold');
  const before = Number(String(await debug(page, 'inventory.backpack')).split('/')[0]);
  await page.keyboard.down('KeyE');
  await expect(page.locator('#ui .ll-progress')).toBeVisible(); // fills while held
  await expect(page.locator('#ui .ll-feed')).toContainText('Fire axe', { timeout: 10_000 });
  await page.keyboard.up('KeyE');
  expect(Number(String(await debug(page, 'inventory.backpack')).split('/')[0])).toBeGreaterThan(before);
  await expect.poll(() => debug(page, 'scavenge.spent')).toBe(1);

  await teleport(page, -1, 10); // a rock: needs a pickaxe
  await expect(prompt(page)).toContainText('Mine rock');
  await expect(prompt(page)).toContainText('Needs a pickaxe');

  await teleport(page, -17, -18.6); // a tree: the fire axe from the crate counts
  await expect(prompt(page)).toContainText('Chop tree');
  await page.keyboard.down('KeyE');
  await expect(page.locator('#ui .ll-feed')).toContainText('Logs', { timeout: 10_000 });
  await page.keyboard.up('KeyE');
});
