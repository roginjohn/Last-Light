import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { build, type Plugin } from 'vite';
import type { PrecacheEntry } from '../../src/platform/offline/swCore';

/** Not served to the game: source maps, host config, the worker itself, the landing page (B60: a web page, not the app). */
const SKIP = [/\.map$/, /^_headers$/, /^sw\.js$/, /^about\//];
/** Fine to fetch later (the first time a sound plays) if the install can't get them. */
const OPTIONAL = [/^audio\//];

const hash = (data: Buffer | string) => createHash('sha256').update(data).digest('hex').slice(0, 12);

function files(dir: string, root = dir): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path, root) : [relative(root, path).split('\\').join('/')];
  });
}

/** The worker's file list for a built `dist`: every served file with a hash of its bytes, index first. */
export function precacheList(outDir: string): PrecacheEntry[] {
  return files(outDir)
    .filter((f) => !SKIP.some((r) => r.test(f)))
    .sort((a, b) => (a === 'index.html' ? -1 : b === 'index.html' ? 1 : a.localeCompare(b)))
    .map((url) => {
      const e: PrecacheEntry = { url, rev: hash(readFileSync(join(outDir, url))) };
      if (OPTIONAL.some((r) => r.test(url))) e.optional = true;
      return e;
    });
}

/**
 * Offline-ready app (B55, ADR 0060): after the build, writes `dist/sw.js` from
 * `src/platform/offline/sw.ts` with the build's file list and a version that changes when any file does.
 */
export function swPlugin(): Plugin {
  let outDir = 'dist';
  let root = process.cwd();
  return {
    name: 'last-light-sw',
    apply: 'build',
    configResolved(c) {
      root = c.root;
      outDir = resolve(c.root, c.build.outDir);
    },
    async closeBundle() {
      const list = precacheList(outDir);
      const version = hash(list.map((e) => `${e.url} ${e.rev}`).join('\n'));
      await build({
        configFile: false,
        root,
        logLevel: 'warn',
        publicDir: false,
        define: { __SW_VERSION__: JSON.stringify(version), __SW_PRECACHE__: JSON.stringify(list) },
        build: {
          outDir,
          emptyOutDir: false,
          copyPublicDir: false,
          sourcemap: false,
          target: 'es2022',
          lib: { entry: resolve(root, 'src/platform/offline/sw.ts'), formats: ['iife'], name: 'lastLightSw', fileName: () => 'sw.js' },
        },
      });
    },
  };
}
