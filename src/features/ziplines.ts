import type { FeatureModule } from '../app/featureModule';

/**
 * Ziplines (B52, GAME_PLAN §4.4): one-way cables down from Harbor City's rooftops. Only on a map that
 * has them; the sim, the cables' models and the text load after startup.
 */
export const ziplines: FeatureModule = {
  id: 'ziplines',
  description: 'Ziplines (B52): hold E at a line’s top to ride it down. Only on maps that have them (Harbor City).',
  defaultEnabled: true,
  install(ctx) {
    const map = ctx.content.maps.has(ctx.content.balance.world.map) ? ctx.content.maps.get(ctx.content.balance.world.map) : null;
    if (map && map.ziplines.length > 0) void import('./ziplinesLive').then((m) => m.installZiplines(ctx));
  },
};
