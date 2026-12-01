import { entityExists } from 'bitecs';
import * as v from 'valibot';
import { persist, S } from '../persist';
import type { Content } from '../../content';
import { getNoise } from '../ai/senses';
import { getBase, type BaseHandle } from '../base';
import { getCombat } from '../combat';
import type { SimContext, Simulation } from '../simulation';
import { registerClock } from '../time';
import { getZombies } from '../zombies';
import { getPerception } from '../ai/senses';
import { playerOf } from '../player';
import { siegeOf } from '../siege/hook';
import type { SiegeResult } from '../siege/simulate';
import { adjustPlan, planNight, type NightPlan, type PlannedWave } from './plan';
import { campaignOf } from '../campaign/hook';
import { runOf } from '../run';

export type { PlannedWave } from './plan';

/** waiting (day/dusk) → wave ⇄ gap → clear (all waves done, night goes on) → dawn → waiting… */
type NightState = 'waiting' | 'wave' | 'gap' | 'clear' | 'dawn';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Ring the bell (B19): during a gap, the next wave comes now, for more XP. */
    'night/bell': Record<string, never>;
    /** Debug only (`?debug=1`, tests): kills the current wave. */
    'night/clearWave': Record<string, never>;
    /** Sleep through the rest of the night (B38: an outpost's bed): the siege at home is simulated, then it's dawn. */
    'night/sleep': Record<string, never>;
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    /** The night moved on: `wave` is 0-based (the wave starting, or the one just survived during a gap). */
    'night/phase': { phase: NightState; wave: number; waves: number };
    /** Tonight's plan is set (at dusk): the forecast. */
    'night/forecast': { night: number; big: boolean; final?: boolean };
    /** The bell was rung: wave `wave` (0-based) comes early. */
    'night/bell': { wave: number };
    /** A wall or gate broke during the night (stations don't count): the second cost of a breach is the dawn bonus. */
    'night/breach': { breaches: number; stationsHit: number };
    /** Dawn: how the night went. `bonus` is the dawn bonus share (1 = full) left after breaches. */
    'night/dawn': { night: number; big: boolean; killed: number; sent: number; breaches: number; bells: number; bonus: number };
    /** At dawn after waves were simulated (B38, Rook away): what the siege did to the home. */
    'siege/report': { waves: number; damage: number; broken: number; breaches: number; stationsHit: number };
  }
}

export interface NightHandle {
  id: string;
  phase(): NightState;
  /** Current (or last) wave, 0-based. */
  wave(): number;
  /** Waves tonight (from the plan; the hand-made night's count before one is set). */
  waves(): number;
  /** Seconds left in a wave (its timeout) or a gap; 0 otherwise. */
  timeLeft(): number;
  /** Zombies from the current wave still standing. */
  alive(): number;
  /** Total zombies the night has sent so far. */
  spawned(): number;
  /** Tonight's plan (the forecast), from dusk until the next morning; null during the day. */
  plan(): NightPlan | null;
  /** The wave the next-wave card shows: during a gap, the one coming. */
  next(): PlannedWave | null;
  breaches(): number;
  bells(): number;
  /** The dawn bonus share left (1 minus `dawnPenalty` per breach). */
  bonus(): number;
  /** Seconds Rook was loud since dawn (the noise the horde follows). */
  loudSeconds(): number;
  /** The wave under way was called early by the bell (its kills give more XP, B20). */
  bellWave(): boolean;
  /** The wave under way is the home's simulated siege (B38): Rook is away. */
  siege(): boolean;
}

const nights = new WeakMap<Simulation, NightHandle>();
const warnings = new WeakMap<Simulation, { point: string; budget: number }>();

/**
 * A horde warning for tonight (B25, the radio): the director plans the night with it at dusk (the
 * forecast shows it, and it's exactly what comes). Cleared at dawn; null clears it now.
 */
export function warnTonight(sim: Simulation, w: { point: string; budget: number } | null): void {
  if (w) warnings.set(sim, w);
  else warnings.delete(sim);
}

/** The simulation's night director, if there's a base to defend (build mode shows the forecast, B19). */
export function getNight(sim: Simulation): NightHandle | undefined {
  return nights.get(sim);
}

/**
 * The night director (B10; the clock drives it since B12; plans each night since B19, BUILD_PLAN
 * §5.9 and GAME_PLAN §7). At dusk it plans tonight from the night number, the defense rating, the
 * weakest wall and the day's noise (`planNight`): that plan is the forecast, and exactly what spawns.
 * At nightfall each wave spawns and hunts Rook; a wave ends when it's all dead or after its timeout,
 * then a gap (the next-wave card), then the next. Ringing the bell in a gap brings the next wave now.
 * A breach costs twice: stations near it take damage and the dawn bonus drops. At dawn the
 * leftovers shamble back where they came from and the night's tally goes out (`night/dawn`).
 */
export function registerNight(sim: Simulation, content: Content, nightId: string): NightHandle {
  const def = content.nights.get(nightId);
  const baseDef = content.bases.get(def.base);
  const rules = content.balance.director;
  const zombies = getZombies(sim, content);
  const combat = getCombat(sim, content);
  const noise = getNoise(sim);
  const clock = registerClock(sim, content); // the clock drives the night (time/phase events)
  let phase: NightState = 'waiting';
  let wave = 0;
  let left = 0;
  let total = 0;
  let plan: NightPlan | null = null;
  let breaches = 0,
    bells = 0,
    loud = 0,
    stationsHit = 0;
  const rung = new Set<number>();
  const alive: number[] = [];
  // The siege (B38): waves simulated while Rook is away, what's still to land, and the night's tally.
  const SIEGE = content.balance.director.siege;
  let pending: SiegeResult | null = null;
  const report = { waves: 0, damage: 0, broken: 0, breaches: 0, stationsHit: 0 };
  const rook = () => playerOf(sim);
  const away = () => {
    if (!siegeOf(sim)) return false; // not loaded yet: the night is real
    const p = rook(),
      base = getBase(sim);
    if (!p || !base) return false;
    const T = sim.c.Transform;
    return Math.hypot((T.x[p.eid] ?? 0) - base.home.x, (T.z[p.eid] ?? 0) - base.home.z) > SIEGE.away;
  };
  /** Home's walls only (an outpost's few walls stand far off, B38). */
  const atHome = (i: number) => {
    const b = getBase(sim)?.walls.box[i],
      base = getBase(sim);
    return !!b && !!base && Math.hypot(b.x - base.home.x, b.z - base.home.z) <= content.balance.build.radius + 2;
  };
  /** Every zombie the night sent and where it came from, for the retreat at dawn. */
  const sent: { eid: number; x: number; z: number }[] = [];

  const enter = (p: NightState, w: number, seconds: number) => {
    phase = p;
    wave = w;
    left = seconds;
    sim.events.emit('night/phase', { phase: p, wave: w, waves: plan?.waves.length ?? def.waves.length });
  };

  /** Where the base's weakest wall and its gate are now (the director's targets). */
  const targets = (base: BaseHandle | undefined) => {
    if (!base) return { weakest: null, gate: null };
    const box = (i: number) => (i >= 0 ? (base.walls.box[i] ?? null) : null);
    const gate = base.walls.gate.findIndex((g, i) => g === 1 && base.walls.exists[i] === 1);
    return { weakest: box(base.weakest()), gate: box(gate) };
  };
  const forecast = () => {
    const base = getBase(sim);
    plan = planNight(content, nightId, {
      night: clock.day(),
      rating: base?.rating() ?? 0,
      loudSeconds: loud,
      ...targets(base),
      warning: warnings.get(sim) ?? null,
    });
    const F = content.balance.campaign?.final;
    const finalNight = !!F && !!campaignOf(sim)?.finalTonight(plan.night);
    plan = adjustPlan(plan, runOf(sim).horde, finalNight && F ? { ...F, spawn: baseDef.spawnPoints[0]?.id ?? '' } : null);
    sim.events.emit('night/forecast', { night: plan.night, big: plan.big, final: !!plan.final });
  };

  /** Rook is away: the home's wave is simulated (it lands when its time is up), and a share hunts him where he is. */
  const siegeStart = (w: number, planned: PlannedWave) => {
    const base = getBase(sim);
    pending = base ? (siegeOf(sim)?.wave(content, base, planned, (x, z) => getPerception(sim).slowAt(x, z), atHome) ?? null) : null;
    report.waves++;
    const p = rook();
    if (p) {
      const T = sim.c.Transform;
      for (const eid of siegeOf(sim)?.hunters(
        sim,
        zombies,
        planned,
        SIEGE.hunters,
        { x: T.x[p.eid] ?? 0, z: T.z[p.eid] ?? 0 },
        SIEGE.ring,
      ) ?? []) {
        combat.Health.max[eid] = combat.Health.hp[eid] = combat.Health.max[eid]! * plan!.health;
        sent.push({ eid, x: T.x[eid] ?? 0, z: T.z[eid] ?? 0 });
        total++;
      }
    }
    enter('wave', w, planned.timeout);
  };
  /** The simulated wave's blows land (walls break and breaches cost as usual). */
  const siegeLand = (ctx: SimContext) => {
    if (!pending) return;
    const before = { breaches, hit: stationsHit };
    const r = siegeOf(sim)?.land(ctx, pending) ?? { damage: 0, broken: 0 };
    pending = null;
    report.damage += r.damage;
    report.broken += r.broken;
    report.breaches += breaches - before.breaches;
    report.stationsHit += stationsHit - before.hit;
  };

  const startWave = (w: number) => {
    if (!plan) forecast();
    const planned = plan!.waves[w]!;
    alive.length = 0;
    if (away()) return siegeStart(w, planned);
    for (const s of planned.spawns) {
      const point = baseDef.spawnPoints.find((p) => p.id === s.point)!;
      for (let i = 0; i < s.count; i++) {
        const a = sim.rng.range(-Math.PI, Math.PI),
          r = Math.sqrt(sim.rng.next()) * point.radius;
        const eid = zombies.spawn(s.zombie, point.x + Math.sin(a) * r, point.z + Math.cos(a) * r, point.radius);
        combat.Health.max[eid] = combat.Health.hp[eid] = combat.Health.max[eid]! * plan!.health; // tougher as the nights go on
        zombies.brain.alert(eid);
        alive.push(eid);
        sent.push({ eid, x: point.x, z: point.z });
        total++;
      }
    }
    enter('wave', w, planned.timeout);
  };

  const standDown = () => {
    let killed = 0;
    for (const s of sent) {
      if (!entityExists(sim.world, s.eid) || combat.isDead(s.eid)) {
        killed++;
        continue;
      }
      zombies.brain.reset(s.eid);
      zombies.Zombie.homeX[s.eid] = s.x;
      zombies.Zombie.homeZ[s.eid] = s.z;
    }
    sim.events.emit('night/dawn', {
      night: plan?.night ?? clock.day(),
      big: plan?.big ?? false,
      killed,
      sent: sent.length,
      breaches,
      bells,
      bonus: bonus(),
    });
    if (report.waves > 0) sim.events.emit('siege/report', { ...report });
    sent.length = 0;
    alive.length = 0;
    enter('dawn', wave, 0);
  };
  const bonus = () => Math.max(0, 1 - breaches * rules.breach.dawnPenalty);

  /** A breach costs twice: stations near it are wrecked a bit, and the dawn bonus drops. */
  sim.events.on('base/wallBroken', (e) => {
    const base = getBase(sim);
    if (!base || base.walls.station[e.wall] || (phase !== 'wave' && phase !== 'gap' && phase !== 'clear')) return;
    breaches++;
    let hit = 0;
    base.walls.station.forEach((s, i) => {
      const b = base.walls.box[i];
      if (!s || !b || !base.walls.exists[i] || !base.walls.active[i] || Math.hypot(b.x - e.x, b.z - e.z) > rules.breach.radius) return;
      base.damage(i, (base.walls.max[i] ?? 0) * rules.breach.stationDamage);
      hit++;
    });
    stationsHit += hit;
    sim.events.emit('night/breach', { breaches, stationsHit: hit });
  });

  sim.events.on('time/phase', (e) => {
    if (e.phase === 'dusk') forecast();
    else if (e.phase === 'night' && phase === 'waiting') startWave(0);
    else if (e.phase === 'dawn' && phase !== 'waiting') standDown();
    else if (e.phase === 'day') {
      [plan, breaches, bells, loud, stationsHit, pending] = [null, 0, 0, 0, 0, null];
      Object.assign(report, { waves: 0, damage: 0, broken: 0, breaches: 0, stationsHit: 0 });
      rung.clear();
      enter('waiting', 0, 0);
    }
  });

  // Registered later in the day (e.g. `?time=dusk` or `?time=night`): plan now; at night the waves start now.
  if (clock.phase() === 'dusk') forecast();
  if (clock.phase() === 'night') startWave(0);

  /**
   * Sleep through what's left of the night (B38, an outpost's bed, never at home): every wave still
   * to come is simulated against the home and lands now, then it's dawn.
   */
  const sleep = (ctx: SimContext) => {
    const p = clock.phase();
    if ((p !== 'dusk' && p !== 'night') || !away()) return;
    if (!plan) forecast();
    siegeLand(ctx);
    const from = { waiting: 0, wave: wave + 1, gap: wave + 1 }[phase as string] ?? plan!.waves.length;
    const base = getBase(sim);
    for (let w = from; w < plan!.waves.length && base; w++) {
      pending = siegeOf(sim)?.wave(content, base, plan!.waves[w]!, (x, z) => getPerception(sim).slowAt(x, z), atHome) ?? null;
      report.waves++;
      if (phase === 'waiting') phase = 'clear'; // so dawn stands the night down and reports
      siegeLand(ctx);
    }
    if (phase !== 'clear' && phase !== 'dawn') phase = 'clear';
    clock.jumpTo('dawn');
  };

  const ring = (ctx: SimContext) => {
    if (phase !== 'gap' || !plan || wave + 1 >= plan.waves.length) return;
    bells++;
    rung.add(wave + 1);
    ctx.events.emit('night/bell', { wave: wave + 1 });
    startWave(wave + 1);
  };

  /** The day's noise draws the horde: seconds Rook was loud, until nightfall. */
  const listen = (ctx: SimContext) => {
    const p = clock.phase();
    if ((p === 'day' || p === 'dusk') && noise.loudness(sim.tick * ctx.dt, 1) >= rules.noise.loud) loud += ctx.dt;
  };
  /** A wave ends when it's all dead or times out; then a gap, or the night is clear. */
  const runWave = (ctx: SimContext) => {
    // Forget the dead as soon as they fall (their ids get recycled once the corpse is cleared).
    for (let i = alive.length - 1; i >= 0; i--) if (combat.isDead(alive[i]!)) alive.splice(i, 1);
    if (pending && left > 0) return; // a simulated wave runs its full time
    siegeLand(ctx);
    if (alive.length > 0 && left > 0) return;
    if (wave + 1 >= (plan?.waves.length ?? 0)) enter('clear', wave, 0);
    else enter('gap', wave, rules.gap);
  };

  sim.addSystem('night/director', (ctx) => {
    for (const c of ctx.commands) {
      if (c.type === 'night/bell') ring(ctx);
      else if (c.type === 'night/clearWave') for (const e of alive) combat.hurt(ctx, e, Infinity);
      else if (c.type === 'night/sleep') sleep(ctx);
    }
    listen(ctx);
    if (phase !== 'wave' && phase !== 'gap') return;
    left -= ctx.dt;
    if (phase === 'wave') runWave(ctx);
    else if (left <= 1e-6) startWave(wave + 1);
  });

  // Saves (B21; never at night): the day's noise so far, and tonight's plan once it's set at dusk.
  const Wave = v.object({ timeout: S.num, spawns: v.array(v.object({ zombie: v.string(), count: S.int, point: v.string() })) });
  persist(sim, {
    key: 'night',
    schema: v.object({
      loud: S.num,
      plan: v.nullable(
        v.object({ night: S.int, big: v.boolean(), budget: S.num, health: S.num, waves: v.array(Wave), final: v.optional(v.boolean()) }),
      ),
    }),
    save: () => ({ loud, plan }),
    load: (d) => {
      loud = d.loud;
      // The forecast stays what it was at dusk (the rating may have changed since).
      if (d.plan && clock.phase() === 'dusk' && d.plan.waves.every((w) => w.spawns.every((s) => content.zombies.has(s.zombie))))
        plan = d.plan;
    },
  });
  const handle: NightHandle = {
    id: def.id,
    phase: () => phase,
    wave: () => wave,
    waves: () => plan?.waves.length ?? def.waves.length,
    timeLeft: () => Math.max(0, left),
    alive: () => alive.length,
    spawned: () => total,
    plan: () => plan,
    next: () => (phase === 'gap' && plan ? (plan.waves[wave + 1] ?? null) : null),
    breaches: () => breaches,
    bells: () => bells,
    bonus,
    loudSeconds: () => loud,
    bellWave: () => phase === 'wave' && rung.has(wave),
    siege: () => phase === 'wave' && pending !== null,
  };
  nights.set(sim, handle);
  return handle;
}
