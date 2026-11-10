import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; debug: Record<string, number | string | boolean> };
type Api = {
  stats(): Stats;
  place(s: string, x: number, z: number, rot?: 0 | 1): void;
  teleport(x: number, z: number): void;
  skipTo(phase: string): void;
};
const api = <T>(page: Page, f: (a: Api) => T) =>
  page.evaluate(
    (src) => new Function('a', `return (${src})(a)`)((window as unknown as { __lastLight: Api }).__lastLight),
    f.toString(),
  ) as Promise<T>;
const debug = async (page: Page, key: string) => (await api(page, (a) => a.stats().debug))[key];

/**
 * Power and traps (B23): a generator inside the walls, wired to two floodlights outside; Rook pours
 * fuel from the stash by holding E, the HUD shows it, and at nightfall the lights come on.
 */
test('power: refuel the generator by holding E, the floodlights light at night, the HUD shows fuel, lights and traps', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?debug=1&seed=4&quality=low&night=first-night&flags=-zombies');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await api(page, (a) => {
    a.place('generator', 32, 2);
    a.place('floodlight', 37, 6);
    a.place('floodlight', 23, 6);
    a.place('spike-strip', 39, 0, 1);
    a.place('tripwire', 21, 0, 1);
  });
  await expect.poll(() => debug(page, 'power.networks'), { timeout: 15_000 }).toBe(1);
  const chips = page.locator('#ui .ll-base-chips');
  await expect(chips).toContainText('Fuel 0%');
  await expect(chips).toContainText('Traps 2/2');
  await expect(chips).toContainText('Lights 0/2');

  // Beside the generator (inside the walls, in reach of the stash's fuel), hold E.
  await api(page, (a) => a.teleport(32, 0.6));
  await expect(page.locator('#ui .ll-prompt')).toContainText('Refuel generator', { timeout: 15_000 });
  await page.keyboard.down('KeyE');
  await expect.poll(() => debug(page, 'power.fuel'), { timeout: 30_000 }).toBeGreaterThanOrEqual(30);
  await page.keyboard.up('KeyE');
  await expect(chips).toContainText(/Fuel [3-6]0%/);

  // Nightfall: the generator starts and both lights come on.
  await api(page, (a) => a.skipTo('night'));
  await expect.poll(() => debug(page, 'power.lit'), { timeout: 20_000 }).toBe(2);
  expect(await debug(page, 'power.running')).toBe(true);
  await expect(chips).toContainText('Lights 2/2');
  expect(errors).toEqual([]);
});

test('build mode has Traps and Light & power tabs; a spike strip can be placed outside the walls', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low&flags=-zombies');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await page.keyboard.press('KeyB');
  await expect(page.getByText('Build mode')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('tab', { name: 'Light & power' }).click();
  await expect(page.getByRole('button', { name: /^Generator/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Floodlight/ })).toBeVisible();
  await page.getByRole('tab', { name: 'Traps' }).click();
  await page.getByRole('button', { name: /^Spike strip/ }).click();
  await expect(page.locator('#ui .ll-build-target')).toContainText('Trap · zombies set it off');
  // Aim at open ground in the yard and click.
  let placed = false;
  for (const [x, y] of [
    [520, 420],
    [560, 440],
    [740, 420],
    [700, 300],
    [480, 300],
  ] as const) {
    await page.mouse.move(x, y);
    await expect.poll(async () => String(await debug(page, 'build.ghost')), { timeout: 15_000 }).not.toBe('none');
    if (!String(await debug(page, 'build.ghost')).endsWith(' ok')) continue;
    await page.mouse.down();
    await page.mouse.up();
    placed = true;
    break;
  }
  expect(placed).toBe(true);
  await expect.poll(() => debug(page, 'traps.total'), { timeout: 15_000 }).toBe(1);
  await expect.poll(() => debug(page, 'build.last')).toBe('Built Spike strip');
});
