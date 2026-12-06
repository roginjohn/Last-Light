// Screenshots and trailer clips for the landing page and store pages (B60, ADR 0065).
//
//   npm run build && node tools/release/capture.mjs [--out public/about/shots] [--clips dir] [--only name,...]
//
// Serves the built `dist` (vite preview), plays a few scripted scenes on test pages (`?seed=`, so no
// saves are touched) with the debug hooks, and writes a JPEG per scene. With --clips it also records
// each scene as a WebM clip (raw material for a trailer: the headless renderer is slow, so clips run
// at whatever frame rate this machine manages).
import { spawn } from 'node:child_process';
import { mkdirSync, renameSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i < 0 ? fallback : args[i + 1];
};
const OUT = resolve(opt('--out', 'public/about/shots'));
const CLIPS = opt('--clips', '');
const ONLY = opt('--only', '')?.split(',').filter(Boolean) ?? [];
const PORT = Number(opt('--port', '4311'));
const BASE = `http://localhost:${PORT}`;
const SIZE = { width: 1600, height: 900 };
mkdirSync(OUT, { recursive: true });
if (CLIPS) mkdirSync(resolve(CLIPS), { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = (page, body) => page.evaluate(`(async (a) => { ${body} })(window.__lastLight)`);
const hideHud = (page) => page.addStyleTag({ content: '#ui, #fx-overlay, #debug-overlay, #build { visibility: hidden !important; }' });
const hideDebug = (page) => page.addStyleTag({ content: '#debug-overlay, #build { display: none !important; }' });
/** Zooms the camera out (positive) or in with the mouse wheel over the middle of the view. */
async function zoom(page, dy) {
  await page.mouse.move(SIZE.width / 2, SIZE.height / 2);
  for (let i = 0; i < Math.abs(dy) / 100; i++) await page.mouse.wheel(0, Math.sign(dy) * 100);
  await sleep(1500);
}

async function boot(page, query) {
  await page.goto(`${BASE}/?debug=1&seed=7&quality=high${query}`);
  await page.locator('#ui .ll-vitals').waitFor({ timeout: 120_000 });
  await hideDebug(page);
  await sleep(4000);
}

/** Each scene: the page query and what to do before the picture. `hud` keeps the HUD in the shot. */
const SCENES = {
  'home-day': {
    query: '',
    async run(page) {
      await api(page, 'a.scoutJoin();');
      await zoom(page, 300);
      await sleep(5000);
      await hideHud(page);
    },
  },
  'night-horde': {
    query: '',
    async run(page) {
      await api(page, "a.skipTo('dusk'); await new Promise((r) => setTimeout(r, 1500)); a.skipTo('night');");
      await sleep(3000);
      await page.keyboard.press('KeyL'); // the flashlight
      await api(
        page,
        "for (const [x, z] of [[4,3],[5,1],[3,5],[6,4],[2,6],[5,-2]]) a.spawnZombie('walker', x, z); a.spawnZombie('brute', 7, 2);",
      );
      await sleep(2500);
      await hideHud(page);
    },
  },
  'day-hud': {
    query: '',
    hud: true,
    async run(page) {
      await api(page, 'a.scoutJoin();');
      await sleep(3000);
    },
  },
  'build-mode': {
    query: '',
    hud: true,
    async run(page) {
      await page.keyboard.press('KeyB');
      await sleep(4000);
    },
  },
  'harbor-city': {
    query: '&map=harbor',
    async run(page) {
      await zoom(page, 1500);
      await sleep(5000);
      await hideHud(page);
    },
  },
  'pickup-truck': {
    query: '',
    async run(page) {
      await api(page, "a.vehicleReady('pickup');");
      await sleep(5000);
      await hideHud(page);
    },
  },
};

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
try {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(BASE)).ok) break;
    } catch {
      /* not up yet */
    }
    await sleep(1000);
  }
  const browser = await chromium.launch();
  for (const [name, scene] of Object.entries(SCENES)) {
    if (ONLY.length && !ONLY.includes(name)) continue;
    const context = await browser.newContext({
      viewport: SIZE,
      storageState: {
        cookies: [],
        origins: [{ origin: BASE, localStorage: [{ name: 'last-light.settings', value: '{"contentWarningSeen":true}' }] }],
      },
      ...(CLIPS ? { recordVideo: { dir: resolve(CLIPS), size: SIZE } } : {}),
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await boot(page, scene.query);
    await scene.run(page);
    await sleep(800);
    await page.screenshot({ path: join(OUT, `${name}.jpg`), type: 'jpeg', quality: 84 });
    const video = page.video();
    await context.close();
    if (video) renameSync(await video.path(), join(resolve(CLIPS), `${name}.webm`));
    console.info(`${name}: ${errors.length ? errors.join('; ') : 'ok'}`);
  }
  await browser.close();
} finally {
  server.kill();
}
