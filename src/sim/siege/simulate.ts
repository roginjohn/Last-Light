/**
 * The siege simulation (B38, ADR 0043): what a night's wave does to the home while Rook is away, in
 * a coarse model instead of hundreds of zombies walking the map. Pure and deterministic, so it's
 * cheap (well under a millisecond a wave) and testable against a real night.
 *
 * Each group of a wave walks from its spawn point toward home and batters the first wall in its way
 * (a Brute goes for the gate). Blows land at each zombie's structure damage per swing; only `crowd`
 * zombies fit at one wall, the hardest hitters first; light slows their swings. A wall that breaks is
 * a breach: the group goes through (in a real night it would go for Rook) and batters nothing more.
 */
export interface SiegeWall {
  x: number;
  z: number;
  hp: number;
  gate: boolean;
}

export interface SiegeZombie {
  structureDamage: number;
  attackInterval: number;
  attackWindup: number;
  speed: number;
  brute: boolean;
}

export interface SiegeGroup {
  zombie: SiegeZombie;
  count: number;
  from: { x: number; z: number };
}

export interface SiegeRules {
  /** Most zombies battering one wall at once. */
  crowd: number;
  /** Paths are longer than the straight line by this much. */
  detour: number;
  /** A wall counts as in the way if its centre is within this of the straight line, metres. */
  lane: number;
  /** Time step, seconds. */
  step: number;
  /** After a breach, this share of a group crowds on to the nearest standing wall instead of going through. */
  spill: number;
  /** A gap already open within this of the wall in a group's way draws it through instead, metres. */
  gap: number;
  /** A new gap turns the groups battering walls this close to it, metres. */
  turn: number;
}

export interface SiegeResult {
  /** HP each wall lost (by the index given). */
  damage: number[];
  /** Walls broken, in the order they fell. */
  broken: number[];
}

/** Seconds per blow: wind-up, recovery, then the cooldown (longer in light). */
export const swing = (z: SiegeZombie, slow = 1): number => z.attackWindup + 0.25 + z.attackInterval / slow;

/**
 * The wall a group batters on its way home: the first one near its straight line (−1 if that one is
 * already down: it walks through the gap), or else the nearest standing one. A Brute goes for a gate.
 */
export function targetOf(walls: readonly SiegeWall[], g: SiegeGroup, home: { x: number; z: number }, lane: number): number {
  const all = walls.map((w, i) => [w, i] as const);
  const standing = all.filter(([w]) => w.hp > 0);
  if (g.zombie.brute) {
    const gates = standing.filter(([w]) => w.gate);
    if (gates.length) return nearestTo(gates, g.from.x, g.from.z);
  }
  const dx = home.x - g.from.x,
    dz = home.z - g.from.z;
  const len = Math.hypot(dx, dz) || 1;
  const inWay = all.filter(([w]) => {
    const t = ((w.x - g.from.x) * dx + (w.z - g.from.z) * dz) / (len * len);
    if (t < 0 || t > 1) return false;
    return Math.hypot(g.from.x + dx * t - w.x, g.from.z + dz * t - w.z) <= lane;
  });
  if (!inWay.length) return nearestTo(standing, g.from.x, g.from.z);
  return nearestTo(inWay, g.from.x, g.from.z);
}

function nearestTo(list: readonly (readonly [SiegeWall, number])[], x: number, z: number): number {
  let best = -1,
    d = Infinity;
  for (const [w, i] of list) {
    const e = Math.hypot(w.x - x, w.z - z);
    if (e < d) [best, d] = [i, e];
  }
  return best;
}

/**
 * One wave against the walls for `timeout` seconds. `slow(x, z)` is how much light slows blows there
 * (1 in the dark). The walls' HP isn't changed: the result says what to take off.
 */
export function simulateWave(
  walls: readonly SiegeWall[],
  groups: readonly SiegeGroup[],
  home: { x: number; z: number },
  timeout: number,
  rules: SiegeRules,
  slow: (x: number, z: number) => number = () => 1,
): SiegeResult {
  const hp = walls.map((w) => w.hp);
  const damage = walls.map(() => 0);
  const broken: number[] = [];
  const live = walls.map((w) => ({ ...w }));
  // Each group's target and when it gets there. One whose way in is already down goes through the
  // gap, but some of it spills on to the nearest wall still standing.
  type Attack = { g: SiegeGroup; wall: number; arrive: number; done: boolean; spilt: boolean };
  const attacks: Attack[] = [];
  const goTo = (g: SiegeGroup, wall: number, x: number, z: number, at: number, spilt = false) => {
    const w = walls[wall];
    if (!w || g.count <= 0) return;
    attacks.push({
      g,
      wall,
      arrive: at + (Math.hypot(w.x - x, w.z - z) * rules.detour) / Math.max(0.1, g.zombie.speed),
      done: false,
      spilt,
    });
  };
  /** A share of a group at a breach (wall `from`) goes on to the nearest standing wall. */
  const spill = (g: SiegeGroup, from: number, at: number) => {
    const f = walls[from]!;
    const next = nearestTo(
      live.map((w, i) => [w, i] as const).filter(([w]) => w.hp > 0),
      f.x,
      f.z,
    );
    const count = Math.floor(g.count * rules.spill);
    if (next >= 0 && count > 0) goTo({ ...g, count, from: { x: f.x, z: f.z } }, next, f.x, f.z, at, true);
  };
  /** Whether a gap is already open near wall `i` (the horde funnels through it, as the flow field does). */
  const gapNear = (i: number) => live.some((w, j) => j !== i && w.hp <= 0 && Math.hypot(w.x - live[i]!.x, w.z - live[i]!.z) <= rules.gap);
  for (const g of groups) {
    const wall = targetOf(live, g, home, rules.lane);
    if (wall < 0 || (live[wall]!.hp > 0 && gapNear(wall))) continue;
    if (live[wall]!.hp > 0) goTo(g, wall, g.from.x, g.from.z, 0);
    else spill(g, wall, (Math.hypot(walls[wall]!.x - g.from.x, walls[wall]!.z - g.from.z) * rules.detour) / Math.max(0.1, g.zombie.speed));
  }
  for (let t = 0; t < timeout; t += rules.step) {
    const dt = Math.min(rules.step, timeout - t);
    walls.forEach((w, i) => {
      if (hp[i]! <= 0) return;
      // Everyone at this wall now, the hardest hitters first, up to the crowd.
      const here = attacks.filter((a) => !a.done && a.wall === i && a.arrive <= t);
      if (!here.length) return;
      const k = slow(w.x, w.z);
      const rates = here
        .flatMap((a) => Array.from({ length: a.g.count }, () => a.g.zombie.structureDamage / swing(a.g.zombie, k)))
        .sort((a, b) => b - a)
        .slice(0, rules.crowd);
      const hit = Math.min(hp[i]!, rates.reduce((s, r) => s + r, 0) * dt);
      hp[i] = hp[i]! - hit;
      damage[i] = damage[i]! + hit;
      if (hp[i]! > 0) return;
      broken.push(i);
      live[i]!.hp = 0;
      for (const a of here) {
        a.done = true; // through the breach, but some spill on (once)
        if (!a.spilt) spill(a.g, i, t);
      }
      // The rest of the horde near it turns for the new gap too (the flow field finds it).
      for (const a of attacks)
        if (!a.done && !a.spilt && a.wall !== i && Math.hypot(walls[a.wall]!.x - w.x, walls[a.wall]!.z - w.z) <= rules.turn) a.done = true;
    });
    if (attacks.every((a) => a.done)) break;
  }
  return { damage, broken };
}
