import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';
import pkg from './package.json' with { type: 'json' };
import { contentPlugin } from './tools/build/contentPlugin';
import { licensesPlugin } from './tools/build/licensesPlugin';
import { swPlugin } from './tools/build/swPlugin';

// Commit shown in the in-game build label. Cloudflare Pages and GitHub Actions both expose it.
function commitSha(): string {
  const fromEnv = process.env.CF_PAGES_COMMIT_SHA ?? process.env.GITHUB_SHA;
  if (fromEnv) return fromEnv.slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD').toString().trim();
  } catch {
    return 'local';
  }
}

export default defineConfig({
  base: './',
  plugins: [contentPlugin(), licensesPlugin(), swPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_COMMIT__: JSON.stringify(commitSha()),
    __APP_BUILT_AT__: JSON.stringify(new Date().toISOString()),
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    sourcemap: true,
    chunkSizeWarningLimit: 1100, // the one startup chunk (ADR 0028); the size budget measures it compressed
    rolldownOptions: {
      output: {
        // Everything loaded before play goes in one chunk. Left to itself the bundler splits code
        // shared with lazy chunks into small startup chunks, which compress worse.
        codeSplitting: { groups: [{ name: 'game', tags: ['$initial'] }] },
      },
    },
  },
  // Preact JSX (the UI, B11).
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  server: { port: 5173 },
});
