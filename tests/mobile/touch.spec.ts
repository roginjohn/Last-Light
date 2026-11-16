import { expect, test, type Page } from '@playwright/test';
import { auditTargets, centre, Fingers, stats, ticks, viewport } from '../support/mobile';

/**
 * Touch controls on a phone in landscape (M1, MOBILE_PLAN §4, §9). Multi-touch runs through the
 * DevTools protocol, so those tests are Chromium-only; WebKit checks single taps on the controls.
 */

async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/?debug=1&seed=4&quality=low${query}`);
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
  await expect(page.locator('#ui .ll-touch')).toBeVisible(); // a phone starts with the touch controls
  await ticks(page, 5);
}

const isChromium = (name: string) => name === 'chromium';

test('a phone starts in touch mode: compact HUD, touch arc, no desktop action bar', async ({ page }) => {
  await open(page);
  await expect(page.locator('#ui')).toHaveAttribute('data-size', 'phone-landscape');
  await expect(page.locator('#ui')).toHaveAttribute('data-input', 'touch');
  for (const a of ['attack', 'dodge', 'crouch', 'swapWeapon'])
    await expect(page.locator(`.ll-touch [data-touch-action=${a}]`)).toBeVisible();
  await expect(page.locator('.ll-actions')).toHaveCount(0);
  expect((await stats(page)).paused).toBe(false);
});

test('stick moves Rook while the other thumb holds Attack', async ({ page, browserName }) => {
  test.skip(!isChromium(browserName), 'multi-touch needs the DevTools protocol');
  await open(page);
  const f = await Fingers.on(page);
  const vw = viewport(page);
  const before = (await stats(page)).focus;
  const start: [number, number] = [vw.width * 0.18, vw.height * 0.7];
  await f.drag(start, [start[0], start[1] - 50]); // push up: move "forward" on screen
  await expect(page.locator('.ll-stick:not(.idle)')).toBeVisible();
  const atk = await centre(page, '.ll-touch [data-touch-action=attack]');
  await f.send('touchStart', [
    [start[0], start[1] - 50, 1],
    [atk[0], atk[1], 2],
  ]);
  await expect(page.locator('.ll-touch [data-touch-action=attack].down')).toBeVisible();
  await ticks(page, 20);
  await f.send('touchEnd', []);
  const after = (await stats(page)).focus;
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(1);
  await expect(page.locator('.ll-stick.idle')).toBeVisible();
});

test('pushing past the rim sprints', async ({ page, browserName }) => {
  test.skip(!isChromium(browserName), 'multi-touch needs the DevTools protocol');
  await open(page);
  const f = await Fingers.on(page);
  const vw = viewport(page);
  const start: [number, number] = [vw.width * 0.18, vw.height * 0.7];
  await f.drag(start, [start[0] + 90, start[1]]);
  await expect(page.locator('.ll-stick.sprint')).toBeVisible();
  await f.send('touchEnd', []);
});

test('a drag on the right side turns the camera and it snaps to 45°; pinch zooms', async ({ page, browserName }) => {
  test.skip(!isChromium(browserName), 'multi-touch needs the DevTools protocol');
  await open(page);
  const f = await Fingers.on(page);
  const vw = viewport(page);
  const yaw0 = (await stats(page)).camera.yawGoal;
  const y = vw.height * 0.35;
  await f.drag([vw.width * 0.5, y], [vw.width * 0.5 + 110, y]);
  await f.send('touchEnd', []);
  await expect.poll(async () => (await stats(page)).camera.yawGoal).not.toBe(yaw0);
  await expect.poll(async () => (await stats(page)).camera.yawGoal % 45).toBe(0); // snapped
  const d0 = (await stats(page)).camera.distance;
  const cx = vw.width * 0.62;
  await f.send('touchStart', [
    [cx - 20, y, 1],
    [cx + 20, y, 2],
  ]);
  for (let i = 1; i <= 8; i++)
    await f.send('touchMove', [
      [cx - 20 - i * 10, y, 1],
      [cx + 20 + i * 10, y, 2],
    ]);
  await f.send('touchEnd', []);
  await expect.poll(async () => (await stats(page)).camera.distance).toBeLessThan(d0); // spread = zoom in
});

test('tapping the quickbar wields what is bound; Swap cycles weapons', async ({ page }) => {
  await open(page);
  await page.locator('.ll-quickbar [data-touch-action=quick2]').tap();
  await expect.poll(async () => (await stats(page)).debug['player.weapon']).toBe('baseball-bat');
  await page.locator('.ll-touch [data-touch-action=swapWeapon]').tap();
  await expect.poll(async () => (await stats(page)).debug['player.weapon']).not.toBe('baseball-bat');
});

test('the Inventory and Pause buttons open their screens; the touch controls hide behind a menu', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Inventory' }).tap();
  await expect(page.getByRole('dialog', { name: 'Last Light' })).toBeVisible();
  await expect(page.locator('#ui .ll-touch')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close' }).tap();
  await expect(page.locator('#ui .ll-touch')).toBeVisible();
  await page.getByRole('button', { name: 'Pause menu' }).tap();
  await expect.poll(async () => (await stats(page)).paused).toBe(true);
});

test('scavenging by touch: the context button appears at a crate; holding it pries the crate open', async ({ page }) => {
  await open(page, '&flags=-zombies');
  await page.evaluate(() => (window as unknown as { __lastLight: { teleport(x: number, z: number): void } }).__lastLight.teleport(9, -4.6));
  const button = page.locator('.ll-touch [data-touch-action=interact]');
  await expect(button).toBeVisible();
  await expect(button).toContainText('Pry');
  // Hold the button (a pointer held down, as a thumb would; works on both engines).
  const [x, y] = await centre(page, '.ll-touch [data-touch-action=interact]');
  const send = (type: string) =>
    page.evaluate(
      ([type, x, y]) => {
        document.elementFromPoint(x as number, y as number)?.dispatchEvent(
          new PointerEvent(type as string, {
            bubbles: true,
            cancelable: true,
            pointerId: 7,
            pointerType: 'touch',
            clientX: x as number,
            clientY: y as number,
            isPrimary: true,
          }),
        );
      },
      [type, x, y],
    );
  await send('pointerdown');
  await expect(page.locator('#ui .ll-feed')).toContainText('Fire axe', { timeout: 10_000 });
  await send('pointerup');
});

test('the flashlight button switches the light by touch', async ({ page }) => {
  await open(page, '&flags=-zombies');
  const button = page.getByRole('button', { name: /^Flashlight/ });
  await button.tap();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await button.tap();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
});

test('survival by touch: tapping the canned food on the quickbar eats one', async ({ page }) => {
  await open(page, '&flags=-zombies');
  await expect(page.getByRole('meter', { name: 'Food' })).toBeVisible();
  await page.locator('.ll-quickbar [data-touch-action=quick4]').tap();
  await expect(page.locator('#ui .ll-feed')).toContainText('Used Canned food');
});

test('build mode by touch: Build, drag the ghost, ✓ places, Done leaves; every control passes the audit', async ({ page }) => {
  await open(page, '&flags=-zombies');
  const walls = Number((await stats(page)).debug['build.walls']);
  await page.getByRole('button', { name: 'Build' }).tap();
  await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();
  await expect(page.locator('#ui .ll-touch')).toHaveCount(0); // no stick or arc while building
  expect(await auditTargets(page)).toEqual([]);
  const vw = viewport(page);
  // Tap around the yard (Rook is at home, mid-screen) until the ghost fits.
  const ghost = async () => String((await stats(page)).debug['build.ghost']);
  let fits = false;
  for (let fy = 0.3; fy <= 0.6 && !fits; fy += 0.05)
    for (let fx = 0.35; fx <= 0.65 && !fits; fx += 0.05) {
      await page.touchscreen.tap(vw.width * fx, vw.height * fy);
      await ticks(page, 1);
      fits = (await ghost()).endsWith(' ok');
    }
  expect(fits, await ghost()).toBe(true);
  await page.getByRole('button', { name: 'Place' }).tap();
  await expect.poll(async () => Number((await stats(page)).debug['build.walls'])).toBe(walls + 1);
  await page.getByRole('button', { name: 'Done' }).tap();
  await expect(page.locator('#ui .ll-touch')).toBeVisible();
});

test('the bell by touch (B19): between waves, tap Ring the bell for the next wave; the strip passes the audit', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, '&night=first-night&day=2');
  await expect.poll(async () => (await stats(page)).debug['night.phase'], { timeout: 100_000 }).toBe('wave');
  await page.evaluate(() => (window as unknown as { __lastLight: { clearWave(): void } }).__lastLight.clearWave());
  await expect.poll(async () => (await stats(page)).debug['night.phase']).toBe('gap');
  const bell = page.getByRole('button', { name: /Ring the bell/ });
  await expect(bell).toBeVisible();
  expect(await auditTargets(page)).toEqual([]);
  await bell.tap();
  await expect.poll(async () => (await stats(page)).debug['night.bells']).toBe(1);
  expect((await stats(page)).debug['night.wave']).toBe(1);
});

test('the dawn report by touch (B20): report and skills pass the audit; tap a perk, then Start day', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, '&night=first-night&day=3&time=night&flags=-zombies');
  await page.evaluate(() => (window as unknown as { __lastLight: { giveXp(n: number): void } }).__lastLight.giveXp(250));
  await expect.poll(async () => (await stats(page)).debug['progress.points'], { timeout: 20_000 }).toBe(2);
  await page.evaluate(() => (window as unknown as { __lastLight: { skipTo(p: string): void } }).__lastLight.skipTo('dawn'));
  const report = page.getByRole('dialog', { name: 'Night 3 survived' });
  await expect(report).toBeVisible({ timeout: 20_000 });
  expect(await auditTargets(page)).toEqual([]);
  await page.getByRole('tab', { name: /^Skills · 2/ }).tap();
  await page.getByRole('button', { name: /^Quiet hands/ }).tap(); // Scavenger, the tree shown first
  await expect.poll(async () => (await stats(page)).debug['progress.points']).toBe(1);
  expect(await auditTargets(page)).toEqual([]);
  await page.getByRole('tab', { name: 'Night 3 survived' }).tap();
  await page.getByRole('button', { name: /^Start day 4/ }).tap();
  await expect(report).toHaveCount(0);
  await expect.poll(async () => (await stats(page)).paused).toBe(false);
});

test('Scout by touch: the Scout button opens his commands; every one passes the audit; a tap commands him', async ({ page }) => {
  await page.goto('/?debug=1&seed=4&quality=low&day=2&time=day&flags=-zombies');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await page.evaluate(() => (window as unknown as { __lastLight: { scoutJoin(): void } }).__lastLight.scoutJoin());
  await expect.poll(async () => (await stats(page)).debug['scout.found'], { timeout: 15_000 }).toBe(true);
  await page.getByRole('button', { name: 'Scout: commands' }).tap();
  const menu = page.locator('#ui .ll-scout.open');
  await expect(menu).toBeVisible();
  expect(await auditTargets(page)).toEqual([]);
  await menu.getByRole('button', { name: /Stay/ }).tap();
  await expect.poll(async () => (await stats(page)).debug['scout.command'], { timeout: 15_000 }).toBe('stay');
  await expect(menu).toHaveCount(0);
});

test('fishing by touch (B27): the context button casts and hooks; the panel stays clear of the controls; the audit passes', async ({
  page,
}) => {
  await open(page, '&flags=-zombies&time=day');
  await page.evaluate(() => {
    const api = (window as unknown as { __lastLight: { fishKit(): void; teleport(x: number, z: number): void } }).__lastLight;
    api.fishKit();
    api.teleport(38.4, 47); // the end of the Mirror Lake pier
  });
  const button = page.locator('.ll-touch [data-touch-action=interact]');
  await expect(button).toContainText('Fish', { timeout: 15_000 });
  const tap = async () => {
    const [x, y] = await centre(page, '.ll-touch [data-touch-action=interact]');
    for (const type of ['pointerdown', 'pointerup'] as const) {
      await page.evaluate(
        ([type, x, y]) => {
          document.elementFromPoint(x as number, y as number)?.dispatchEvent(
            new PointerEvent(type as string, {
              bubbles: true,
              cancelable: true,
              pointerId: 8,
              pointerType: 'touch',
              clientX: x as number,
              clientY: y as number,
              isPrimary: true,
            }),
          );
        },
        [type, x, y],
      );
      await ticks(page, 3);
    }
  };
  await tap();
  const panel = page.locator('#ui .ll-fishing');
  await expect(panel).toBeVisible({ timeout: 5_000 });
  await expect(button).toContainText('Hook', { timeout: 30_000 });
  expect(await auditTargets(page)).toEqual([]);
  // The panel is on screen and covers no touch control.
  const p = await panel.boundingBox();
  const v = viewport(page);
  expect(p && p.x >= 0 && p.y >= 0 && p.x + p.width <= v.width && p.y + p.height <= v.height).toBe(true);
  for (const c of await page.locator('.ll-touch [data-touch-action]').all()) {
    const b = await c.boundingBox();
    if (!b || !p) continue;
    const overlap = p.x < b.x + b.width && b.x < p.x + p.width && p.y < b.y + b.height && b.y < p.y + p.height;
    expect(overlap, (await c.getAttribute('data-touch-action')) ?? '').toBe(false);
  }
  await tap();
  await expect.poll(async () => (await stats(page)).debug['fishing.state'], { timeout: 5_000 }).toBe('fight');
});

test('farming by touch (B28): the bed card picks seeds, the context button plants; card clear of the controls; the audit passes', async ({
  page,
}) => {
  await open(page, '&flags=-zombies&time=day');
  await page.evaluate(() => {
    const api = (
      window as unknown as {
        __lastLight: { place(s: string, x: number, z: number): void; farmKit(): void; teleport(x: number, z: number): void };
      }
    ).__lastLight;
    api.place('garden-bed', 30, 6);
    api.farmKit();
    api.teleport(30, 7.4);
  });
  const card = page.locator('#ui .ll-garden');
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.getByRole('radio', { name: /Pumpkins/ }).tap();
  await expect(card.getByRole('radio', { name: /Pumpkins/ })).toHaveAttribute('aria-checked', 'true');
  expect(await auditTargets(page)).toEqual([]);
  // The card is on screen and covers no touch control.
  const c = await card.boundingBox();
  const v = viewport(page);
  expect(c && c.x >= 0 && c.y >= 0 && c.x + c.width <= v.width && c.y + c.height <= v.height).toBe(true);
  for (const b of await page.locator('.ll-touch [data-touch-action]').all()) {
    const r = await b.boundingBox();
    if (!r || !c) continue;
    const overlap = c.x < r.x + r.width && r.x < c.x + c.width && c.y < r.y + r.height && r.y < c.y + c.height;
    expect(overlap, (await b.getAttribute('data-touch-action')) ?? '').toBe(false);
  }
  // The context button plants the chosen seeds (held until the bed is planted: a tap can fall between ticks).
  const button = page.locator('.ll-touch [data-touch-action=interact]');
  await expect(button).toContainText('Plant');
  const [x, y] = await centre(page, '.ll-touch [data-touch-action=interact]');
  const send = (type: string) =>
    page.evaluate(
      ([type, x, y]) => {
        document.elementFromPoint(x as number, y as number)?.dispatchEvent(
          new PointerEvent(type as string, {
            bubbles: true,
            cancelable: true,
            pointerId: 9,
            pointerType: 'touch',
            clientX: x as number,
            clientY: y as number,
            isPrimary: true,
          }),
        );
      },
      [type, x, y],
    );
  await send('pointerdown');
  await expect.poll(async () => String((await stats(page)).debug['farming.bed']), { timeout: 10_000 }).toMatch(/^pumpkin/);
  await send('pointerup');
  await expect(card).toContainText('Growing');
});

test('sound by touch (B29): the first tap starts it; no errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page, '&flags=-zombies&time=day');
  await page.touchscreen.tap(viewport(page).width / 2, viewport(page).height / 3);
  await expect.poll(async () => (await stats(page)).debug['audio.state'], { timeout: 15_000 }).toBe('running');
  await expect.poll(async () => String((await stats(page)).debug['audio.loops']), { timeout: 15_000 }).toContain('amb-day');
  expect(errors).toEqual([]);
});
