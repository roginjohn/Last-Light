import { existsSync, readFileSync } from 'node:fs';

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

export default [
  {
    name: 'Startup JS (index.html entry + its modulepreloads, brotli)',
    path: startupFiles(),
    limit: '250 kB',
  },
  {
    name: 'All JS incl. lazy chunks (menus, High-tier post, dev tools; brotli)',
    path: ['dist/assets/*.js', '!dist/assets/tile.worker-*.js'],
    limit: '340 kB',
  },
  {
    name: 'Tile worker (its own copy of three.js, loaded beside the game; brotli)',
    path: 'dist/assets/tile.worker-*.js',
    limit: '60 kB',
  },
  {
    name: 'Audio (B29: sounds, ambience and music; AAC, loaded after startup)',
    path: 'dist/audio/*.m4a',
    brotli: false,
    gzip: false,
    limit: '4 MB',
  },
];
