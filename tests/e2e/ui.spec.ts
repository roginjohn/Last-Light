import { expect, test, type Page } from '@playwright/test';

type Stats = { tick: number; paused: boolean; camera: { mode: string } };
const stats = async (page: Page): Promise<Stats> => {
  await page.waitForFunction(() => '__lastLight' in window);
  return page.evaluate(() => (window as unknown as { __lastLight: { stats: () => Stats } }).__lastLight.stats());
};
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('last-light.settings') ?? '{}') as Record<string, unknown>);

test.describe('first launch', () => {
  test.use({ storageState: { cookies: [], origins: [] } }); // a brand-new player

  test('content warning: pick a blood level, the game waits, and the choice persists across reload', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 960, height: 540 });
    await page.goto('/?debug=1&seed=4&quality=low');
    const warning = page.getByRole('alertdialog', { name: 'Before you play' });
    await expect(warning).toBeVisible();
    const t0 = (await stats(page)).tick;
    await page.waitForTimeout(400);
    expect((await stats(page)).tick).toBe(t0); // paused behind the warning
    await page.getByRole('radio', { name: /Low/ }).click();
    await page.getByRole('button', { name: 'Start' }).click();
    await expect(warning).toBeHidden();
    await expect.poll(async () => (await stats(page)).tick).toBeGreaterThan(t0);
    expect(await saved(page)).toMatchObject({ gore: 'low', contentWarningSeen: true });
    await page.reload();
    await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
    await expect(page.locator('#ui .ll-vitals')).toBeVisible();
    await expect(warning).toHaveCount(0);
  });
});

test('quick settings persist across reload and apply live (theme, camera, FOV)', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low');
  await expect(page.locator('#ui')).toHaveAttribute('data-theme', 'dark');
  await page.keyboard.press('Escape');
  const sheet = page.getByRole('dialog', { name: 'Quick settings' });
  await expect(sheet).toBeVisible();
  await expect.poll(async () => (await stats(page)).paused).toBe(true);
  await sheet.getByRole('radio', { name: 'Light', exact: true }).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-theme', 'light');
  await sheet.getByRole('radio', { name: /Isometric/ }).click();
  await expect.poll(async () => (await stats(page)).camera.mode).toBe('orthographic');
  await sheet.getByRole('switch', { name: 'Pause menus at night' }).click();
  expect(await saved(page)).toMatchObject({ hudTheme: 'light', cameraMode: 'orthographic', nightPause: false });
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#ui')).toHaveAttribute('data-theme', 'light');
  expect((await stats(page)).camera.mode).toBe('orthographic');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('switch', { name: 'Pause menus at night' })).toHaveAttribute('aria-checked', 'false');
});

test('keyboard only: Esc opens, focus starts inside, arrows change a choice, Tab reaches Resume, Enter closes', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low');
  await expect(page.locator('#ui .ll-vitals')).toBeVisible();
  await page.keyboard.press('Escape');
  const sheet = page.getByRole('dialog', { name: 'Quick settings' });
  await expect(sheet.getByRole('radio', { name: /Dark/ })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(sheet.getByRole('radio', { name: 'Light', exact: true })).toBeFocused();
  await expect(page.locator('#ui')).toHaveAttribute('data-theme', 'light');
  // Tab through every control to Resume; focus never leaves the sheet.
  const resume = sheet.getByRole('button', { name: 'Resume' });
  for (let i = 0; i < 30 && !(await resume.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
    expect(await sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  await expect(resume).toBeFocused();
  await page.keyboard.press('Tab'); // wraps to the first control
  expect(await sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await resume.focus();
  const t0 = (await stats(page)).tick;
  await page.keyboard.press('Enter');
  await expect(sheet).toBeHidden();
  await expect.poll(async () => (await stats(page)).tick).toBeGreaterThan(t0);
});

test('parental lock: blood is locked after reload and the URL cannot override it', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?debug=1&seed=4&quality=low');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true'); // the game loads its save before it takes keys (B21)
  await page.keyboard.press('Escape');
  const sheet = page.getByRole('dialog', { name: 'Quick settings' });
  await sheet.getByRole('radio', { name: /Off/ }).click();
  await sheet.getByRole('button', { name: 'Lock with a PIN…' }).click();
  await sheet.getByLabel('4-digit PIN').fill('2468');
  await sheet.getByRole('button', { name: 'Lock', exact: true }).click();
  await expect(sheet.getByText('Blood setting locked by a parental PIN.')).toBeVisible();
  await page.goto('/?debug=1&seed=4&quality=low&gore=full');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await page.keyboard.press('Escape');
  await expect(sheet.getByRole('radio', { name: /Off/ })).toHaveAttribute('aria-checked', 'true');
  await expect(sheet.getByRole('radio', { name: /Full/ })).toBeDisabled();
  expect(await saved(page)).toMatchObject({ gore: 'off' });
});
