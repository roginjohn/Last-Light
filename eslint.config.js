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
    // ECS stores are typed arrays sized to MAX_ENTITIES, so an entity id is always in range.
    // `noUncheckedIndexedAccess` still types reads as `number | undefined`; `!` is allowed here only. See ADR 0003.
    files: ['src/sim/**/*.ts', 'src/render/bridge.ts', 'tests/scenarios/**/*.ts'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
);
