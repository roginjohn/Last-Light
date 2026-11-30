import type { Content } from '../../content';
import type { Rng } from '../../core/rng';

type Rules = Content['balance']['fishing'];
export type Species = Rules['species'][number];

/** A fish on the line (B27): the tension bar's state. Pure: `stepFight` is the whole minigame. */
export interface Fight {
  /** 0..1: how hard the line pulls. */
  tension: number;
  /** 0..1: how close the fish is to landed. */
  progress: number;
  /** Seconds spent slack in a row (below the sweet spot). */
  slack: number;
  /** Seconds left in a dart (a sudden pull). */
  dart: number;
  /** The sweet spot, 0..1 of the bar. */
  lo: number;
  hi: number;
  /** Quick-fish: no tension, just hold. */
  quick: boolean;
}

export type FightResult = 'fighting' | 'caught' | 'escaped' | 'snapped';

export function startFight(rules: Rules, s: Species, quick: boolean): Fight {
  const t = rules.tension;
  return { tension: t.start, progress: 0, slack: 0, dart: 0, lo: t.centre - s.sweet / 2, hi: t.centre + s.sweet / 2, quick };
}

/**
 * One step of the tension bar (GAME_PLAN §12, D8): holding `reel` raises the tension, letting go eases
 * it; the fish pulls it up steadily (`pull`) and in darts. Inside the sweet spot the fish comes in;
 * slack for too long and it's off; tension at the top snaps the line. Quick-fish: holding reels it in
 * (more slowly) and nothing can go wrong.
 */
export function stepFight(f: Fight, rules: Rules, s: Species, reel: boolean, dt: number, rng: Rng): FightResult {
  if (f.quick) {
    if (reel) f.progress += dt / (s.time * rules.quick.slower);
    f.tension = rules.tension.centre;
    return f.progress >= 1 ? 'caught' : 'fighting';
  }
  const t = rules.tension;
  // A fish darts now and then, but not again until the line has eased back to the middle.
  if (f.dart <= 1e-6 && f.tension <= t.centre && s.dart > 0 && rng.next() < s.dart * dt) f.dart = t.dartFor;
  const darting = f.dart > 1e-6;
  f.dart = Math.max(0, f.dart - dt);
  // A dart runs line out against the drag: the tension jumps whatever Rook does (keep it low to ride one out).
  f.tension += (darting ? t.dartPull + s.pull : pullOf(t, s, reel)) * dt;
  f.tension = Math.max(0, f.tension);
  if (f.tension >= 1) return 'snapped';
  if (f.tension < f.lo) {
    f.slack += dt;
    if (f.slack >= t.slack) return 'escaped';
  } else {
    f.slack = 0;
    if (f.tension <= f.hi) f.progress += dt / s.time;
  }
  return f.progress >= 1 ? 'caught' : 'fighting';
}

/** How fast the tension climbs (or eases) outside a dart: reeling against the fish's steady pull. */
function pullOf(t: Rules['tension'], s: Species, reel: boolean): number {
  return reel ? t.reel + s.pull : s.pull * 0.5 - t.ease;
}

/** What a bite is: a fish of the water here, or junk. Rare ones only at dawn or dusk with bait, never with quick-fish. */
export function rollBite(
  rules: Rules,
  rng: Rng,
  water: 'lake' | 'river' | 'sea' | 'marsh' | 'flood',
  o: { dawnDusk: boolean; bait: boolean; quick: boolean },
): { kind: 'fish'; species: Species } | { kind: 'junk'; junk: Rules['junkTable'][number] } {
  const rareOk = o.dawnDusk && o.bait && !o.quick;
  const junk = rules.junkTable.filter((j) => j.water.includes(water) && (!j.rare || rareOk));
  if (!o.quick && junk.length > 0 && rng.next() < rules.junk) {
    const j = weighted(rng, junk);
    if (j) return { kind: 'junk', junk: j };
  }
  const fish = rules.species.filter((s) => s.water.includes(water) && (!s.rare || rareOk));
  return { kind: 'fish', species: weighted(rng, fish) ?? rules.species[0]! };
}

function weighted<T extends { weight: number }>(rng: Rng, list: readonly T[]): T | undefined {
  const total = list.reduce((n, x) => n + x.weight, 0);
  let r = rng.next() * total;
  for (const x of list) if ((r -= x.weight) < 0) return x;
  return list.at(-1);
}

/** How many items a catch gives: raw fish by weight (at least one), or one special item; quick-fish keeps its share. */
export function catchCount(rules: Rules, s: Species, kg: number, quick: boolean): number {
  const n = s.item === 'raw-fish' ? Math.max(1, Math.ceil(kg / rules.kgPerFish)) : 1;
  return quick ? Math.max(1, Math.round(n * rules.quick.share)) : n;
}
