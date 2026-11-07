// Renders every mockup HTML page in this folder to ../png/*.png (1280×720 @2x).
// Usage: node render.js [scale] [only-substring]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

(async () => {
  const scale = Number(process.argv[2] || 2);
  const only = process.argv[3] || '';
  const outDir = path.join(__dirname, '..', 'png');
  fs.mkdirSync(outDir, { recursive: true });
  const pages = fs.readdirSync(__dirname).filter(f => /^\d\d-.*\.html$/.test(f) && f.includes(only)).sort();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: scale });
  for (const f of pages) {
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.goto('file://' + path.join(__dirname, f));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    const out = path.join(outDir, f.replace('.html', '.png'));
    await page.screenshot({ path: out });
    console.log((errs.length ? 'ERR ' + errs.join(' | ') + ' ' : 'ok  ') + out);
    await page.close();
  }
  await browser.close();
})();
