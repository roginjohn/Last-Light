import * as v from 'valibot';
import type { Content } from '../../content';
import type { BaseHandle } from '../base';
import { getCombat } from '../combat';
import type { Inventory } from '../inventory';
import { persist, S } from '../persist';
import type { PlayerHandle } from '../player';
import { powerOf } from '../power/handle';
import { weatherToday } from '../radio';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { getClock } from '../time';
import { Fires } from './fire';
import { warmthStep } from './warmth';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Debug only (`?debug=1`, tests): that piece catches fire; or lightning strikes now. */
    'hazards/debugIgnite': { wall: number };
    'hazards/debugStrike': Record<string, never>;
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    /** Lightning (B44): it hit a rod (harmless), knocked out a floodlight, set a piece alight, or struck the ground. */
    'hazards/lightning': { x: number; z: number; hit: 'rod' | 'light' | 'fire' | 'ground' };
    /** Rook's warmth crossed a line (B44): cold, hot, or back to comfortable. */
    'hazards/warmth': { level: 'cold' | 'hot' | 'ok' };
    /** Rook walked into or out of a toxic zone (B44); and whether a mask with a filter protects him. */
    'hazards/toxic': { zone: string | null; masked: boolean };
    /** The rain tank put water in the stash (B44). */
    'hazards/tank': { count: number };
  }
}

export interface Hazards {
  /** Pieces burning now, and seconds left. */
  burning(): readonly { wall: number; left: number }[];
  /** Rook's warmth, −1 (freezing) … 1 (heatstroke). */
  warmth(): number;
  /** Toxin in Rook, 0 … 1 (full: it hurts). */
  toxin(): number;
  /** The toxic zone at (x, z), or null. */
  zoneAt(x: number, z: number): { id: string; name: string } | null;
  /** Wearing a mask with a filter in it now. */
  masked(): boolean;
  /** Seconds left in the mask's filter. */
  filter(): number;
  /** A burning piece Rook could put out from (x, z), with water on hand, or −1. */
  dousable(x: number, z: number): number;
  version(): number;
}

/**
 * Hazards (B44, GAME_PLAN §5, §7, §16):
 * - **lightning** in a storm strikes now and then: a lightning rod within its radius takes it; else it
 *   knocks out a floodlight or sets a wooden piece alight (`fire.ts`);
 * - **fire** burns and spreads between wooden pieces (never in wet weather; bounded); E with water puts it out;
 *   a running generator may spark one on a hot day;
 * - **warmth**: nights away from home (wet, swimming: faster) chill Rook, hot days heat him; home
 *   brings him back; the field jacket cuts the cold; at the edge it hurts;
 * - **toxic zones**: inside without a gas mask (and a filter, used up as he breathes) toxin builds;
 * - **the rain tank** puts water in the stash in wet weather.
 */
export function registerHazards(
  sim: Simulation,
  content: Content,
  base: BaseHandle,
  inventory: Inventory,
  player: PlayerHandle,
): Hazards | null {
  const rules = content.balance.hazards;
  if (!rules) return null;
  const rng = sim.rng.fork('hazards');
  const combat = getCombat(sim, content);
  const T = sim.c.Transform;
  const W = base.walls;
  const e = player.eid;
  const fires = new Fires(rules.fire, base, rng);
  let strikeIn = rng.range(rules.lightning.every[0], rules.lightning.every[1]),
    warmth = 0,
    toxin = 0,
    filter = 0,
    tank = 0,
    level: 'cold' | 'hot' | 'ok' = 'ok',
    zone: string | null = null,
    wasHeld = false,
    version = 0;
  const bump = () => version++;
  const weather = () => weatherToday(sim);
  const here = () => ({ x: T.x[e] ?? 0, z: T.z[e] ?? 0 });
  const worn = (item: string) => inventory.equipment.count(item) > 0;
  const atHome = (x: number, z: number) => Math.hypot(x - base.home.x, z - base.home.z) <= content.balance.build.radius;
  const kind = (i: number) => (content.structures.has(W.structure[i] ?? '') ? content.structures.get(W.structure[i]!).kind : null);

  // ── Lightning ──────────────────────────────────────────────────────────────────────────────────
  const rodNear = (x: number, z: number) => {
    for (let j = 0; j < W.box.length; j++)
      if (
        W.exists[j] &&
        W.active[j] &&
        W.structure[j] === rules.lightning.rod &&
        Math.hypot(W.box[j]!.x - x, W.box[j]!.z - z) <= rules.lightning.radius
      )
        return j;
    return -1;
  };
  const strike = (ctx: SimContext) => {
    const targets: number[] = [];
    for (let i = 0; i < W.box.length; i++) if (W.exists[i] && W.active[i] && (kind(i) === 'light' || fires.flammable(i))) targets.push(i);
    if (!targets.length) return ctx.events.emit('hazards/lightning', { x: base.home.x, z: base.home.z, hit: 'ground' });
    const i = rng.pick(targets);
    const b = W.box[i]!;
    const rod = rodNear(b.x, b.z);
    if (rod >= 0) return ctx.events.emit('hazards/lightning', { x: W.box[rod]!.x, z: W.box[rod]!.z, hit: 'rod' });
    if (kind(i) === 'light') {
      base.damage(i, W.hp[i] ?? 0); // knocked out: repair it as usual
      return ctx.events.emit('hazards/lightning', { x: b.x, z: b.z, hit: 'light' });
    }
    fires.ignite(ctx, i, 'lit', ctx.events);
    ctx.events.emit('hazards/lightning', { x: b.x, z: b.z, hit: 'fire' });
  };
  const lightning = (ctx: SimContext) => {
    if (!weather()?.storm) return;
    if ((strikeIn -= ctx.dt) > 0) return;
    strikeIn = rng.range(rules.lightning.every[0], rules.lightning.every[1]);
    if (rng.next() < rules.lightning.chance) strike(ctx);
  };

  // ── Fire: a hot day's spark, putting it out, being burned ─────────────────────────────────────
  const water = () => rules.fire.water.find((it) => inventory.backpack.count(it) > 0) ?? null;
  const dousable = (x: number, z: number) => (water() ? fires.near(x, z, rules.fire.reach) : -1);
  base.claim((x, z) => dousable(x, z) >= 0);
  const douse = (ctx: SimContext, i: number) => {
    const it = water();
    if (!it) return;
    inventory.backpack.remove(it, 1);
    const empty = rules.fire.empty[it];
    if (empty && inventory.give(empty, 1) > 0) inventory.drop(here().x, here().z, [{ item: empty, count: 1 }]);
    inventory.bump();
    fires.douse(ctx, i);
  };
  const spark = (ctx: SimContext) => {
    if ((weather()?.water ?? 1) <= 1) return; // only hot days
    const power = powerOf(sim);
    for (let g = 0; g < W.box.length; g++) {
      if (W.structure[g] !== rules.fire.spark.structure || !power?.running(g)) continue;
      if (rng.next() >= (rules.fire.spark.perMinute / 60) * ctx.dt) continue;
      // The nearest piece that burns catches.
      let best = -1,
        bestD = rules.fire.reach * 2;
      for (let j = 0; j < W.box.length; j++) {
        const d = Math.hypot(W.box[j]!.x - W.box[g]!.x, W.box[j]!.z - W.box[g]!.z);
        if (fires.flammable(j) && d <= bestD) [best, bestD] = [j, d];
      }
      if (best >= 0) fires.ignite(ctx, best, 'lit', ctx.events);
    }
  };
  const burned = (ctx: SimContext) => {
    const { x, z } = here();
    if (combat.isDead(e)) return;
    const blaze = rules.fire.blazes.some((b) => (b.x - x) ** 2 + (b.z - z) ** 2 < b.r * b.r);
    if (!blaze && fires.near(x, z, rules.fire.near) < 0) return;
    combat.hurt(ctx, e, rules.fire.hurt * ctx.dt);
  };

  // ── Warmth ────────────────────────────────────────────────────────────────────────────────────
  /** What Rook is exposed to now (warmth.ts). */
  const exposure = () => {
    const { x, z } = here();
    const phase = getClock(sim)?.phase();
    const wx = weather();
    return {
      home: atHome(x, z),
      night: phase === 'night' || phase === 'dusk',
      hotDay: phase === 'day' && (wx?.water ?? 1) > 1,
      wet: !!wx?.wet,
      swimming: (sim.water?.depth(x, z) ?? 0) >= (sim.water?.swim ?? Infinity) && player.Player.seated[e] !== 1,
      jacket: worn(rules.warmth.jacket),
    };
  };
  const chill = (ctx: SimContext) => {
    const w = rules.warmth;
    warmth = warmthStep(warmth, w, exposure(), ctx.dt);
    const now = warmth <= -w.warn ? 'cold' : warmth >= w.warn ? 'hot' : 'ok';
    if (now !== level) {
      level = now;
      ctx.events.emit('hazards/warmth', { level: now });
      bump();
    }
    if (Math.abs(warmth) >= 1 && !combat.isDead(e)) combat.hurt(ctx, e, w.dps * ctx.dt);
  };

  // ── Toxic zones ───────────────────────────────────────────────────────────────────────────────
  const zoneAt = (x: number, z: number) => rules.toxic.zones.find((q) => Math.hypot(x - q.x, z - q.z) <= q.r) ?? null;
  const masked = () => worn(rules.toxic.mask) && (filter > 0 || inventory.backpack.count(rules.toxic.filter) > 0);
  /** A worn mask breathes through a filter (a spent one swapped for the next in the pack); false without one. */
  const breatheMasked = (ctx: SimContext) => {
    const t = rules.toxic;
    if (!worn(t.mask)) return false;
    if (filter <= 0 && inventory.backpack.remove(t.filter, 1) > 0) {
      filter = t.filterSeconds;
      inventory.bump();
      bump();
    }
    if (filter <= 0) return false;
    filter = Math.max(0, filter - ctx.dt);
    return true;
  };
  const breathe = (ctx: SimContext) => {
    const t = rules.toxic;
    const { x, z } = here();
    const q = zoneAt(x, z);
    if ((q?.id ?? null) !== zone) {
      zone = q?.id ?? null;
      ctx.events.emit('hazards/toxic', { zone: q?.name ?? null, masked: masked() });
      bump();
    }
    if (!q) {
      toxin = Math.max(0, toxin - t.recover * ctx.dt);
      return;
    }
    if (breatheMasked(ctx)) return;
    toxin = Math.min(1, toxin + t.rate * ctx.dt);
    if (toxin >= 1 && !combat.isDead(e)) combat.hurt(ctx, e, t.dps * ctx.dt);
  };

  // ── The rain tank ─────────────────────────────────────────────────────────────────────────────
  const fillTank = (ctx: SimContext) => {
    const stash = inventory.stash;
    if (!weather()?.wet || !stash) return;
    if ((tank += ctx.dt) < rules.tank.every) return;
    tank = 0;
    if (stash.count(rules.tank.item) >= rules.tank.max) return;
    stash.add(rules.tank.item, 1, inventory.rules);
    inventory.bump();
    ctx.events.emit('hazards/tank', { count: stash.count(rules.tank.item) });
  };

  sim.addSystem(
    'hazards',
    (ctx) => {
      for (const c of ctx.commands) {
        if (c.type === 'hazards/debugIgnite') fires.ignite(ctx, c.payload.wall, 'lit', ctx.events);
        if (c.type === 'hazards/debugStrike') strike(ctx);
      }
      const held = player.Player.interact[e] === 1;
      const pressed = held && !wasHeld;
      wasHeld = held;
      const d = pressed ? dousable(here().x, here().z) : -1;
      if (d >= 0) douse(ctx, d);
      lightning(ctx);
      spark(ctx);
      fires.step(ctx, !!weather()?.wet);
      burned(ctx);
      chill(ctx);
      breathe(ctx);
      fillTank(ctx);
    },
    MOVEMENT_ORDER - 3,
  );

  persist(sim, {
    key: 'hazards',
    schema: v.object({ burning: v.array(v.tuple([S.int, S.num])), warmth: S.num, toxin: S.num, filter: S.num }),
    save: () => ({ burning: [...fires.burning], warmth, toxin, filter }),
    load: (d) => {
      fires.burning.clear();
      for (const [i, left] of d.burning) if (fires.flammable(i)) fires.burning.set(i, left);
      [warmth, toxin, filter] = [Math.max(-1, Math.min(1, d.warmth)), Math.max(0, Math.min(1, d.toxin)), Math.max(0, d.filter)];
      bump();
    },
  });

  return {
    burning: () => [...fires.burning].map(([wall, left]) => ({ wall, left })),
    warmth: () => warmth,
    toxin: () => toxin,
    zoneAt: (x, z) => {
      const q = zoneAt(x, z);
      return q ? { id: q.id, name: q.name } : null;
    },
    masked,
    filter: () => filter,
    dousable,
    version: () => version + fires.burning.size * 1000,
  };
}
