// Reports files in public/ that nothing references (BUILD_PLAN.md §8.2).
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative, basename, dirname } from 'node:path';

const ALWAYS_USED = new Set(['_headers', '_redirects', 'favicon.svg', 'robots.txt']);
const files = [];
const walk = (d) => {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p);
    else files.push(p);
  }
};
if (existsSync('public')) walk('public');

const sources = [];
const collect = (d) => {
  if (!existsSync(d)) return;
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) collect(p);
    else sources.push(readFileSync(p, 'utf8'));
  }
};
collect('src');
sources.push(readFileSync('index.html', 'utf8'));
// The web app manifest references its icons (M1).
if (existsSync('public/manifest.webmanifest')) sources.push(readFileSync('public/manifest.webmanifest', 'utf8'));
const haystack = sources.join('\n');

// Static pages in public/ (B60: the landing page at about/) are entry points, and their own links
// (relative to the page) count as references.
const pages = files.filter((f) => f.endsWith('.html'));
const posix = (p) => p.replace(/\\/g, '/');
const usedByPage = (f) => pages.some((pg) => readFileSync(pg, 'utf8').includes(posix(relative(dirname(pg), f))));

const unused = files.filter(
  (f) => !ALWAYS_USED.has(basename(f)) && !pages.includes(f) && !haystack.includes(posix(relative('public', f))) && !usedByPage(f),
);
for (const f of unused) console.error(`✖ unused asset: ${f}`);
console.info(`unused-assets: ${unused.length} unused of ${files.length}`);
process.exit(unused.length ? 1 : 0);
