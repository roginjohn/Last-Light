import { expect, test, type Page } from '@playwright/test';

type Api = {
  stats(): { debug: Record<string, number | string | boolean> };
  teleport(x: number, z: number): void;
  levelUp(): void;
};
const call = (page: Page, fn: 'teleport' | 'levelUp', ...args: number[]) =>
  page.evaluate(
    ([f, a]) => {
      const api = (window as unknown as { __lastLight: Record<string, ((...x: unknown[]) => void) | undefined> }).__lastLight;
      api[f]?.(...a);
    },
    [fn, args] as const,
  );
const debug = async (page: Page, key: string) =>
  String((await page.evaluate((k) => (window as unknown as { __lastLight: Api }).__lastLight.stats().debug[k], key)) ?? '');

/**
 * Base levels (B51): the safehouse stands in the yard at level 1; its door shows what the next
 * level asks (✓ or ✗) and costs. Raised to the top, it's a two-storey haven with a radio mast, and
 * build mode shows the level and the walls at home against the bigger cap.
 */
test('levels: the safehouse door card, raising to Haven, and the level in build mode', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=7&quality=low&day=3&time=day&flags=-zombies,-audio');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await page
    .getByRole('button', { name: 'Start' })
    .click({ timeout: 5_000 })
    .catch(() => {});
  await expect.poll(() => debug(page, 'levels'), { timeout: 30_000 }).toBe('1 needs'); // the levels chunk is in
  const prompt = page.locator('#ui .ll-prompt');
  const feed = page.locator('#ui .ll-feed');

  // At the door: the next level, a workbench still to build, and the cost.
  await call(page, 'teleport', 32.6, 0);
  await expect(prompt).toContainText('Raise the base: Workshop (level 2)', { timeout: 20_000 });
  await expect(prompt).toContainText('✗ Workbench');
  await expect(prompt).toContainText('Costs 16 planks');
  await page.waitForTimeout(800);
  await page.screenshot({ path: test.info().outputPath('cabin.png') });

  // Raised to the top (debug: free): the feed says what each level brings.
  for (let i = 0; i < 4; i++) await call(page, 'levelUp');
  await expect.poll(() => debug(page, 'levels'), { timeout: 10_000 }).toBe('5 top');
  await expect(feed).toContainText('The base is now Haven (level 5)', { timeout: 10_000 });
  await expect(feed).toContainText('A roof radio mast');
  await expect(prompt).toContainText('Haven, the top level', { timeout: 10_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: test.info().outputPath('haven.png') });

  // Build mode: the level and the walls at home against level 5's cap of 60.
  await call(page, 'teleport', 30, 0);
  await page.keyboard.press('KeyB');
  await expect(page.getByText('Build mode')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('base-level')).toContainText('5 · Haven');
  await expect(page.locator('#ui .ll-build-side')).toContainText(/Walls at home\s*18 \/ 60/);
  // The Decor tab: a bench, a planter, the flag, the picnic table, string lights and chimes.
  await page.getByRole('tab', { name: 'Decor' }).click();
  await expect(page.getByRole('button', { name: /^Bench/ })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: /^String lights/ })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('build-decor.png') });
  expect(errors).toEqual([]);
});
