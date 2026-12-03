import type { FeatureModule } from '../app/featureModule';

/**
 * Signature sites (B48, GAME_PLAN §4.2): the Millbrook police station and the water treatment plant,
 * set pieces mostly inside, each with a lock-and-key route, a teach room before its test room, and a
 * safe room with a bar and a cot. Their reward at the end: the armory's riot vest, and the plant's
 * water in the stash every dawn.
 */
export const sites: FeatureModule = {
  id: 'sites',
  description:
    'Signature sites (B48): the police station and the water plant; lock-and-key routes, teach-then-test rooms, safe rooms with a bar and a cot, residents, rewards.',
  defaultEnabled: true,
  install(ctx) {
    // The whole feature (its sim, models and text) loads after startup.
    void import('./sitesLive').then((m) => m.installSites(ctx));
  },
};
