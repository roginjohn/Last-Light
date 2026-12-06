import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/**
 * Saves from every shipped build (B58, ADR 0063). `tests/fixtures/saves/builds/` holds a real save
 * written by each build that went live since saving began (B21), captured by
 * `tools/saves/capture-fixtures.mjs`. Every one must still load into this build: migrated, its
 * envelope valid, and every slice fitting the part that reads it.
 */
const DIR = join(import.meta.dirname, '../fixtures/saves/builds');
type Fixture = { name: string; raw: { night: string; day: number; game: Record<string, unknown> } };
const fixtures: Fixture[] = readdirSync(DIR)
  .filter((f) => f.endsWith('.json'))
  .map((f) => ({ name: f.replace(/\.json$/, ''), raw: JSON.parse(readFileSync(join(DIR, f), 'utf8')) as Fixture['raw'] }));

type Api = {
  stats(): { tick: number };
  saveCheck(raw: unknown): Promise<{ error: string | null; unchecked: string[] }>;
  garageKit(): void;
  vehicleReady(kind: string): void;
};

async function boot(page: Page, extra = ''): Promise<void> {
  await page.goto(`/?debug=1&seed=7&quality=low&flags=-audio,-zombies${extra}`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 90_000 });
  await page
    .getByRole('button', { name: 'Start' })
    .click({ timeout: 5_000 })
    .catch(() => {});
  await page.waitForFunction(() => ((window as unknown as { __lastLight?: Api }).__lastLight?.stats().tick ?? 0) > 5, null, {
    timeout: 90_000,
  });
}

/** Every fixture of one world, checked against the running game. */
async function checkAll(page: Page, list: Fixture[]): Promise<Record<string, string>> {
  return page.evaluate(
    async (raws) => {
      const api = (window as unknown as { __lastLight: Api }).__lastLight;
      const out: Record<string, string> = {};
      for (const [name, raw] of raws) {
        const r = await api.saveCheck(raw);
        out[name] = r.error ?? (r.unchecked.length ? `nothing reads ${r.unchecked.join(', ')}` : 'ok');
      }
      return out;
    },
    list.map((f) => [f.name, f.raw] as const),
  );
}

for (const world of ['pinewood', 'harbor'] as const) {
  const list = fixtures.filter((f) => (world === 'harbor') === f.name.endsWith('-harbor'));
  test(`every shipped build's ${world} save still loads`, async ({ page }) => {
    test.setTimeout(240_000);
    expect(list.length).toBeGreaterThan(world === 'harbor' ? 3 : 30);
    await boot(page, world === 'harbor' ? '&map=harbor' : '');
    // Parts that register later (vehicles, B37) are in by now: a vehicle is made ready, as the captures did.
    await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.vehicleReady('pickup'));
    await page.waitForTimeout(1500);
    const results = await checkAll(page, list);
    expect(results).toEqual(Object.fromEntries(list.map((f) => [f.name, 'ok'])));
    // And the check can fail: the newest save with a slice broken, and with a slice nothing reads.
    const last = list[list.length - 1];
    if (!last) throw new Error('no fixtures');
    const broken = { ...last.raw, game: { ...last.raw.game, survival: { food: 'plenty' } } };
    const stray = { ...last.raw, game: { ...last.raw.game, nonsense: {} } };
    const bad = await checkAll(page, [
      { name: 'broken', raw: broken },
      { name: 'stray', raw: stray },
    ]);
    expect(bad.broken).toMatch(/^bad save: survival/);
    expect(bad.stray).toBe('nothing reads nonsense');
  });
}

/** Puts a raw save into the Pinewood slot as the game stores it (plain JSON bytes read back fine). */
async function plant(page: Page, raw: unknown): Promise<void> {
  await page.evaluate(
    (json) =>
      new Promise<void>((done, fail) => {
        const open = indexedDB.open('last-light', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('slots');
        open.onsuccess = () => {
          const tx = open.result.transaction('slots', 'readwrite');
          tx.objectStore('slots').put(new TextEncoder().encode(json), 'slot-1/main');
          tx.objectStore('slots').delete('slot-1/backup');
          tx.oncomplete = () => done();
          tx.onerror = () => fail(tx.error);
        };
      }),
    JSON.stringify(raw),
  );
}

for (const name of ['B21', 'B59']) {
  test(`the ${name} save loads and plays on`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const f = fixtures.find((x) => x.name === name);
    if (!f) throw new Error(`no ${name} fixture`);
    const raw = f.raw as Fixture['raw'] & { tick: number };
    // Planted from a page of the site that isn't the game, so no running game can save over it.
    await page.goto('/manifest.webmanifest');
    await plant(page, raw);
    await boot(page);
    // It continued the save (the clock carries on from its tick; a new game starts near 0) and says nothing went wrong.
    const tick = await page.evaluate(() => (window as unknown as { __lastLight: Api }).__lastLight.stats().tick);
    expect(tick).toBeGreaterThan(raw.tick);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Save', exact: true }).click({ timeout: 20_000 });
    const save = page.locator('.ll-save');
    await expect(save).toBeVisible();
    await expect(save).not.toContainText(/damaged|couldn.t be read/i);
    expect(errors).toEqual([]);
  });
}
