import type { FeatureModule } from '../app/featureModule';

/**
 * The Pinewood tutorial (B59, GAME_PLAN §19, ADR 0064; Tutorial 2.0, B65, ADR 0070): Days 1–3 teach
 * what kills new players, and the first night is the test. Boot turns this flag off for test and
 * scenario pages (a `?seed=`) and for other maps; `?flags=tutorial` turns it back on.
 */
export const tutorial: FeatureModule = {
  id: 'tutorial',
  description:
    'Pinewood tutorial (B59; Tutorial 2.0, B65): a coach card and the objective line across Days 1–3. Skippable; Help replays it.',
  defaultEnabled: true,
  install(ctx) {
    if (!ctx.time) return; // the sandbox has no day or night
    void import('./tutorialLive').then((m) => m.installTutorial(ctx));
  },
};

/**
 * The page's flag overrides with its gates first: the tutorial only in a real Pinewood game (no
 * `?seed=` test page); the opening and the field notes (B65) off on test pages (`?seed=`, `?debug=`).
 * `?flags=tutorial` (or `opening`, `hints`) still turns them on. `?features=` is the same list (B62:
 * how a preview turns on a system that is off by default, e.g. `?features=+horses`).
 */
export function withPageGates(params: URLSearchParams, map: string): string {
  const wanted = map === 'pinewood' && !params.has('seed');
  const test = params.has('seed') || params.has('debug');
  return [wanted ? '' : '-tutorial', test ? '-opening,-hints' : '', params.get('flags') ?? '', params.get('features') ?? '']
    .filter(Boolean)
    .join(',');
}
