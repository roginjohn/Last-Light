import type { FeatureModule } from '../app/featureModule';

/**
 * The full zombie roster (B45, GAME_PLAN §7, mockup 10): Crawlers hiding in the grass, Screamers
 * calling the crowd, Bloaters bursting into toxic clouds, armored walkers from night 15, Screamer
 * packs from night 20, the boss's escorts from night 25 (the director plans them), roaming hordes on
 * the map, and the field guide on the Character page.
 */
export const roster: FeatureModule = {
  id: 'roster',
  description:
    'The full zombie roster (B45): Crawler ambushes (light and Scout reveal them), Screamer shrieks (kill them quietly and fast), Bloater toxic clouds (kill them away from you; the gas mask), roaming hordes on the map, the radio warning as zombies change, and the field guide.',
  defaultEnabled: true,
  install(ctx) {
    // The whole feature (its sim, models and text) loads after startup.
    void import('./rosterLive').then((m) => m.installRoster(ctx));
  },
};
