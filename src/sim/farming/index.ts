import * as v from 'valibot';
import type { Content } from '../../content';
import type { BaseHandle } from '../base';
import { getCombat } from '../combat';
import type { Inventory } from '../inventory';
import { persist, S } from '../persist';
import type { PlayerHandle } from '../player';
import { weatherToday } from '../radio';
import type { Found } from '../scavenge/loot';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { getClock } from '../time';
import { growStep, harvestOf, stageOf, type Bed, type Crop, type Plot } from './grow';
import { outdoors } from './outdoors';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** The seed to plant next (the bed's seed picker). */
    'farming/choose': { crop: string };
    /** Debug only (`?debug=1`, tests): a watering can and seeds of every crop into the backpack. */
    'farming/debugKit': Record<string, never>;
    /** Debug only: every planted bed grows this many in-game days at once (watered). */
    'farming/debugGrow': { days: number };
    /** A farmer's morning (B40): every planted bed is watered up to `water` (0..1). */
    'farming/tend': { water: number };
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    'farming/planted': { bed: number; crop: string; plants: number };
    'farming/watered': { bed: number };
    'farming/filled': Record<string, never>;
    'farming/harvested': { bed: number; crop: string; items: Found[] };
    /** A crop became ready to harvest. */
    'farming/ready': { bed: number; crop: string };
    /** A planted bed ran dry: it stops growing until watered. */
    'farming/dry': { bed: number };
    /** A zombie trampled a bed: its crop lost a stage. */
    'farming/trampled': { bed: number };
    /** Rain watered every bed (once each rainy day). */
    'farming/rained': Record<string, never>;
    /** Compost raised a plot's soil a star (B42). */
    'farming/fertilized': { bed: number; soil: number };
  }
}

/** What interact would do at (x, z), and on which bed (−1 for filling the can). */
export type FarmAction = { kind: 'harvest' | 'water' | 'plant' | 'fertilize'; bed: number } | { kind: 'fill'; bed: -1 };

interface BedView {
  /** The plot's kind (B42): spots, open to crows, under cover. */
  plot: Plot;
  /** Soil ★ (B42). */
  soil: number;
  /** A scarecrow stands near enough to keep crows off (B42). */
  guarded: boolean;
  crop: Crop | null;
  plants: number;
  /** 0..1 to ready. */
  grown: number;
  /** 0 sprout … 3 ready. */
  stage: number;
  /** 0..1. */
  water: number;
  /** Seconds left until ready at the current pace (Infinity while dry). */
  left: number;
}

export interface Farming {
  /** Standing garden beds (their base piece indices). */
  beds(): number[];
  bed(i: number): BedView | null;
  /** The bed Rook is at from (x, z) (within reach), or −1. */
  bedNear(x: number, z: number): number;
  /** What interact does here, or null. */
  actionAt(x: number, z: number): FarmAction | null;
  /** Seeds Rook can plant from here (backpack, and the stash at home), by crop. */
  seeds(): { crop: Crop; count: number }[];
  /** The crop the next empty bed gets (if its seeds are on hand). */
  chosen(): string;
  /** The watering can: none, empty or full. */
  can(): 'none' | 'empty' | 'full';
  /** It's raining today. */
  raining(): boolean;
  /** Bumps when beds change in a way views show (planted, stage, water level in 10% steps). */
  version(): number;
}

/** The 8 directions looked in for water to fill the can from. */
const AROUND = Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2);

/**
 * Farming (B28, GAME_PLAN §11, mockup 27). Garden beds are base pieces on the ground (like traps,
 * nothing is blocked by them). Interact at a bed:
 * - **empty:** plants the chosen crop, one seed per spot (up to six), from the backpack or the stash;
 * - **planted, thirsty, with a full watering can:** waters it (the can comes back empty);
 * - **ready:** harvests: the crop's yield per plant and some seeds back.
 * At the lake or river, interact with an empty can fills it. A bed's crop grows over in-game days
 * while it has water; its water drains (thirsty crops faster, heat faster); a rainy day fills every
 * bed. A zombie walking through a planted bed knocks it back a stage. Growth only happens while the
 * game runs.
 */
export function registerFarming(sim: Simulation, content: Content, base: BaseHandle, inventory: Inventory, player: PlayerHandle): Farming {
  const rules = content.balance.farming;
  const time = content.balance.time;
  const cycle = time.day + time.dusk + time.night + time.dawn;
  const combat = getCombat(sim, content);
  const W = base.walls;
  const { Transform: T, Body } = sim.c;
  const e = player.eid;
  const crops = new Map(rules.crops.map((c) => [c.id, c]));
  const plots = new Map(rules.plots.map((p) => [p.structure, p]));
  const plotOf = (i: number) => plots.get(W.structure[i] ?? '');
  const state = new Map<number, Bed>();
  const trampledAt = new Map<number, number>();
  let chosen = rules.crops[0]?.id ?? '',
    wasHeld = false,
    rainedOn = -1,
    version = 0;
  const bump = () => version++;

  const isBed = (i: number) => W.exists[i] === 1 && W.active[i] === 1 && plots.has(W.structure[i] ?? '');
  const beds = () => {
    const out: number[] = [];
    for (let i = 0; i < W.box.length; i++) if (isBed(i)) out.push(i);
    return out;
  };
  const bedOf = (i: number): Bed => {
    let b = state.get(i);
    if (!b) state.set(i, (b = { crop: null, plants: 0, grown: 0, water: 1, soil: 1 })); // a new bed starts watered, on ★ soil
    return b;
  };
  /** Distance from (x, z) to bed i's footprint (0 inside it). */
  const distTo = (i: number, x: number, z: number) => {
    const b = W.box[i]!;
    const c = Math.cos(b.rot),
      s = Math.sin(b.rot);
    const dx = x - b.x,
      dz = z - b.z;
    return Math.hypot(Math.max(0, Math.abs(c * dx - s * dz) - b.hw), Math.max(0, Math.abs(s * dx + c * dz) - b.hd));
  };

  // Seeds and the can: from the backpack, and from the stash anywhere at home (the build area).
  const atHome = () => Math.hypot((T.x[e] ?? 0) - base.home.x, (T.z[e] ?? 0) - base.home.z) <= content.balance.build.radius;
  const have = (item: string) => inventory.backpack.count(item) + (atHome() ? (inventory.stash?.count(item) ?? 0) : 0);
  const take = (item: string, n: number) => {
    const left = n - inventory.backpack.remove(item, n);
    if (left > 0) inventory.stash?.remove(item, left);
  };
  const can = (): 'none' | 'empty' | 'full' => (have(rules.can.full) > 0 ? 'full' : have(rules.can.empty) > 0 ? 'empty' : 'none');
  const seeds = () => rules.crops.map((crop) => ({ crop, count: have(crop.seed) })).filter((s) => s.count > 0);
  const nearWater = (x: number, z: number) => {
    const w = sim.water;
    if (!w) return false;
    if (w.depth(x, z) >= rules.can.fillDepth) return true;
    return AROUND.some((a) => w.depth(x + Math.sin(a) * rules.can.fillReach, z + Math.cos(a) * rules.can.fillReach) >= rules.can.fillDepth);
  };

  const bedNear = (x: number, z: number): number => {
    let best = -1,
      bestD = rules.reach;
    for (const i of beds()) {
      const d = distTo(i, x, z);
      if (d <= bestD) [best, bestD] = [i, d];
    }
    return best;
  };
  const actionAt = (x: number, z: number): FarmAction | null => {
    const best = bedNear(x, z);
    if (best >= 0) {
      const b = bedOf(best);
      if (b.crop && b.grown >= 1) return { kind: 'harvest', bed: best };
      if (b.crop && b.water < 0.9 && can() === 'full') return { kind: 'water', bed: best };
      if (!b.crop && seeds().length > 0) return { kind: 'plant', bed: best };
      if (b.soil < rules.soil.max && have(rules.soil.compost) > 0) return { kind: 'fertilize', bed: best };
      return null;
    }
    return can() === 'empty' && nearWater(x, z) ? { kind: 'fill', bed: -1 } : null;
  };
  base.claim((x, z) => actionAt(x, z) !== null);

  const swapCan = (from: string, to: string) => {
    take(from, 1);
    const left = inventory.give(to, 1);
    if (left > 0) inventory.drop(T.x[e] ?? 0, T.z[e] ?? 0, [{ item: to, count: left }]);
  };

  const act = (ctx: SimContext, a: FarmAction) => {
    if (a.kind === 'fill') {
      swapCan(rules.can.empty, rules.can.full);
      ctx.events.emit('farming/filled', {});
    } else if (a.kind === 'water') {
      bedOf(a.bed).water = 1;
      swapCan(rules.can.full, rules.can.empty);
      ctx.events.emit('farming/watered', { bed: a.bed });
    } else if (a.kind === 'fertilize') {
      const b = bedOf(a.bed);
      take(rules.soil.compost, 1);
      b.soil = Math.min(rules.soil.max, b.soil + 1);
      ctx.events.emit('farming/fertilized', { bed: a.bed, soil: b.soil });
    } else if (a.kind === 'plant') plant(ctx, a.bed);
    else harvest(ctx, a.bed);
    inventory.bump();
    bump();
  };

  const plant = (ctx: SimContext, i: number) => {
    const owned = seeds();
    const pick = owned.find((s) => s.crop.id === chosen) ?? owned[0];
    if (!pick) return;
    const plants = Math.min(plotOf(i)?.spots ?? 1, pick.count);
    take(pick.crop.seed, plants);
    Object.assign(bedOf(i), { crop: pick.crop.id, plants, grown: 0 });
    ctx.events.emit('farming/planted', { bed: i, crop: pick.crop.id, plants });
  };

  const harvest = (ctx: SimContext, i: number) => {
    const b = bedOf(i);
    const crop = b.crop ? crops.get(b.crop) : undefined;
    if (!crop) return;
    const got = harvestOf(crop, b.plants, b.soil, rules);
    const items: Found[] = [{ item: crop.item, count: got.items }];
    if (got.seeds > 0) items.push({ item: crop.seed, count: got.seeds });
    for (const f of items) {
      const left = inventory.give(f.item, f.count);
      if (left > 0) inventory.drop(T.x[e] ?? 0, T.z[e] ?? 0, [{ item: f.item, count: left }]);
    }
    Object.assign(b, { crop: null, plants: 0, grown: 0 });
    ctx.events.emit('farming/harvested', { bed: i, crop: crop.id, items });
  };

  /** Zombies (never Rook) walking through a planted bed knock it back a stage, once per cooldown. */
  const trample = (ctx: SimContext, i: number, b: Bed, now: number) => {
    if (!b.crop || now - (trampledAt.get(i) ?? -Infinity) < rules.trample.cooldown) return;
    const box = W.box[i]!;
    for (const z of combat.grid.query(box.x, box.z, box.hw + 1)) {
      if (z === e || combat.isDead(z) || distTo(i, T.x[z] ?? 0, T.z[z] ?? 0) > (Body.radius[z] ?? 0.3)) continue;
      trampledAt.set(i, now);
      b.grown = Math.max(0, Math.min(b.grown, 1) - 1 / 3);
      bump();
      ctx.events.emit('farming/trampled', { bed: i });
      return;
    }
  };

  /** What each bed looked like last step (its events fire on changes, whatever made them). */
  const seen = new Map<number, { stage: number; wet: boolean; water: number }>();
  const look = (b: Bed) => ({ stage: b.crop ? stageOf(b.grown) : -1, wet: b.water > 0, water: Math.ceil(b.water * 10) });

  /** One bed's step: rain, growth and drying (with their events), trampling. */
  const tendBed = (ctx: SimContext, i: number, o: { rain: boolean; heat: number; now: number }) => {
    const b = bedOf(i);
    const crop = b.crop ? crops.get(b.crop) : undefined;
    const cover = !!plotOf(i)?.cover;
    growStep(b, crop, rules, { dt: ctx.dt, cycle, heat: o.heat, cover });
    if (o.rain && !cover) b.water = 1; // a greenhouse keeps the rain out (B42)
    trample(ctx, i, b, o.now);
    const was = seen.get(i) ?? look(b);
    const now = look(b);
    seen.set(i, now);
    if (crop && was.stage < 3 && now.stage === 3) ctx.events.emit('farming/ready', { bed: i, crop: crop.id });
    if (crop && was.wet && !now.wet) ctx.events.emit('farming/dry', { bed: i });
    if (now.stage !== was.stage || now.water !== was.water) bump();
  };

  /** Every bed: a demolished bed loses its crop; a rainy day says so once; then each bed's step. */
  const tend = (ctx: SimContext) => {
    const weather = weatherToday(sim);
    const rain = !!weather?.rain;
    const live = new Set(beds());
    for (const k of [...state.keys()]) {
      if (live.has(k)) continue;
      state.delete(k); // demolished or wrecked: its crop is lost
      seen.delete(k);
    }
    const day = getClock(sim)?.day() ?? 0;
    if (rain && rainedOn !== day && live.size > 0) [rainedOn] = [day, ctx.events.emit('farming/rained', {})];
    const o = { rain, heat: weather?.water ?? 1, now: ctx.tick * ctx.dt };
    const list = [...live];
    if (weather?.storm && list.length) out.storm(ctx, list, day);
    for (const i of live) tendBed(ctx, i, o);
    out.sprinklers(list); // after the step's drying: a running sprinkler keeps them full
  };

  const debugKit = () => {
    if (can() === 'none') inventory.give(rules.can.empty, 1);
    inventory.give(rules.soil.compost, 2);
    // Enough seed for the biggest plot; what won't fit in the pack lands at Rook's feet.
    const most = Math.max(...rules.plots.map((p) => p.spots));
    const extra = rules.crops.map((cr) => ({ item: cr.seed, count: inventory.give(cr.seed, most) })).filter((f) => f.count > 0);
    if (extra.length) inventory.drop(T.x[e] ?? 0, T.z[e] ?? 0, extra);
    inventory.bump();
  };
  const debugGrow = (days: number) => {
    for (const i of beds()) {
      const b = bedOf(i);
      const crop = b.crop ? crops.get(b.crop) : undefined;
      if (crop) [b.grown, b.water] = [Math.min(1, b.grown + days / crop.days), 1];
    }
    bump();
  };
  const water = (to: number) => {
    for (const i of beds()) {
      const b = bedOf(i);
      if (b.crop) b.water = Math.max(b.water, Math.min(1, to));
    }
    bump();
  };
  const commands = (ctx: SimContext) => {
    for (const c of ctx.commands) {
      if (c.type === 'farming/choose' && crops.has(c.payload.crop)) [chosen] = [c.payload.crop, bump()];
      if (c.type === 'farming/debugKit') debugKit();
      if (c.type === 'farming/debugGrow') debugGrow(c.payload.days);
      if (c.type === 'farming/tend') water(c.payload.water);
    }
  };

  const out = outdoors({ sim, rules, base, crops, plotOf, bedOf, bump });
  // Crows come in the morning (B42).
  sim.events.on('time/phase', (p) => void (p.phase === 'day' && out.crows(beds(), p.day)));

  sim.addSystem(
    'farming',
    (ctx) => {
      commands(ctx);
      const held = player.Player.interact[e] === 1;
      const pressed = held && !wasHeld;
      wasHeld = held;
      if (pressed && !combat.isDead(e) && base.repairable(T.x[e] ?? 0, T.z[e] ?? 0) < 0) {
        const a = actionAt(T.x[e] ?? 0, T.z[e] ?? 0);
        if (a) act(ctx, a);
      }
      tend(ctx);
    },
    MOVEMENT_ORDER - 2,
  );

  // Saves (B28): every bed's crop, growth and water, and the chosen seed.
  persist(sim, {
    key: 'farming',
    schema: v.object({
      chosen: v.string(),
      beds: v.array(
        v.object({ bed: S.int, crop: v.nullable(v.string()), plants: S.int, grown: S.num, water: S.num, soil: v.optional(S.int, 1) }),
      ),
    }),
    save: () => ({ chosen, beds: [...state].map(([bed, b]) => ({ bed, ...b })) }),
    load: (d) => {
      state.clear();
      if (crops.has(d.chosen)) chosen = d.chosen;
      for (const b of d.beds)
        state.set(b.bed, {
          crop: b.crop && crops.has(b.crop) ? b.crop : null,
          plants: Math.max(0, b.plants),
          grown: Math.max(0, Math.min(1, b.grown)),
          water: Math.max(0, Math.min(1, b.water)),
          soil: Math.max(1, Math.min(rules.soil.max, b.soil)),
        });
      bump();
    },
  });

  return {
    beds,
    bed: (i) => {
      if (!isBed(i)) return null;
      const b = bedOf(i);
      const crop = b.crop ? (crops.get(b.crop) ?? null) : null;
      const left = !crop ? 0 : b.grown >= 1 ? 0 : b.water <= 0 ? Infinity : (1 - b.grown) * crop.days * cycle;
      return {
        plot: plotOf(i)!,
        soil: b.soil,
        guarded: out.guarded(i),
        crop,
        plants: b.plants,
        grown: b.grown,
        stage: stageOf(b.grown),
        water: b.water,
        left,
      };
    },
    bedNear,
    actionAt,
    seeds,
    chosen: () => chosen,
    can,
    raining: () => !!weatherToday(sim)?.rain,
    version: () => version,
  };
}
