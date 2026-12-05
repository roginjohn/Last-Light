import type { Content } from '../../content';
import type { BaseHandle } from '../base';
import { planNight, type NightPlan } from '../director/plan';
import { TYPICAL } from './campaign';
import { nightOutcome, type Defender, type ModelWall, type NightOutcome } from './hold';

/** The home's walls and gates as they stand now, for the tuning model (a broken one at 0 HP). */
export function wallsOf(base: BaseHandle): ModelWall[] {
  const W = base.walls;
  return W.box.flatMap((b, i) =>
    W.exists[i] === 1 && W.station[i] !== 1 ? [{ x: b.x, z: b.z, structure: W.structure[i]!, hp: W.active[i] ? W.hp[i]! : 0 }] : [],
  );
}

/** "Can this wall hold?" (B57): tonight against these walls, Rook away and Rook defending. */
export interface HoldVerdict {
  plan: NightPlan;
  alone: NightOutcome;
  defended: NightOutcome;
}

/**
 * Tonight (the director's plan if it's dusk or later, else the plan night `day` would get) against
 * `walls`, with the walls alone and with a typical Rook (`rook`) at home.
 */
export function canHold(
  content: Content,
  nightId: string,
  base: string,
  walls: readonly ModelWall[],
  day: number,
  plan: NightPlan | null = null,
  rook: Defender = { ...TYPICAL.rook, weapons: ['machete'] },
): HoldVerdict {
  const p =
    plan ??
    planNight(content, nightId, {
      night: day,
      rating: Math.round((walls.reduce((n, w) => n + w.hp, 0) * content.balance.build.ratingPerHp) / 100),
      loudSeconds: TYPICAL.loud,
      weakest: null,
      gate: null,
    });
  return { plan: p, alone: nightOutcome(content, base, walls, p, null), defended: nightOutcome(content, base, walls, p, rook) };
}
