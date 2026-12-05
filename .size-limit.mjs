import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { brotliCompressSync } from 'node:zlib';

/**
 * Startup JS is exactly what dist/index.html loads before play: its entry script and every chunk
 * it modulepreloads (the entry's static imports, which Vite lists there). Shared chunks the
 * bundler splits out of the entry count too, so a split can't hide startup code from the budget.
 */
function startupFiles() {
  const html = 'dist/index.html';
  if (!existsSync(html)) return ['dist/assets/index-*.js'];
  const tags =
    readFileSync(html, 'utf8').match(/<(?:script[^>]*type="module"[^>]*src|link[^>]*rel="modulepreload"[^>]*href)="[^"]+"/g) ?? [];
  return tags.map((t) => 'dist/' + t.slice(t.lastIndexOf('="') + 2, -1).replace(/^\.\//, ''));
}

/** The biggest chunk players load after startup (not the worker, dev tools or the High-tier post pass). */
function largestLazy() {
  const dir = 'dist/assets';
  if (!existsSync(dir)) return ['dist/assets/index-*.js'];
  const skip = new Set(startupFiles().map((f) => f.replace(/^dist\/assets\//, '')));
  const files = readdirSync(dir).filter(
    (f) => f.endsWith('.js') && !skip.has(f) && !/^(tile\.worker|post|mapEditor|lookdev|animViewer|debugOverlay|tunePanel)-/.test(f),
  );
  const packed = (f) => brotliCompressSync(readFileSync(`${dir}/${f}`)).length;
  const sizes = new Map(files.map((f) => [f, packed(f)]));
  files.sort((a, b) => sizes.get(b) - sizes.get(a));
  return files.length ? [`${dir}/${files[0]}`] : ['dist/assets/index-*.js'];
}

/** Chunks only the dev tools load (never in play). */
const DEV = ['mapEditor', 'lookdev', 'animViewer', 'debugOverlay', 'tunePanel'];

export default [
  {
    name: 'Startup JS (index.html entry + its modulepreloads, brotli)',
    path: startupFiles(),
    // B49 (ADR 0054): 250 → 262 kB, approved; vehicles still load after startup.
    limit: '262 kB',
  },
  {
    name: 'All JS players can load (incl. lazy chunks: menus, High-tier post; brotli)',
    path: ['dist/assets/*.js', '!dist/assets/tile.worker-*.js', ...DEV.map((d) => `!dist/assets/${d}-*.js`)],
    // B38 (ADR 0043): 340 → 360 kB; B40 (ADR 0045): 420 kB, with each lazy chunk capped below instead.
    // Everything past startup loads after play begins, a chunk at a time, when it's first needed;
    // startup (above) is what a player waits for. B49 (ADR 0054): 420 → 520 kB, approved, for M5's last batches.
    limit: '520 kB',
  },
  {
    // B40 (ADR 0045): no single lazy chunk may grow past this: a feature loads in a beat, not a stall.
    name: 'Largest lazy chunk (the High-tier post pass excepted; brotli)',
    path: largestLazy(),
    // B49 (ADR 0054): 10 → 12 kB.
    limit: '12 kB',
  },
  {
    // B35 (ADR 0040): tools that only load behind ?editor=1, ?lookdev=, ?anim=, ?debug=1.
    name: 'Dev tools (map editor, look-dev, animation viewer, debug overlay, tuning panel; brotli)',
    path: DEV.map((d) => `dist/assets/${d}-*.js`),
    limit: '14 kB',
  },
  {
    name: 'Tile worker (its own copy of three.js, loaded beside the game; brotli)',
    path: 'dist/assets/tile.worker-*.js',
    // B49 (ADR 0054): 60 → 72 kB (the shipyard's props build here).
    limit: '72 kB',
  },
  {
    // B55 (ADR 0060): the offline worker, registered once play has started; mostly its list of files.
    name: 'Service worker (B55: offline-ready, registered after startup; brotli)',
    path: 'dist/sw.js',
    limit: '8 kB',
  },
  {
    name: 'Audio (B29: sounds, ambience and music; AAC, loaded after startup)',
    path: 'dist/audio/*.m4a',
    brotli: false,
    gzip: false,
    limit: '4 MB',
  },
];
