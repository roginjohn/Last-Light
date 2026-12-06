// Smoke test of a deployed build (B60, ADR 0065): what a new player meets on the live URL.
//
//   npm run smoke:live [-- --url https://last-light-35i.pages.dev] [--sha abc1234]
//
// A fresh browser (no saves) opens the game as a player would: the content warning, Start, the HUD.
// It checks the build label shows this package's version (and the commit, with --sha), that the
// landing page, licences, manifest and service worker are served, and that the page threw nothing.
// It exits non-zero on any failure. It touches no one's saves: the browser context is thrown away.
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i < 0 ? fallback : args[i + 1];
};
const BASE = opt('--url', 'https://last-light-35i.pages.dev').replace(/\/$/, '');
const SHA = opt('--sha', '');
const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.info(`${ok ? '✔' : '✖'} ${name}${detail ? ` · ${detail}` : ''}`);
};

for (const [path, type] of [
  ['/about/', 'text/html'],
  ['/about/shots/night-horde.jpg', 'image/jpeg'],
  ['/THIRD_PARTY_LICENSES.txt', 'text/plain'],
  ['/manifest.webmanifest', ''],
  ['/sw.js', 'javascript'],
]) {
  const res = await fetch(BASE + path).catch((e) => ({ ok: false, status: String(e), headers: new Headers() }));
  const ct = res.headers.get('content-type') ?? '';
  check(`GET ${path}`, res.ok && ct.includes(type), `${res.status} ${ct}`);
}

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/`);
  const warning = page.getByRole('alertdialog', { name: 'Before you play' });
  await warning.waitFor({ timeout: 120_000 });
  check('content warning on a first visit', true);
  await page.getByRole('button', { name: 'Start' }).click();
  await page.locator('#ui .ll-vitals').waitFor({ timeout: 120_000 });
  check('Start opens the game (HUD up)', true);
  const label = (await page.locator('#build').textContent())?.trim() ?? '';
  check(`build label shows v${version}`, label.includes(`v${version}`), label);
  if (SHA) check(`build label shows ${SHA}`, label.includes(SHA));
  await page.waitForTimeout(3000);
  check('no page errors', errors.length === 0, errors.join('; '));
  await context.close();
} catch (e) {
  check('game boots', false, String(e));
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok).length;
console.info(failed ? `smoke: ${failed} failed` : `smoke: all ${results.length} passed on ${BASE}`);
process.exit(failed ? 1 : 0);
