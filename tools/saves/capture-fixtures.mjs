// Captures a real save from shipped builds of the game, for the save fixtures (B58, ADR 0063).
//
// For each build (a merge commit on main): check it out in a worktree, build it, serve it, play a
// scripted session in Chromium with whatever debug hooks that build has, make it save (the game saves
// when the page is hidden, in every build since B21), and read the save back out of IndexedDB.
//
//   node tools/saves/capture-fixtures.mjs [--out dir] [--map harbor-city] <batch>=<commit> ...
//
// Writes <out>/<batch>[-<map>].json: the decoded save as that build wrote it. Run it from the repo
// root; it reuses this checkout's node_modules (the dependencies barely changed across builds).
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  if (i < 0) return fallback;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
};
const OUT = resolve(opt('--out', 'tests/fixtures/saves/builds'));
const MAP = opt('--map', '');
const PORT = Number(opt('--port', '4310'));
const ROOT = process.cwd();
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer(url, ms = 60_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* not up yet */
    }
    await sleep(500);
  }
  throw new Error(`server at ${url} never came up`);
}

/** The scripted session: every hook the build has, in an order that leaves a lot of state behind. */
async function play(page) {
  const call = (name, ...a) =>
    page.evaluate(
      ([n, a]) => {
        const api = window.__lastLight;
        if (!api || typeof api[n] !== 'function') return 'missing';
        try {
          api[n](...a);
          return 'ok';
        } catch (e) {
          return `threw: ${e.message}`;
        }
      },
      [name, a],
    );
  const log = [];
  const run = async (name, ...a) => log.push(`${name}: ${await call(name, ...a)}`);
  await page.keyboard.down('KeyW');
  await sleep(1500);
  await page.keyboard.up('KeyW');
  await run('giveXp', 600);
  await run('levelUp');
  await run('scoutJoin');
  await run('farmKit');
  await run('fishKit');
  await run('garageKit');
  await run('vehicleReady', 'pickup');
  await run('survivorJoin', 'medic');
  await run('arsenalKit', 'crossbow', 12);
  await run('gridFix');
  await run('tideKit');
  await run('traderVisit');
  await run('repairMast', 'relay-mast-1');
  await run('journalFind', 'campground-tapes');
  await sleep(1000);
  await run('skipTo', 'dusk');
  await sleep(1500);
  await run('skipTo', 'night');
  await sleep(2500);
  await run('clearWave');
  await run('skipTo', 'dawn');
  await sleep(1500);
  await page.keyboard.press('Escape');
  await run('skipTo', 'day');
  await run('farmGrow', 1);
  await sleep(1500);
  return log;
}

/** Makes the page save (it saves when hidden), then reads the slot's main save out of IndexedDB. */
async function readSave(page, slot) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  for (let t = 0; t < 40; t++) {
    await sleep(500);
    const bytes = await page.evaluate(
      (key) =>
        new Promise((done) => {
          const open = indexedDB.open('last-light');
          open.onerror = () => done(null);
          open.onsuccess = () => {
            const db = open.result;
            if (!db.objectStoreNames.contains('slots')) return done(null);
            const get = db.transaction('slots', 'readonly').objectStore('slots').get(key);
            get.onsuccess = () => {
              const v = get.result;
              done(v ? Array.from(v instanceof ArrayBuffer ? new Uint8Array(v) : v) : null);
            };
            get.onerror = () => done(null);
          };
        }),
      `${slot}/main`,
    );
    if (bytes) {
      const buf = Buffer.from(bytes);
      const json = buf[0] === 0x1f && buf[1] === 0x8b ? gunzipSync(buf).toString('utf8') : buf.toString('utf8');
      return JSON.parse(json);
    }
  }
  throw new Error('no save appeared in IndexedDB');
}

async function capture(batch, commit) {
  const dir = mkdtempSync(join(tmpdir(), `ll-${batch}-`));
  execFileSync('git', ['worktree', 'add', '--detach', dir, commit], { stdio: 'ignore' });
  let server;
  try {
    symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
    execFileSync('npx', ['vite', 'build', '--logLevel', 'error'], { cwd: dir, stdio: 'inherit', env: { ...process.env, CI: '1' } });
    server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: dir, stdio: 'ignore', detached: true });
    const base = `http://localhost:${PORT}`;
    await waitForServer(base);
    const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    try {
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      await context.addInitScript(() => {
        if (!localStorage.getItem('last-light.settings')) localStorage.setItem('last-light.settings', '{"contentWarningSeen":true}');
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const map = MAP ? `&map=${MAP}` : '';
      await page.goto(`${base}/?seed=7&quality=low&debug=1&flags=-audio${map}`, { timeout: 120_000 });
      await page.waitForSelector('body[data-ready=true]', { timeout: 180_000 });
      await page
        .getByRole('button', { name: 'Start' })
        .click({ timeout: 3000 })
        .catch(() => {});
      await sleep(3000);
      const log = await play(page);
      const save = await readSave(page, MAP ? `${MAP}-1` : 'slot-1');
      const name = `${batch}${MAP ? `-${MAP}` : ''}`;
      writeFileSync(join(OUT, `${name}.json`), `${JSON.stringify(save, null, 1)}\n`);
      console.info(`${name}: ${commit} day ${save.day}, ${Object.keys(save.game).length} slices; errors ${errors.length}`);
      console.info(`  ${log.filter((l) => !l.endsWith('missing')).join(', ')}`);
      if (errors.length) console.info(`  page errors: ${errors.slice(0, 3).join(' | ')}`);
    } finally {
      await browser.close();
    }
  } finally {
    if (server) {
      try {
        process.kill(-server.pid);
      } catch {
        /* gone */
      }
    }
    execFileSync('git', ['worktree', 'remove', '--force', dir], { stdio: 'ignore' });
    if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  }
}

let failed = 0;
for (const pair of args) {
  const [batch, commit] = pair.split('=');
  try {
    await capture(batch, commit);
  } catch (e) {
    failed++;
    console.info(`${batch}: FAILED ${e.message.split('\n')[0]}`);
  }
}
process.exit(failed ? 1 : 0);
