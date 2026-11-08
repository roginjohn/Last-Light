// Renders the mockups (MOCKUP TOOLING ONLY, not game code).
// Stage 1: Three.js render shots -> ../png/renders/<out>.jpg (.png for transparent shots) + <out>.json screen anchors
// Stage 2: HTML boards (src/NN-*.html) -> ../png/NN-*.png at 1280×720
// Usage: node render.js [scale=2] [filter]   (filter matches shot outputs and board names)
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');           // tools/mockups (served: /src, /node_modules)
const OUT = path.join(ROOT, '..', '..', 'docs', 'mockups', 'png'); // images live with the docs (served as /png)
const REN = path.join(OUT, 'renders');
const SHOTS = require('./three/shotlist.json');    // [{shot, w, h, tier, out}]

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.hdr': 'application/octet-stream' };
function serve() {
  return new Promise(res => {
    const srv = http.createServer((req, rsp) => {
      const u = decodeURIComponent(req.url.split('?')[0]);
      const base = u.startsWith('/png/') ? path.dirname(OUT) : ROOT;
      const p = path.join(base, u);
      if (!p.startsWith(base) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { rsp.writeHead(404); return rsp.end(); }
      rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(rsp);
    }).listen(0, () => res(srv));
  });
}

(async () => {
  const scale = Number(process.argv[2] || 2), only = process.argv[3] || '';
  fs.mkdirSync(REN, { recursive: true });
  const srv = await serve(); const base = `http://localhost:${srv.address().port}`;
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  // Stage 1 — Three.js shots (rendered at 2× their CSS size when scale=2)
  for (const s of SHOTS.filter(s => s.out.includes(only))) {
    const ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 1 });
    const page = await ctx.newPage(); const logs = [];
    page.on('console', m => m.type() === 'error' && logs.push(m.text())); page.on('pageerror', e => logs.push(e.message));
    const W = Math.round(s.w * (scale > 1 ? 2 : 1)), H = Math.round(s.h * (scale > 1 ? 2 : 1));
    await page.setViewportSize({ width: W, height: H });
    const t0 = Date.now();
    await page.goto(`${base}/src/three/shot.html?shot=${s.shot}&w=${W}&h=${H}&tier=${s.tier || 'high'}`);
    await page.waitForFunction(() => window.__done, null, { timeout: 300000 });
    const err = await page.evaluate(() => window.__error);
    const anchors = await page.evaluate(() => window.__anchors || {});
    const k = W / s.w; for (const a in anchors) anchors[a] = anchors[a].map(v => Math.round(v / k));
    fs.writeFileSync(path.join(REN, s.out + '.json'), JSON.stringify(anchors));
    const alpha = /^(biome|portrait|boatp|base_dio|rook2:(front|three|side|back))/.test(s.shot);
    await page.screenshot(alpha ? { path: path.join(REN, s.out + '.png'), omitBackground: true } : { path: path.join(REN, s.out + '.jpg'), type: 'jpeg', quality: 90 });
    console.log(`${err || logs.length ? 'ERR ' + (err || logs.join(' | ')) : 'ok '} render ${s.out} (${Date.now() - t0} ms)`);
    await ctx.close();
  }
  // Stage 2 — boards
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: scale });
  const boards = fs.readdirSync(__dirname).filter(f => /^\d\d-.*\.html$/.test(f) && f.includes(only)).sort();
  for (const f of boards) {
    const page = await ctx.newPage(); const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.goto(`${base}/src/${f}`); await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => window.__ready !== false, null, { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT, f.replace('.html', '.png')) });
    console.log((errs.length ? 'ERR ' + errs.join(' | ') + ' ' : 'ok  ') + 'board ' + f); await page.close();
  }
  await browser.close(); srv.close();
})();
