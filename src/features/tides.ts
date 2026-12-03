import type { FeatureModule } from '../app/featureModule';

/**
 * Horde Tides (B47, GAME_PLAN §15.2, mockup 29): crowds of 100–300 that move like weather across the
 * map's tile graph. Rook can't kill one, but he can steer it: lures (fireworks, a looping radio, a
 * pumpkin pile, a car alarm, a horn), the river (bridges are the only crossings; blow one), and the
 * grid's lights at night. The radio forecasts them; the Millbrook water tower spots them. One that
 * reaches home is tonight's horde.
 */
export const tides: FeatureModule = {
  id: 'tides',
  description:
    'Horde Tides (B47): crowds on the tile graph steered by lures, rivers, bridges and lit zones; radio forecast and lookout; blowing and rebuilding bridges; bodies near Rook; a tide at home is the night.',
  defaultEnabled: true,
  install(ctx) {
    // The whole feature (its sim, models, map overlay and text) loads after startup.
    void import('./tidesLive').then((m) => m.installTides(ctx));
  },
};
