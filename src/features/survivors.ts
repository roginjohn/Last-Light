import type { FeatureModule } from '../app/featureModule';

/**
 * Survivors (B40, GAME_PLAN §8.5): distress calls on the radio bring people to live at the base,
 * one to a bunk; each has a role whose work lands at dawn (walls, healing, meals, a guard at night,
 * finds, crops, fish). They eat and sleep; neglected or hurt they do half, and they never leave.
 * The sim, the figures, the prompts and the roster load after startup (their save slice waits).
 */
export const survivors: FeatureModule = {
  id: 'survivors',
  description:
    'Survivors (B40): answer distress calls, house them in bunks; seven roles work at the base, with dawn effects, needs, mood and injuries.',
  defaultEnabled: true,
  install(ctx) {
    void import('./survivorsLive').then((m) => m.installSurvivors(ctx));
  },
};
