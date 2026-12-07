import type { FeatureModule } from '../app/featureModule';

/**
 * Field notes (B65, ADR 0070): a hint the first time something matters (low stamina, hunger and
 * thirst, a weapon about to break, the first Brute, Scout hurt), at most one every 90 seconds, kept
 * in the Journal. Settings › Gameplay › Hints turns them off. Off on test pages (`?seed=`, `?debug=`).
 */
export const hints: FeatureModule = {
  id: 'hints',
  description: 'Field notes (B65): a hint when something first matters, at most one every 90 s, kept in the Journal.',
  defaultEnabled: true,
  install(ctx) {
    if (!ctx.time) return; // the sandbox has no day to count
    void import('./hintsLive').then((m) => m.installHints(ctx));
  },
};
