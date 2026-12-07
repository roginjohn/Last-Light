import type { FeatureModule } from '../app/featureModule';

/**
 * The Pinewood tutorial (B59, GAME_PLAN §19, ADR 0064): the first day teaches moving, searching,
 * crafting and building, and the first night is the test. Boot turns this flag off for test and
 * scenario pages (a `?seed=`) and for other maps; `?flags=tutorial` turns it back on.
 */
export const tutorial: FeatureModule = {
  id: 'tutorial',
  description: 'Pinewood tutorial (B59): a coach card for the first day and night. Skippable; Help replays it.',
  defaultEnabled: true,
  install(ctx) {
    if (!ctx.time) return; // the sandbox has no day or night
    void import('./tutorialLive').then((m) => m.installTutorial(ctx));
  },
};

/**
 * The page's flag overrides with the tutorial's gate first: off unless this is Pinewood in a real game
 * (no `?seed=` test page), so `?flags=tutorial` can still turn it on. `?features=` is the same list
 * (B62: how a preview turns on a system that is off by default, e.g. `?features=+horses`).
 */
export function withTutorialGate(params: URLSearchParams, map: string): string {
  const wanted = map === 'pinewood' && !params.has('seed');
  return [wanted ? '' : '-tutorial', params.get('flags') ?? '', params.get('features') ?? ''].filter(Boolean).join(',');
}
