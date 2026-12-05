import type { Content } from '../../content';
import { Rng } from '../../core/rng';
import type { Base } from '../../content/schemas';
import { adjustPlan, planNight, type PlanInputs } from '../director/plan';
import type { RunSettings } from '../run';
import { affords, dailyIncome, pay, type Stock } from './economy';
import { nightOutcome, startWalls, type Defender, type ModelWall } from './hold';

/**
 * A player as the campaign harness plays them (B57, ADR 0062): what a day of scavenging covers, how
 * they fight, and when they go for the masts. "Typical" is a player who knows the game but isn't
 * optimising: the numbers come from the playtests' days (about 25 searches and a few trees a day).
 */
export interface Profile {
  id: string;
  /** Searches a day by lootable kind. */
  searches: Readonly<Record<string, number>>;
  /** Wall upgrades a day at most (build time). */
  builds: number;
  /** Weapons he has from each day on (kept: he carries the best for each zombie). */
  weapons: readonly { from: number; weapon: string }[];
  rook: Omit<Defender, 'weapons'>;
  /** Help from each day on (the latest entry that has started): spike strips at the approaches, survivors on guard, a medic. */
  support: readonly { from: number; traps: number; guards: number; medic: boolean; lights: boolean }[];
  /** First day they go for a mast (the first nights are for the walls). */
  mastFrom: number;
  /** Seconds a day spent loud (gunfire, the car, chopping): the director's noise input. */
  loud: number;
  /** Share of the backpack a down loses for good (the bag is usually recovered). */
  downLoss: number;
}

export const TYPICAL: Profile = {
  id: 'typical',
  searches: {
    crate: 2,
    trash: 4,
    barrel: 2,
    'car-trunk': 3,
    'car-engine': 2,
    house: 3,
    shop: 1,
    'tool-locker': 1,
    tree: 6,
    rock: 4,
    'dead-tree': 2,
  },
  builds: 3,
  weapons: [
    { from: 1, weapon: 'crowbar' },
    { from: 3, weapon: 'machete' },
    { from: 7, weapon: 'fire-axe' },
  ],
  rook: { hitRate: 0.8, fight: 0.6, repair: 0.5, exposure: 0.3, heal: 40, allies: 0, traps: 0, slow: 1 },
  support: [
    { from: 1, traps: 0, guards: 0, medic: false, lights: false },
    { from: 4, traps: 2, guards: 0, medic: false, lights: false },
    { from: 6, traps: 3, guards: 1, medic: false, lights: true },
    { from: 9, traps: 4, guards: 2, medic: true, lights: true },
  ],
  mastFrom: 3,
  loud: 40,
  downLoss: 0.3,
};

export interface NightRecord {
  night: number;
  big: boolean;
  final: boolean;
  held: boolean;
  breaches: number;
  down: boolean;
  budget: number;
}

export interface CampaignResult {
  seed: number;
  outcome: 'rescued' | 'lost' | 'stalled';
  /** Nights played. */
  nights: number;
  downs: number;
  masts: number;
  /** The night the rescue was called for (the Final Night), or null. */
  final: number | null;
  log: NightRecord[];
}

const weaponsOn = (p: Profile, day: number) => p.weapons.filter((w) => w.from <= day).map((w) => w.weapon);
const supportOn = (p: Profile, day: number) =>
  [...p.support].reverse().find((s) => s.from <= day) ?? { traps: 0, guards: 0, medic: false, lights: false };

/** Scout's bites at the walls, damage a second (from day 2, when he's found). */
const SCOUT_DPS = 1;
/** Share of a wave that crosses a spike strip (they guard the approaches, not every path). */
const TRAP_CROSS = 0.5;
/** A guard's share of the night spent shooting at something in range. */
const GUARD_UPTIME = 0.7;

/** What the base has besides walls: spike strips built and whether the floodlights (and their generator) are up. */
interface Kit {
  traps: number;
  lights: boolean;
}

/** The day's help, bought as the profile schedules it and the stock allows: spike strips, then the generator and two floodlights. */
function equip(content: Content, p: Profile, day: number, kit: Kit, stock: Stock): void {
  const s = supportOn(p, day);
  const spike = content.structures.get('spike-strip').cost;
  while (kit.traps < s.traps && (nailsFor(stock, spike), affords(stock, spike))) {
    pay(stock, spike);
    kit.traps++;
  }
  const lights = [
    ...content.structures.get('generator').cost,
    ...content.structures.get('floodlight').cost,
    ...content.structures.get('floodlight').cost,
  ];
  if (s.lights && !kit.lights && affords(stock, lights)) {
    pay(stock, lights);
    kit.lights = true;
  }
}

/** What the help adds at night: allies' damage a second, trap damage a wave, light, healing; rearming costs nails. */
function help(
  content: Content,
  p: Profile,
  day: number,
  kit: Kit,
  waves: number,
  stock: Stock,
): Pick<Defender, 'allies' | 'traps' | 'heal' | 'slow'> {
  const s = supportOn(p, day);
  const spike = content.structures.get('spike-strip').trap!;
  const rearm = spike.rearm.find((c) => c.item === 'nails')?.count ?? 0;
  const armed = Math.min(kit.traps, Math.floor((stock.nails ?? 0) / Math.max(1, rearm)));
  stock.nails = (stock.nails ?? 0) - armed * rearm;
  const roles = content.balance.survivors?.roles;
  return {
    allies: (day >= 2 ? SCOUT_DPS : 0) + (roles ? (s.guards * roles.guard.damage * GUARD_UPTIME) / roles.guard.every : 0),
    traps: (armed * spike.uses * spike.damage * TRAP_CROSS) / Math.max(1, waves),
    heal: p.rook.heal + (s.medic && roles ? roles.medic.heal : 0),
    slow: kit.lights ? content.balance.power.lightSlow : 1,
  };
}

const maxOf = (content: Content, w: ModelWall) => content.structures.get(w.structure).hp;

/** Scrap into nails at the workbench when a build is short of nails (1 scrap → 6). */
function nailsFor(stock: Stock, cost: readonly { item: string; count: number }[]): void {
  const need = (cost.find((c) => c.item === 'nails')?.count ?? 0) - (stock.nails ?? 0);
  const scrapNeed = cost.find((c) => c.item === 'scrap-metal')?.count ?? 0;
  if (need <= 0) return;
  const k = Math.ceil(need / 6);
  if ((stock['scrap-metal'] ?? 0) - scrapNeed >= k) {
    stock['scrap-metal']! -= k;
    stock.nails = (stock.nails ?? 0) + k * 6;
  }
}

/** The day's builds: the weakest wall goes up a tier while it's affordable (gates first once Brutes come). */
function build(content: Content, walls: ModelWall[], stock: Stock, builds: number, day: number): void {
  for (let n = 0; n < builds; n++) {
    const gates = day >= 2;
    const order = walls
      .map((w, i) => ({ w, i, s: content.structures.get(w.structure) }))
      .filter((o) => o.s.next && content.structures.has(o.s.next))
      .sort((a, b) => (gates ? Number(b.s.kind === 'gate') - Number(a.s.kind === 'gate') : 0) || a.s.hp - b.s.hp);
    const pick = order.find((o) => {
      const cost = content.structures.get(o.s.next!).cost;
      nailsFor(stock, cost);
      return affords(stock, cost);
    });
    if (!pick) return;
    const next = content.structures.get(pick.s.next!);
    pay(stock, next.cost);
    walls[pick.i] = { ...pick.w, structure: next.id, hp: next.hp };
  }
}

/** The defense rating the director reads (B17: standing wall HP × `ratingPerHp` / 100). */
const ratingOf = (content: Content, walls: readonly ModelWall[]) =>
  Math.round((walls.reduce((n, w) => n + w.hp, 0) * content.balance.build.ratingPerHp) / 100);

/** A day's haul into `stock`, × `luck`. */
function haul(content: Content, p: Profile, run: RunSettings, stock: Stock, luck: number): void {
  for (const [item, k] of Object.entries(dailyIncome(content, p.searches, run.loot))) stock[item] = (stock[item] ?? 0) + k * luck;
}

/** A mast repaired today, if the run has masts left to do and the parts are in (paid from `stock`). */
function mastToday(
  run: RunSettings,
  p: Profile,
  day: number,
  masts: number,
  stock: Stock,
  cost: readonly { item: string; count: number }[],
): boolean {
  if (run.mode === 'endless' || day < p.mastFrom || masts >= run.masts || !affords(stock, cost)) return false;
  pay(stock, cost);
  return true;
}

/** What the director reads at dusk: the rating, the day's noise, the weakest wall and the gate, a radio warning (15%). */
function dusk(content: Content, def: Base, walls: readonly ModelWall[], day: number, profile: Profile, rng: Rng): PlanInputs {
  const weakest = walls.reduce((a, w) => (w.hp < a.hp ? w : a), walls[0]!);
  const gate = walls.find((w) => content.structures.get(w.structure).kind === 'gate');
  const point = def.spawnPoints[rng.int(0, def.spawnPoints.length - 1)]?.id ?? '';
  return {
    night: day,
    rating: ratingOf(content, walls),
    loudSeconds: profile.loud * rng.range(0.5, 1.5),
    weakest: { x: weakest.x, z: weakest.z },
    gate: gate ? { x: gate.x, z: gate.z } : null,
    warning: rng.next() < 0.15 ? { point, budget: 1.25 } : null,
  };
}

/**
 * One campaign, headless (B57): days of scavenging and building, nights planned by the real director
 * and fought through the tuning model, masts when the parts come in, the rescue two nights after the
 * last. Same seed, same campaign.
 */
export function simulateCampaign(
  content: Content,
  nightId: string,
  run: RunSettings,
  seed: number,
  profile: Profile = TYPICAL,
  cap = 40,
): CampaignResult {
  const rng = new Rng(seed);
  const base = content.nights.get(nightId).base;
  const def = content.bases.get(base);
  const rules = content.balance.campaign;
  if (!rules) throw new Error(`No campaign on ${nightId}`);
  let walls = startWalls(content, base);
  const stock: Stock = {};
  const kit: Kit = { traps: 0, lights: false };
  const log: NightRecord[] = [];
  let masts = 0,
    final: number | null = null,
    downs = 0;
  for (let day = 1; day <= cap; day++) {
    // Day: walls repaired (free), a day's haul (±40%), masts, then builds.
    walls = walls.map((w) => ({ ...w, hp: maxOf(content, w) }));
    haul(content, profile, run, stock, rng.range(0.6, 1.4) * run.day);
    if (mastToday(run, profile, day, masts, stock, rules.mast.cost) && ++masts >= run.masts) final = day + rules.rescue.delay;
    build(content, walls, stock, profile.builds, day);
    equip(content, profile, day, kit, stock);

    // Night: the director's plan (the run's horde; the Final Night's scale), fought at home.
    const isFinal = final !== null && day === final;
    const plan = adjustPlan(
      planNight(content, nightId, dusk(content, def, walls, day, profile, rng)),
      run.horde,
      isFinal ? { ...rules.final, spawn: def.spawnPoints[0]?.id ?? '' } : null,
    );
    const rook: Defender = {
      ...profile.rook,
      ...help(content, profile, day, kit, plan.waves.length, stock),
      weapons: weaponsOn(profile, day),
      hitRate: profile.rook.hitRate * rng.range(0.85, 1.15),
    };
    const o = nightOutcome(content, base, walls, plan, rook);
    walls = o.walls;
    log.push({ night: day, big: plan.big, final: isFinal, held: o.held, breaches: o.breaches, down: o.down, budget: plan.budget });
    if (o.down) {
      downs++;
      if (run.permadeath) return { seed, outcome: 'lost', nights: day, downs, masts, final, log };
      for (const [k, n] of Object.entries(stock)) stock[k] = n * (1 - profile.downLoss);
    }
    if (isFinal) return { seed, outcome: 'rescued', nights: day, downs, masts, final, log };
  }
  return { seed, outcome: 'stalled', nights: cap, downs, masts, final, log };
}
