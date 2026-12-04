import type { FeatureModule } from '../app/featureModule';

/**
 * The combat toolkit (B50, GAME_PLAN §6): bows, crossbows, slingshots and guns in Rook's second
 * hand, throwables, weapon mods, and the forge that makes the late ones.
 */
export const arsenal: FeatureModule = {
  id: 'arsenal',
  description: 'The combat toolkit (B50): ranged weapons on the swap key, throwables, weapon mods and the forge.',
  defaultEnabled: true,
  install(ctx) {
    // The whole feature (its sim, the weapons' models and the text) loads after startup.
    if (ctx.content.balance.arsenal) void import('./arsenalLive').then((m) => m.installArsenal(ctx));
  },
};
