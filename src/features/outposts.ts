import type { FeatureModule } from '../app/featureModule';
import { getBase } from '../sim/base';
import { getInventory } from '../sim/inventory';
import type { Outposts } from '../sim/outposts/handle';
import { playerOf } from '../sim/player';

/**
 * Outposts, fast travel and the siege report (B38, GAME_PLAN §8.4): claimable camps across the map,
 * each with a bed, a stash and room for a few walls; by day the map's fast travel goes between them
 * and home. Away at night, the home's siege is simulated and reported at dawn. The sim, the camps'
 * models, the prompts and the text all load in chunks after startup (their save slice waits).
 */
export const outposts: FeatureModule = {
  id: 'outposts',
  description:
    'Outposts (B38): claim camps across the map (bed, stash, a few walls), sleep through a night away while the home’s siege is simulated, fast travel by day.',
  defaultEnabled: true,
  install({ sim, content, scene, hud, onFrame, groundHeight, debugValue }) {
    const base = getBase(sim),
      inv = getInventory(sim),
      rook = playerOf(sim);
    if (!base || !inv || !rook || !content.balance.outposts) return;
    let o: Outposts | null = null;
    let fx: { update(): void } | null = null,
      ui: { update(): void } | null = null;
    void Promise.all([import('../sim/outposts'), import('../render/features/outposts'), import('./outpostUi')]).then(([so, ro, ou]) => {
      o = so.registerOutposts(sim, content, inv, base, rook);
      if (!o) return;
      fx = ro.createOutpostFx(scene, o, groundHeight);
      ui = ou.outpostUi({ sim, content, hud, rook }, o);
    });
    onFrame(() => {
      fx?.update();
      ui?.update();
    });
    debugValue(
      'outposts.claimed',
      () =>
        (o?.list() ?? [])
          .filter((x) => x.claimed)
          .map((x) => x.def.id)
          .join(',') || 'none',
    );
    debugValue('outposts.mobiles', () => (o?.mobiles() ?? []).map((m) => m.id).join(',') || 'none');
  },
};
