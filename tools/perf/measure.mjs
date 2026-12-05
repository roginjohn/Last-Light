// The perf pass's measurements (B58, docs/PERFORMANCE.md): the heavy scenes on every quality tier.
//
//   npm run build && npm run preview &   (port 4173)
//   node tools/perf/measure.mjs [--tiers low,mobile] [--scenes big-night] [--profile] [--breakdown]
//
// For each scene and tier it records what CI can count (draw calls, triangles, geometries, textures,
// heap) and what the main thread spends: script time per frame (the game's frame, sim included) and
// the sim's time per tick. Real frame rates come from devices (`?bench=1`); CI's GPU is software.
// --profile adds a CPU profile of each scene's main thread and prints its hottest functions (named
// through the build's source maps); --breakdown prints where one frame's draw calls go.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i < 0 ? fallback : args[i + 1];
};
const BASE = opt('--base', 'http://localhost:4173');
const TIERS = opt('--tiers', 'low,mobile,medium,high').split(',');
const PROFILE = args.includes('--profile');
const BREAKDOWN = args.includes('--breakdown');
// Small, as the CI budget scenes: what is drawn depends on the view, not the pixels, and the GPU here is software.
const VIEWPORT = { width: 640, height: 360 };

/** Each scene: the URL, what to do once it's up, and how long to let it run before measuring (game seconds). */
const SCENES = {
  'home-day': { url: '?time=day', settle: 4 },
  'far-view': { url: '?time=day', settle: 4, zoomOut: true },
  'big-night': { url: '?time=night&day=7', settle: 25 },
  'late-night': { url: '?time=night&day=21', settle: 25, hooks: [['levelUp'], ['levelUp'], ['levelUp'], ['gridFix']] },
  'harbor-day': { url: '?map=harbor&time=day', settle: 4 },
  'harbor-night': { url: '?map=harbor&time=night&day=7', settle: 25 },
  'crowd-300': { url: '?spawns=crowd-300', settle: 3, zoomOut: true },
};
const ONLY = opt('--scenes', Object.keys(SCENES).join(',')).split(',');

const stats = (page) => page.evaluate(() => window.__lastLight.stats());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function measure(browser, scene, tier) {
  const s = SCENES[scene];
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addInitScript(() => localStorage.setItem('last-light.settings', '{"contentWarningSeen":true}'));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/${s.url}&debug=1&seed=7&quality=${tier}&flags=-audio`, { timeout: 120_000 });
  await page.waitForSelector('body[data-ready=true]', { timeout: 180_000 });
  await page
    .getByRole('button', { name: 'Start' })
    .click({ timeout: 3000 })
    .catch(() => {});
  await page.waitForFunction(() => (window.__lastLight?.stats().tick ?? 0) > 5, null, { timeout: 120_000 });
  for (const [name, ...a] of s.hooks ?? []) await page.evaluate(([n, a]) => window.__lastLight[n](...a), [name, a]);
  if (s.zoomOut) {
    await page.mouse.move(VIEWPORT.width / 2, VIEWPORT.height / 2);
    for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 400);
  }
  // Let it run for `settle` seconds of game time (60 ticks a second), however slow this machine is.
  const t0 = (await stats(page)).tick;
  const end = Date.now() + 240_000;
  while ((await stats(page)).tick < t0 + s.settle * 60 && Date.now() < end) await sleep(250);

  const cdp = await context.newCDPSession(page);
  if (PROFILE) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
  }
  // Sample the stats a few times over two seconds (frameMs is already smoothed by the game).
  const samples = [];
  for (let i = 0; i < 8; i++) {
    await sleep(250);
    samples.push(await stats(page));
  }
  const avg = (f) => samples.reduce((a, x) => a + f(x), 0) / samples.length;
  const last = samples[samples.length - 1];
  const heapMB = await page.evaluate(() => (performance.memory?.usedJSHeapSize ?? 0) / 2 ** 20);
  let hot = [];
  if (PROFILE) {
    const { profile } = await cdp.send('Profiler.stop');
    hot = hottest(profile);
  }
  if (BREAKDOWN) {
    const draws = await page.evaluate(() => window.__lastLight.drawBreakdown());
    hot.push(
      `draws by object: ${Object.entries(draws)
        .map(([k, n]) => `${k} ${n}`)
        .join(', ')}`,
    );
  }
  const row = {
    scene,
    tier,
    frameMs: avg((x) => x.frameMs),
    simMs: avg((x) => x.simMsPerTick),
    draws: last.drawCalls,
    tris: last.triangles,
    entities: last.entities,
    geometries: last.debug['render.geometries'],
    textures: last.debug['render.textures'],
    scale: last.debug['render.scale'] ?? 1,
    heapMB,
    errors: errors.length,
    hot,
  };
  await context.close();
  return row;
}

/** Source maps of the served build (dist/assets/*.map), to name profile frames by source file and line. */
const maps = new Map();
function where(f) {
  const file = f.url.split('/').pop() ?? '';
  if (!maps.has(file)) {
    const path = join('dist/assets', `${file}.map`);
    maps.set(file, file && existsSync(path) ? new TraceMap(readFileSync(path, 'utf8')) : null);
  }
  const map = maps.get(file);
  if (!map) return `${f.functionName || '(anonymous)'} ${file}:${f.lineNumber + 1}`;
  const o = originalPositionFor(map, { line: f.lineNumber + 1, column: Math.max(0, f.columnNumber) });
  if (!o.source) return `${f.functionName || '(anonymous)'} ${file}:${f.lineNumber + 1}`;
  const src = o.source.replace(/^(\.\.\/)+/, '').replace(/^node_modules\//, '');
  return `${o.name ?? f.functionName ?? '(anonymous)'} ${src}:${o.line}`;
}

/** The functions with the most self time in a CPU profile (idle and the profiler itself left out). */
function hottest(profile, n = 12) {
  const self = new Map();
  const dt = (profile.endTime - profile.startTime) / profile.samples.length / 1000;
  const byId = new Map(profile.nodes.map((node) => [node.id, node]));
  for (const id of profile.samples) {
    const f = byId.get(id).callFrame;
    if (['(idle)', '(program)', '(garbage collector)'].includes(f.functionName) && f.url === '') {
      if (f.functionName !== '(garbage collector)') continue;
    }
    const key = f.url ? where(f) : f.functionName || '(anonymous)';
    self.set(key, (self.get(key) ?? 0) + dt);
  }
  const total = [...self.values()].reduce((a, b) => a + b, 0);
  return [...self.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([k, ms]) => `${((100 * ms) / total).toFixed(1)}% ${k}`);
}

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const rows = [];
for (const scene of ONLY)
  for (const tier of TIERS) {
    try {
      const r = await measure(browser, scene, tier);
      rows.push(r);
      console.info(
        `${scene.padEnd(13)} ${tier.padEnd(7)} frame ${r.frameMs.toFixed(1)} ms · sim ${r.simMs.toFixed(2)} ms/tick · ${r.draws} draws · ${(r.tris / 1000).toFixed(1)}k tris · ${r.entities} ents · ${r.geometries} geo · ${r.textures} tex · heap ${r.heapMB.toFixed(0)} MB${r.errors ? ` · ${r.errors} errors` : ''}`,
      );
      for (const h of r.hot) console.info(`    ${h}`);
    } catch (e) {
      console.info(`${scene} ${tier}: FAILED ${e.message.split('\n')[0]}`);
    }
  }
await browser.close();
console.info(JSON.stringify(rows.map((r) => ({ ...r, hot: undefined }))));
