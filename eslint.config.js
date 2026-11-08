import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', 'tools/mockups/**', 'docs/**', 'playwright-report/**', 'test-results/**'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      'max-lines': ['warn', { max: 400, skipBlankLines: true, skipComments: true }],
      complexity: ['warn', 15],
      'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // ECS stores and crowd instance buffers are typed arrays indexed in range (ADR 0003, 0006, 0008, 0009).
    // `noUncheckedIndexedAccess` still types reads as `number | undefined`; `!` is allowed here only. See ADR 0003.
    files: [
      'src/sim/**/*.ts',
      'src/render/bridge.ts',
      'src/render/crowd/**/*.ts',
      'src/render/anim/**/*.ts',
      'src/render/vfx/**/*.ts',
      'tests/scenarios/**/*.ts',
      // UI component tests query the DOM they just rendered.
      'src/ui/**/*.test.tsx',
    ],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
);
