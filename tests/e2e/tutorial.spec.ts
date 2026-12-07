import { expect, test, type Page } from '@playwright/test';
import { ticks } from '../support/mobile';

/**
 * Tutorial 2.0 (B65, ADR 0070; B59's tutorial before it) in the running game: Day 1's seven steps in
 * order, never asking again for something done out of order, its place kept across a save and reload,
 * skippable (and staying skipped), replayed from Help; dusk starts the first night's test and Day 2
 * moves on to Scout; the words follow the input in use (keyboard, touch, gamepad). Test pages
 * (`?seed=`) turn it off, so these turn it back on with `flags=tutorial`.
 */
type Api = {
  teleport(x: number, z: number): void;
  place(structure: string, x: number, z: number, rot?: 0 | 1): void;
  stats(): { debug: Record<string, unknown>; focus: { x: number; z: number } };
};
const call = (page: Page, f: (a: Api) => unknown) => page.evaluate(`(${f.toString()})(window.__lastLight)`);
const step = async (page: Page) => String(await call(page, (a) => a.stats().debug['tutorial.step']));

async function boot(page: Page): Promise<void> {
  await expect(page.locator('#ui .ll-vitals')).toBeVisible({ timeout: 60_000 });
  await ticks(page, 3);
}

async function saveNow(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Save', exact: true }).click({ timeout: 30_000 });
  const save = page.locator('.ll-save');
  const clicked = await page.evaluate(() => Date.now());
  await save.getByRole('button', { name: 'Save now' }).click();
  await expect
    .poll(async () => Number(await save.getByRole('status').getAttribute('data-saved-at')), { timeout: 30_000 })
    .toBeGreaterThanOrEqual(clicked);
  await page.keyboard.press('Escape');
  await expect(page.locator('#ui')).toHaveAttribute('data-menu', 'none', { timeout: 30_000 });
}

test('tutorial: Day 1 teaches in order, survives a reload, skips, and Help replays it', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies,-audio,tutorial');
  await boot(page);
  const coach = page.locator('#ui .ll-coach');
  const goal = page.locator('#ui .ll-goal');
  await expect(coach).toContainText('Day 1 · Step 1 of 7', { timeout: 30_000 });
  await expect(coach).toContainText('W A S D');
  await expect(goal).toContainText('Look around the yard');

  // Walking a few metres teaches "move"; the next step names the key in use.
  await call(page, (a) => a.teleport(a.stats().focus.x + 8, a.stats().focus.z));
  await expect(coach).toContainText('Step 2 of 7', { timeout: 30_000 });
  await expect(coach.locator('kbd')).toHaveText('E');
  await expect(goal).toContainText('Search the yard');

  // The bat taken in hand early isn't asked for again: still "search", "equip" already done.
  await page.keyboard.press('Digit2');
  await expect(page.locator('#ui .ll-weapon')).toContainText('Baseball bat', { timeout: 30_000 });
  await ticks(page, 10);
  expect(await step(page)).toBe('search');

  // Its place is part of the save.
  await saveNow(page);
  await page.reload();
  await boot(page);
  await expect(coach).toContainText('Step 2 of 7', { timeout: 30_000 });

  // Skip: gone, and gone after a reload too (the save and the account both remember).
  await coach.getByRole('button', { name: 'Skip tutorial' }).click();
  await expect(coach).toHaveCount(0);
  await expect(page.locator('#ui .ll-feed')).toContainText('Tutorial skipped');
  await saveNow(page);
  await page.reload();
  await boot(page);
  await ticks(page, 20);
  await expect(coach).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('last-light:tutorial'))).toBe('done');

  // Help starts it over from the first step.
  await page.keyboard.press('Escape');
  await page.locator('#ui [data-page-tab]', { hasText: 'Help' }).click({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Play the tutorial again' }).click();
  await expect(page.getByText('Tutorial restarted.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(coach).toContainText('Step 1 of 7', { timeout: 30_000 });
  expect(errors).toEqual([]);
});

test('tutorial: off on test pages, so nothing else sees the card', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies,-audio');
  await boot(page);
  await ticks(page, 20);
  await expect(page.locator('#ui .ll-coach')).toHaveCount(0);
  expect(await step(page)).toBe('undefined');
});

test('tutorial: dusk starts the first night, and Day 2 moves on to Scout', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies,-audio,tutorial');
  await boot(page);
  const coach = page.locator('#ui .ll-coach');
  await expect(coach).toContainText('Step 1 of 7', { timeout: 30_000 });
  const skip = (phase: string) => page.evaluate(`window.__lastLight.skipTo(${JSON.stringify(phase)})`);
  await skip('dusk');
  await expect(coach).toContainText('The first night', { timeout: 30_000 });
  await expect(coach).toContainText('Night is coming');
  await skip('night');
  await expect(coach).toContainText('Survive until dawn', { timeout: 30_000 });
  await skip('dawn');
  // The dawn report holds the world until Start day (Esc); then Day 2 begins.
  const ui = page.locator('#ui');
  await expect
    .poll(
      async () => {
        if ((await ui.getAttribute('data-menu')) === 'dawn') await page.keyboard.press('Escape');
        return step(page);
      },
      { timeout: 90_000 },
    )
    .toBe('scout');
  await expect(coach).toContainText('Day 2 · Step 1 of 2');
  await expect(page.locator('#ui .ll-goal')).toContainText('Find the dog');
  await page.evaluate('window.__lastLight.scoutJoin()');
  await expect(coach).toContainText('Follow, Stay and Guard', { timeout: 30_000 });
  await expect(coach.locator('.ll-coach-parts')).toHaveText('0 of 3 done');
});

test('tutorial: a phone gets touch words', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies,-audio,tutorial&device=phone');
  await boot(page);
  await expect(page.locator('#ui .ll-coach')).toContainText('Drag your left thumb', { timeout: 30_000 });
});

test('tutorial: a gamepad gets its buttons', async ({ page }) => {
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
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies,-audio,tutorial');
  await boot(page);
  const coach = page.locator('#ui .ll-coach');
  await expect(coach).toContainText('W A S D', { timeout: 30_000 });
  // A tilt of the stick makes the pad the input in use.
  await page.evaluate(() => ((window as unknown as { __pad: { axes: number[] } }).__pad.axes = [0, 0.9, 0, 0]));
  await expect(coach).toContainText('left stick', { timeout: 30_000 });
  // Walking on with it teaches "move"; the next step names the pad's button.
  await expect(coach).toContainText('Step 2 of 7', { timeout: 30_000 });
  await page.evaluate(() => ((window as unknown as { __pad: { axes: number[] } }).__pad.axes = [0, 0, 0, 0]));
  await expect(coach.locator('kbd')).toHaveText('A');
});
