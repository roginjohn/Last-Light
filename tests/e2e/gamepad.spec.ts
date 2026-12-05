import { expect, test, type Page } from '@playwright/test';

type Stats = { frame: number; paused: boolean; focus: { x: number; z: number }; camera: { yawGoal: number } };
const stats = (page: Page) => page.evaluate(() => (window as unknown as { __lastLight: { stats(): Stats } }).__lastLight.stats());

/**
 * Gamepad only (B56, ADR 0061): a fake standard-mapping pad stands in for `navigator.getGamepads`.
 * Everything here is done with the pad alone, no keyboard, mouse or touch: walk, turn the camera,
 * open the pause menu, move through it, switch pages, change a setting, rebind a button, go back, and
 * open and leave the inventory.
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const pad = { buttons: new Array<number>(17).fill(0), axes: [0, 0, 0, 0] };
    (window as unknown as { __pad: typeof pad }).__pad = pad;
    navigator.getGamepads = () =>
      [
        {
          id: 'Test pad (STANDARD GAMEPAD)',
          index: 0,
          connected: true,
          mapping: 'standard',
          timestamp: performance.now(),
          axes: [...pad.axes],
          buttons: pad.buttons.map((v) => ({ pressed: v > 0.5, touched: v > 0, value: v })),
          hapticActuators: [],
          vibrationActuator: null,
        },
      ] as unknown as (Gamepad | null)[];
  });
});

/**
 * A tap: held until the game has read it (its frame runs before ours), and let go well inside the
 * menus' 350 ms hold-to-repeat, so one press is one step even on a slow runner. All in one evaluate:
 * a round trip per step held the button through a repeat on CI.
 */
async function press(page: Page, button: number): Promise<void> {
  await page.evaluate(async (b) => {
    const pad = (window as unknown as { __pad: { buttons: number[] } }).__pad;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const t0 = performance.now();
    pad.buttons[b] = 1;
    await frame();
    if (performance.now() - t0 < 150) await frame();
    pad.buttons[b] = 0;
    await frame();
    await frame();
  }, button);
}

const stick = (page: Page, axes: number[]) =>
  page.evaluate((a) => ((window as unknown as { __pad: { axes: number[] } }).__pad.axes = a), axes);

const A = 0,
  B = 1,
  RB = 5,
  VIEW = 8,
  MENU = 9,
  UP = 12,
  DOWN = 13;

test('gamepad only: walk, turn, the pause menu (pages, a setting, a rebind), the inventory', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible({ timeout: 60_000 });
  await page.evaluate(() => window.dispatchEvent(new Event('gamepadconnected')));
  await expect.poll(async () => (await stats(page)).frame, { timeout: 30_000 }).toBeGreaterThan(5);

  // The left stick walks Rook; the pad is now the input in use.
  const start = (await stats(page)).focus;
  await stick(page, [0, -1, 0, 0]);
  await expect
    .poll(async () => Math.hypot((await stats(page)).focus.x - start.x, (await stats(page)).focus.z - start.z), { timeout: 60_000 })
    .toBeGreaterThan(1.5);
  await stick(page, [0, 0, 0, 0]);
  await expect(page.locator('#ui')).toHaveAttribute('data-input', 'gamepad');

  // The right stick turns the camera.
  const yaw0 = (await stats(page)).camera.yawGoal;
  await stick(page, [0, 0, 1, 0]);
  await expect.poll(async () => Math.abs((await stats(page)).camera.yawGoal - yaw0), { timeout: 30_000 }).toBeGreaterThan(10);
  await stick(page, [0, 0, 0, 0]);

  // Menu opens the pause menu, paused; RB goes through its pages to Accessibility.
  await press(page, MENU);
  const menu = page.getByRole('dialog', { name: 'Settings' });
  await expect(menu).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => (await stats(page)).paused).toBe(true);
  const heading = page.locator('#ll-pm-title');
  for (let i = 0; i < 6 && (await heading.textContent()) !== 'Accessibility'; i++) await press(page, RB);
  await expect(heading).toHaveText('Accessibility');

  // Down moves focus to Reduce flashing; A switches it on.
  const flashing = page.getByRole('switch', { name: 'Reduce flashing' });
  // Up if focus went past it: a slow frame can hold a press through the menus' 350 ms hold-to-repeat,
  // and focus stops at the end of the page instead of wrapping round.
  for (let i = 0; i < 20; i++) {
    const at = await flashing.evaluate((el) =>
      el === document.activeElement
        ? 0
        : document.activeElement && el.compareDocumentPosition(document.activeElement) & Node.DOCUMENT_POSITION_FOLLOWING
          ? 1
          : -1,
    );
    if (at === 0) break;
    await press(page, at > 0 ? UP : DOWN);
  }
  await expect(flashing).toBeFocused();
  await press(page, A);
  await expect(flashing).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#ui')).toHaveAttribute('data-flashing', 'reduced');

  // Controls: rebind Dodge's button to Y with the pad alone.
  for (let i = 0; i < 6 && (await heading.textContent()) !== 'Controls'; i++) await press(page, RB);
  await expect(heading).toHaveText('Controls');
  const dodge = page.getByRole('button', { name: /^Dodge, Gamepad: B/ });
  for (let i = 0; i < 40 && !(await dodge.evaluate((el) => el === document.activeElement)); i++) await press(page, DOWN);
  await expect(dodge).toBeFocused();
  await press(page, A);
  await expect(dodge).toHaveText('Press a button…');
  await press(page, 3); // Y
  await expect(page.getByRole('button', { name: /^Dodge, Gamepad: Y/ })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Dodge: Y' })).toBeVisible();

  // B goes back to the game.
  await press(page, B);
  await expect(menu).toBeHidden({ timeout: 30_000 });
  await expect.poll(async () => (await stats(page)).paused).toBe(false);

  // View opens the inventory; RB switches its tab; B closes it.
  await press(page, VIEW);
  await expect(page.locator('#ui')).toHaveAttribute('data-menu', 'inventory', { timeout: 30_000 });
  const tab = page.locator('.ll-inv [role="tab"][aria-selected="true"]').first();
  const before = await tab.textContent();
  await press(page, RB);
  await expect(tab).not.toHaveText(before ?? '');
  await press(page, B);
  await expect(page.locator('#ui')).toHaveAttribute('data-menu', 'none', { timeout: 30_000 });
});
