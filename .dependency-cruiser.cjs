/**
 * Architecture rules (BUILD_PLAN.md §4.3). CI fails on any violation.
 * Folders that don't exist yet are fine: the rules apply as soon as they do.
 */
const layer = (name) => `^src/${name}/`;
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Circular imports make modules impossible to reason about.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'core-is-leaf',
      severity: 'error',
      comment: 'core/ depends on nothing else in src.',
      from: { path: layer('core') },
      to: { path: '^src/', pathNot: layer('core') },
    },
    {
      name: 'content-is-data',
      severity: 'error',
      comment: 'content/ is pure data + schemas.',
      from: { path: layer('content') },
      to: { path: ['^src/(sim|world|render|ui|audio|app|save|dev|assets|platform)/', 'node_modules/three'] },
    },
    {
      name: 'sim-is-pure',
      severity: 'error',
      comment: 'Simulation never imports Three.js, UI, audio, render or app code.',
      from: { path: layer('sim') },
      to: {
        path: ['node_modules/three', 'node_modules/preact', 'node_modules/howler', '^src/(render|ui|audio|app|save|dev|assets|platform)/'],
      },
    },
    {
      name: 'world-no-presentation',
      severity: 'error',
      from: { path: layer('world') },
      to: { path: ['^src/(render|ui|audio|app|dev)/', 'node_modules/preact'] },
    },
    { name: 'render-no-ui-save', severity: 'error', from: { path: layer('render') }, to: { path: '^src/(ui|save|app|dev)/' } },
    {
      name: 'ui-no-three-or-sim',
      severity: 'error',
      from: { path: layer('ui') },
      to: { path: ['node_modules/three', '^src/(sim|render|world|save|dev)/'] },
    },
    { name: 'audio-no-sim-render', severity: 'error', from: { path: layer('audio') }, to: { path: '^src/(sim|render|ui|world|dev)/' } },
    {
      name: 'dev-is-dev-only',
      severity: 'error',
      comment: 'Nothing outside dev/ (and main.ts in dev mode) may import dev tools.',
      from: { pathNot: ['^src/dev/', '^src/main\\.ts$'] },
      to: { path: layer('dev') },
    },
    {
      name: 'no-test-imports-in-src',
      severity: 'error',
      from: { path: '^src/', pathNot: '\\.test\\.tsx?$' },
      to: { path: '\\.test\\.tsx?$' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: { exportsFields: ['exports'], conditionNames: ['import', 'require', 'node', 'default'] },
  },
};
