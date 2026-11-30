import type { FeatureModule } from '../app/featureModule';
import { playerOf } from '../sim/player';
import { weatherToday } from '../sim/radio';
import { setWaveScale } from '../render/world/waves';
import { EN } from '../ui/strings/en';

const W = EN.water;
/** Seconds between repeats of the same water line. */
const REPEAT = 30;

/**
 * Water (B26, GAME_PLAN §4.3): the world carves Mirror Lake and the Alder River and the sim
 * registers them at startup (the game does, before the nav grid is built); this module says so
 * on screen: a feed line when Rook starts swimming and when he runs out of breath.
 */
export const water: FeatureModule = {
  id: 'water',
  description:
    'Water (B26): Mirror Lake and a river segment with fords; wading (slow, noisy) and swimming (no weapons, stamina drains, a full pack slows you); zombies and Scout stay out of deep water.',
  defaultEnabled: true,
  install({ sim, hud, onFrame, debugValue }) {
    const rook = playerOf(sim);
    if (!rook || !sim.water) return;
    const feed = (text: string) => hud.pushFeed(text, '', performance.now() / 1000);
    let band = 0,
      saidSwim = -Infinity,
      saidBreath = -Infinity,
      winded = false;
    onFrame(() => {
      setWaveScale(weatherToday(sim)?.waves ?? 1); // storms raise the water (B33)
      const e = rook.eid;
      const now = performance.now() / 1000;
      const b = rook.Player.water[e] ?? 0;
      if (b === 2 && band !== 2 && now - saidSwim > REPEAT) [saidSwim] = [now, feed(W.swim)];
      const out = b === 2 && (rook.Player.stamina[e] ?? 1) <= 0;
      if (out && !winded && now - saidBreath > REPEAT) [saidBreath] = [now, feed(W.breath)];
      winded = out;
      band = b;
    });
    debugValue('player.water', () => rook.Player.water[rook.eid] ?? 0);
    debugValue(
      'water.depth',
      () => Math.round((sim.water?.depth(sim.c.Transform.x[rook.eid] ?? 0, sim.c.Transform.z[rook.eid] ?? 0) ?? 0) * 100) / 100,
    );
  },
};
