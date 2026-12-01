import type { FeatureModule } from '../app/featureModule';

/**
 * Fishing (B27, GAME_PLAN §12, D8, mockup 28): with a rod, E (or the context button) at deep
 * water casts; a bite shows "Bite!", E hooks it, then holding E reels against the tension bar.
 * Quick fishing (a setting) skips the bar. Catches go to the bag and the fish log (Character page).
 */
export const fishing: FeatureModule = {
  id: 'fishing',
  description:
    'Fishing (B27): a rod made by hand, bait (worms dug from wet ground, fish chunks), casting from any shore or the Mirror Lake pier, a tension-bar fight (or quick fishing), lake and river species with a rare golden carp at dawn and dusk, junk with loot, the fish log, and a smoker for smoked fish.',
  defaultEnabled: true,
  install(ctx) {
    // B39: the whole feature (its sim, models, prompts and text) loads after startup.
    void import('./fishingLive').then((m) => m.installFishing(ctx));
  },
};
