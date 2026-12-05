import type { Content } from '../../content';
import type { NightPlan, PlannedWave } from '../director/plan';
import { simulateWave, swing, type SiegeGroup, type SiegeWall } from '../siege/simulate';

/** A wall in the tuning model: where it is, what it is, how hurt. */
export interface ModelWall {
  x: number;
  z: number;
  structure: string;
  hp: number;
}

/**
 * Rook at home on a night (B57, ADR 0062). He kills the hardest hitters first, at his weapon's pace,
 * landing `hitRate` of his swings, and between waves repairs for `repair` of the gap.
 */
export interface Defender {
  /** The weapons he carries: he uses whichever kills each kind fastest. */
  weapons: readonly string[];
  /** Share of swings that land (misses, dodging, walking between targets). */
  hitRate: number;
  /** Share of a wave he spends fighting; the rest he repairs the walls being hit. */
  fight: number;
  /** Share of the gap between waves he spends repairing (the rest: looting, crafting, the bell). */
  repair: number;
  /** Share of a zombie's blows on him that land (dodge, armour, Scout). */
  exposure: number;
  /** Health he heals over the night (bandages, food, a medic). */
  heal: number;
  /** Damage a second his allies deal (guards on the walls, Scout). */
  allies: number;
  /** Zombie health the traps take off each wave before anyone fights (spike strips). */
  traps: number;
  /** Floodlights over the walls slow the blows (`power.lightSlow`; 1: dark). */
  slow: number;
}

export interface WaveOutcome {
  /** HP each wall lost this wave (by index). */
  damage: number[];
  /** Walls broken this wave (by index). */
  broken: number[];
  /** Zombies that came through a breach for Rook. */
  through: number;
  /** Seconds Rook needed to kill the wave (Infinity: nobody fights). */
  clear: number;
}

export interface NightOutcome {
  waves: WaveOutcome[];
  /** No wall fell all night. */
  held: boolean;
  /** Walls that fell (a wall rebuilt and broken again counts twice). */
  breaches: number;
  /** Damage Rook took after healing; ≥ his health means he went down. */
  hurt: number;
  down: boolean;
  /** The walls at dawn (rebuilt and repaired as far as the night allowed). */
  walls: ModelWall[];
}

/**
 * Share of the zombies at a broken wall that get through before Rook stands it again (it comes back
 * at `rebuildFraction` the moment the gap is clear; the rest keep battering or spill to the next wall).
 */
export const BREACH_FLOW = 0.5;

const isGate = (content: Content, w: ModelWall) => content.structures.get(w.structure).kind === 'gate';
const maxOf = (content: Content, w: ModelWall) => content.structures.get(w.structure).hp;

/** Zombies a melee swing catches in a crowd of `crowd` (its arc; a ranged shot hits one). */
export const cleave = (arc: number, melee: boolean, crowd: number) => (melee ? Math.min(Math.max(1, crowd), 1 + (0.8 * arc) / 120) : 1);

/**
 * Seconds of Rook's time per zombie of `id` (health × the night's multiplier) with his best weapon
 * for it, in a crowd of `crowd` (a melee swing catches several).
 */
export function killTime(content: Content, rook: Defender, id: string, health = 1, crowd = 1): number {
  const hp = content.zombies.get(id).health * health;
  const best = Math.min(
    ...rook.weapons.map((w) => {
      const d = content.weapons.get(w);
      return (Math.ceil(hp / d.damage) * (d.windup + d.cooldown)) / cleave(d.arc, d.class === 'melee', crowd);
    }),
  );
  return best / Math.max(0.05, rook.hitRate);
}

/** Seconds a group takes to reach the walls (the straight line × the siege's detour). */
const arrival = (content: Content, from: { x: number; z: number }, home: { x: number; z: number }, speed: number) =>
  (Math.hypot(home.x - from.x, home.z - from.z) * content.balance.director.siege.detour) / speed;

/** Mean of `alive(t)` over [a, b] (1 before `s`, falling to 0 at `e`). */
function meanAlive(a: number, b: number, s: number, e: number): number {
  if (b <= a) return 0;
  let sum = 0;
  for (let i = 0; i < 24; i++) {
    const t = a + ((i + 0.5) / 24) * (b - a);
    sum += t <= s ? 1 : t >= e ? 0 : 1 - (t - s) / (e - s);
  }
  return sum / 24;
}

/**
 * One wave against the walls, with Rook defending (or not, if `rook` is null: the walls alone, as an
 * outpost or a home he's away from). From the first arrival he spends `fight` of his time killing
 * (groups as they arrive, the hardest hitters a little sooner), and the rest repairing where the blows land (`repairRate`). A group batters
 * at its average strength while it lives, so the pure siege simulation runs on those averages; a
 * first pass finds where the blows land, and later passes give those walls his repairs.
 */
export function waveOutcome(
  content: Content,
  base: string,
  walls: readonly ModelWall[],
  wave: PlannedWave,
  health: number,
  rook: Defender | null,
): WaveOutcome {
  const def = content.bases.get(base);
  const raw = wave.spawns.flatMap((s) => {
    const p = def.spawnPoints.find((x) => x.id === s.point);
    if (!p || !content.zombies.has(s.zombie)) return [];
    const z = content.zombies.get(s.zombie);
    return [
      {
        id: s.zombie,
        count: s.count,
        z: { ...z, brute: z.behavior === 'brute' },
        from: { x: p.x, z: p.z },
        at: arrival(content, p, def.home, z.speed),
      },
    ];
  });
  // He meets them as they arrive; of groups arriving together, the hardest hitters first.
  raw.sort((a, b) => a.at - b.at - (b.z.structureDamage / swing(b.z) - a.z.structureDamage / swing(a.z)));
  const first = Math.min(...raw.map((g) => g.at));
  const fight = rook ? Math.max(0.05, rook.fight) : 0;
  // Kill work: each group's health (less what the traps take, first arrivals first), at Rook's
  // pace with his best weapon for it plus his allies' damage.
  let trapped = rook?.traps ?? 0;
  let t = 0;
  const spans = raw.map((g) => {
    const hp = content.zombies.get(g.id).health * health;
    const work = Math.max(0, g.count * hp - trapped);
    trapped = Math.max(0, trapped - g.count * hp);
    const start = t;
    const crowd = Math.min(g.count, content.balance.director.siege.crowd);
    t += rook ? work / ((fight * hp) / killTime(content, rook, g.id, health, crowd) + rook.allies) : Infinity;
    return { start: first + start, end: first + t };
  });
  const clear = t;
  const length = Math.min(wave.timeout, first + clear);
  const groups: SiegeGroup[] = raw.flatMap((g, i) => {
    const s = spans[i]!;
    const alive = rook ? meanAlive(g.at, length, s.start, s.end) : 1;
    if (g.count * alive < 0.05) return [];
    const count = Math.max(1, Math.round(g.count * alive));
    const k = (g.count * alive) / count;
    return [{ zombie: { ...g.z, structureDamage: g.z.structureDamage * k }, count, from: g.from }];
  });
  const rules = content.balance.director.siege;
  const slow = rook?.slow ?? 1;
  const siege = (bonus: readonly number[]): SiegeWall[] =>
    walls.map((w, i) => ({ x: w.x, z: w.z, hp: w.hp + (bonus[i] ?? 0), gate: isGate(content, w) }));
  let r = simulateWave(siege([]), groups, def.home, length, rules, () => slow);
  if (rook && rook.fight < 1) {
    const repair = Math.max(0, length - first) * content.balance.base.repairRate * (1 - rook.fight);
    // Where the blows land shifts once walls hold longer: a few rounds settle his repairs.
    let bonus: number[] = [];
    for (let round = 0; round < 3; round++) {
      const total = r.damage.reduce((a, d) => a + d, 0) || 1;
      bonus = r.damage.map((d) => (repair * d) / total);
      r = simulateWave(siege(bonus), groups, def.home, length, rules, () => slow);
    }
    r = { ...r, damage: r.damage.map((d, i) => Math.max(0, d - bonus[i]!)) };
  }
  const hit = r.damage.filter((d) => d > 0).length || 1;
  const total = groups.reduce((n, g) => n + g.count, 0);
  return { damage: r.damage, broken: r.broken, through: Math.round((BREACH_FLOW * total * Math.min(hit, r.broken.length)) / hit), clear };
}

/** Damage Rook takes from `n` zombies through a breach: a few at a time, until he's killed them. */
function breachHurt(content: Content, rook: Defender, wave: PlannedWave, n: number, health: number): number {
  if (n <= 0) return 0;
  const crowd = Math.min(n, content.balance.director.siege.crowd);
  const total = wave.spawns.reduce((a, s) => a + s.count, 0) || 1;
  // The breach's zombies are the wave's mix; each lives through half the queue of those at him.
  let perZombie = 0;
  for (const s of wave.spawns) {
    if (!content.zombies.has(s.zombie)) continue;
    const z = content.zombies.get(s.zombie);
    perZombie += (s.count / total) * (z.damage / swing({ ...z, brute: false })) * killTime(content, rook, s.zombie, health, crowd);
  }
  return perZombie * n * ((crowd + 1) / 2) * rook.exposure;
}

/**
 * A whole night (B57): each wave against the walls, then Rook rebuilds what fell (at `rebuildFraction`)
 * and repairs the weakest walls in the gap before the next. Pure: the "can this wall hold" tool, the
 * dev panel and the campaign harness all call this.
 */
export function nightOutcome(
  content: Content,
  base: string,
  start: readonly ModelWall[],
  plan: NightPlan,
  rook: Defender | null,
): NightOutcome {
  const b = content.balance.base;
  const walls = start.map((w) => ({ ...w }));
  const waves: WaveOutcome[] = [];
  let breaches = 0,
    hurt = 0;
  plan.waves.forEach((wave, i) => {
    const o = waveOutcome(content, base, walls, wave, plan.health, rook);
    waves.push(o);
    o.damage.forEach((d, k) => (walls[k]!.hp = Math.max(0, walls[k]!.hp - d)));
    breaches += o.broken.length;
    if (rook) hurt += breachHurt(content, rook, wave, o.through, plan.health);
    if (!rook) return;
    // Between waves (and after the last, before dawn): rebuild what fell, then repair the weakest.
    const gap = i < plan.waves.length - 1 ? content.balance.director.gap : content.balance.director.margin;
    let budget = gap * b.repairRate * rook.repair;
    for (const w of walls) if (w.hp <= 0) w.hp = maxOf(content, w) * b.rebuildFraction;
    for (const w of [...walls].sort((p, q) => p.hp / maxOf(content, p) - q.hp / maxOf(content, q))) {
      const add = Math.min(budget, maxOf(content, w) - w.hp);
      w.hp += add;
      budget -= add;
    }
  });
  if (!rook) for (const w of walls) if (w.hp <= 0) w.hp = maxOf(content, w) * b.rebuildFraction;
  hurt = Math.max(0, hurt - (rook?.heal ?? 0));
  return { waves, held: breaches === 0, breaches, hurt, down: hurt >= content.balance.player.maxHealth, walls };
}

/** The walls a base starts with, at full health. */
export const startWalls = (content: Content, base: string): ModelWall[] =>
  content.bases.get(base).walls.map((w) => ({ x: w.x, z: w.z, structure: w.structure, hp: content.structures.get(w.structure).hp }));
