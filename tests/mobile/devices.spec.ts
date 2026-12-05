import { devices, expect, test, type Page } from '@playwright/test';
import { auditTargets, ticks } from '../support/mobile';

/**
 * Device lab in emulation (B55): iPads and Android tablets get the desktop layout by touch (size
 * class "tablet"), Android phones the phone layout. Each device's own viewport, pixel ratio and user
 * agent; iPads run on WebKit (Safari's engine), Android on Chromium. The HUD, every pause-menu page,
 * the inventory with an item picked, and the Journal (its set list and challenge tabs) pass the
 * hit-target audit. Real hardware is the device-lab pass in the B55 handoff.
 */

const IPADS = ['iPad Mini landscape', 'iPad (gen 11) landscape', 'iPad Pro 11 landscape'] as const;
const ANDROID_TABLETS = ['Galaxy Tab S9 landscape', 'Galaxy Z Fold 7 landscape'] as const;
const ANDROID_PHONES = ['Pixel 10 Pro XL landscape', 'Galaxy S24 landscape', 'Galaxy A55 landscape'] as const;

/** The device's context options, without the browser choice (the project picks the browser). */
function emulate(name: string) {
  const d = devices[name];
  if (!d) throw new Error(`no device ${name}`);
  const use: Partial<typeof d> = { ...d };
  delete use.defaultBrowserType;
  return use;
}

async function open(page: Page): Promise<void> {
  await page.goto('/?debug=1&seed=4&quality=low');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible({ timeout: 30_000 });
  await ticks(page, 3);
}

const size = (page: Page) => page.locator('#ui').getAttribute('data-size');

async function pausePages(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Pause menu' }).tap();
  await expect(page.getByRole('dialog', { name: /Quick settings|Touch controls|Help/ })).toBeVisible({ timeout: 20_000 });
  for (const p of ['Character', 'Settings', 'Touch controls', 'Help', 'Save']) {
    await page.getByRole('button', { name: p, exact: true }).tap();
    expect(await auditTargets(page), p).toEqual([]);
  }
  await page.getByRole('button', { name: 'Resume' }).tap();
  await expect(page.locator('#ui')).toHaveAttribute('data-menu', 'none', { timeout: 20_000 });
}

async function inventory(page: Page, check?: () => Promise<void>): Promise<void> {
  await page.getByRole('button', { name: 'Inventory', exact: true }).tap();
  await expect(page.locator('#ui')).toHaveAttribute('data-menu', 'inventory', { timeout: 20_000 });
  await page.locator('.ll-inv-slot:not(.empty)').first().tap(); // the details card, with its quickbar keys
  expect(await auditTargets(page), 'backpack').toEqual([]);
  await check?.();
  await page.getByRole('tab', { name: 'Journal' }).tap();
  await expect(page.locator('.ll-jr')).toBeVisible({ timeout: 20_000 });
  expect(await auditTargets(page), 'journal').toEqual([]);
}

for (const name of [...IPADS, ...ANDROID_TABLETS]) {
  test.describe(name, () => {
    test.use(emulate(name));

    test('tablet: desktop layout by touch; HUD, pause menu, inventory and journal pass the audit', async ({ page, browserName }) => {
      test.skip(browserName !== (name.startsWith('iPad') ? 'webkit' : 'chromium'), 'each device on its own engine');
      test.setTimeout(180_000);
      await open(page);
      expect(await size(page)).toBe('tablet');
      await expect(page.locator('#ui .ll-touch')).toBeVisible();
      expect(await auditTargets(page), 'hud').toEqual([]);
      await pausePages(page);
      // Never one long column: the backpack sits beside the gear (three columns, or two below 1000 px).
      await inventory(page, async () => {
        const [gear, bag] = await Promise.all([0, 1].map((i) => page.locator('.ll-inv-cols > section').nth(i).boundingBox()));
        expect(bag?.x ?? 0).toBeGreaterThanOrEqual((gear?.x ?? 0) + (gear?.width ?? 0));
      });
    });
  });
}

for (const name of ANDROID_PHONES) {
  test.describe(name, () => {
    test.use(emulate(name));

    test('Android phone: phone layout; HUD, pause menu, inventory and journal pass the audit', async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'Android runs Chrome');
      test.setTimeout(180_000);
      await open(page);
      expect(await size(page)).toBe('phone-landscape');
      expect(await auditTargets(page), 'hud').toEqual([]);
      await pausePages(page);
      await inventory(page);
    });
  });
}

test('the smallest iPhone (13 mini, 712×327): the Journal scrolls to its last set and the challenges', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 712, height: 327 });
  await open(page);
  await inventory(page);
  const last = page.locator('.ll-jr-list button').last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  const weekly = page.getByRole('tab', { name: 'Weekly' });
  await weekly.scrollIntoViewIfNeeded();
  await weekly.tap();
  await expect(weekly).toHaveAttribute('aria-selected', 'true');
});
