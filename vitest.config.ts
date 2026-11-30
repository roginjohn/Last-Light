import { defineConfig } from 'vitest/config';
import { contentPlugin } from './tools/build/contentPlugin';

export default defineConfig({
  plugins: [contentPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify('0.0.0-test'),
    __APP_COMMIT__: JSON.stringify('test'),
    __APP_BUILT_AT__: JSON.stringify('2026-01-01T00:00:00.000Z'),
  },
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'tests/scenarios/**/*.test.ts', 'tools/**/*.test.ts'],
    environment: 'node',
    setupFiles: ['tests/setup.ts'],
  },
});
