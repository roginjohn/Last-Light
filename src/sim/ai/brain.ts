import { hasComponent, query } from 'bitecs';
import type { Content, Zombie as ZombieDef } from '../../content';
import { SIM_STEP } from '../../core/fixedStep';
import { getBase } from '../base';
import { getCombat, type StrikeStats } from '../combat';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { crossesDeep } from '../water';
import { createBlackboard, resetBlackboard, type Blackboard } from './blackboard';
import { action, condition, selector, sequence, Status, type Node } from './bt';
import { createGatePicker } from './gates';
import { separateFrom } from './separation';
import { trackStuck } from './stuck';
import { getNav, navArea } from './nav';
import { canSee, chooseTarget, getNoise, getPerception, type NoiseBoard, type SensedPoint } from './senses';

declare module '../../core/events' {
  interface GameEventMap {
    /** A zombie starts (`start`) or finishes an attack: visuals play the claw. Reused object. */
    'ai/attack': { eid: number; start: boolean; kind: 'claw' | 'bang' };
    /** A zombie's blow lands on a breakable wall (B10). Reused object. */
    'ai/wallHit': { eid: number; wall: number; damage: number };
    /** A Brute made for a gate (B23): the HUD says so once per Brute. */
    'ai/gateTarget': { eid: number; wall: number };
  }
}

/** What each zombie is doing (the renderer and debug overlay read it). */
export const AiState = { Wander: 0, Investigate: 1, Chase: 2, Attack: 3, Unstick: 4, Breach: 5 } as const;
/** Simulation level of detail by distance to the player. */
const AiLod = { Near: 0, Mid: 1, Far: 2 } as const;

const TARGET_NONE = 0,
  TARGET_PLAYER = 1,
  TARGET_NOISE = 2;

/** Hooks into the zombie module's own stores (wander needs them). */
export interface ZombieBody {
  type: Uint16Array;
  heading: Float32Array;
  homeX: Float32Array;
  homeZ: Float32Array;
  leash: Float32Array;
}

interface Agent {
  ctx: SimContext;
  e: number;
  def: ZombieDef;
  prey: number;
  preyDist: number;
}

/**
 * Zombie AI v1 (B09, BUILD_PLAN.md §5.8). Senses and target choice run on a staggered decision
 * schedule (`decisionHz`, slower further out); the behavior tree runs every tick for steering and
 * attacks. Chasers seek directly when they can see the target and follow a shared flow field when
 * they can't; separation keeps them from stacking, so they surround. Far away they just wander.
 */
export function registerZombieAI(
  sim: Simulation,
  content: Content,
  Z: ZombieBody,
): {
  bb: Blackboard;
  noise: NoiseBoard;
  stats: { stuck: number; flowBuilds: () => number };
  /** Makes a zombie hunt the prey from now on (night waves). */
  alert(e: number): void;
  /**
   * Scout's lure (B24): `on` makes a zombie stop hunting and follow noises (Scout's barks); `off`
   * puts back what it was doing (a night hunter hunts again).
   */
  distract(e: number, on: boolean): void;
  /** 0 unaware, 1 suspicious ("?"), 2 alerted ("!") (B15). */
  awareness(e: number): 0 | 1 | 2;
  /** Clears a (possibly recycled) entity's blackboard; call on spawn. */
  reset(e: number): void;
} {
  const ai = content.balance.ai;
  const types = content.zombies.all;
  const wander = content.balance.zombies;
  const combat = getCombat(sim, content);
  const { Transform: T, Velocity: V, Body, Prey } = sim.c;
  const bb = createBlackboard();

  const noise = getNoise(sim);
  const heard: SensedPoint = { x: 0, z: 0, time: 0, dist: 0, range: 0 };
  const dir = { x: 0, z: 0 };
  const attackEvent: { eid: number; start: boolean; kind: 'claw' | 'bang' } = { eid: 0, start: false, kind: 'claw' };
  const wallEvent = { eid: 0, wall: 0, damage: 0 };
  const claws: StrikeStats[] = types.map((d) => ({
    id: `claw:${d.id}`,
    damage: d.damage,
    damageType: 'edged',
    range: d.attackRange,
    arc: Math.PI * 2,
    knockback: 0.3,
    stagger: 0.25,
    critChance: 0,
    feedback: 'small',
  }));
  const nearPeriod = Math.max(1, Math.round(1 / (ai.decisionHz * SIM_STEP)));
  const farPeriod = Math.max(1, Math.round(1 / (ai.farDecisionHz * SIM_STEP)));
  const nav = getNav(sim, {
    fieldSize: ai.flowFieldSize,
    wallCost: content.balance.base.wallCost,
    area: navArea(content.maps.get(content.balance.world.map)),
  });
  let fieldReady = false;
  const stats = { stuck: 0, flowBuilds: () => (fieldReady ? nav.field().builds : 0) };
  const agent: Agent = { ctx: null as unknown as SimContext, e: 0, def: types[0]!, prey: -1, preyDist: Infinity };

  // The player got back up: the crowd loses track of him (no spawn-camping).
  sim.events.on('player/respawned', () => {
    bb.target.fill(TARGET_NONE);
    bb.seenAt.fill(-1e9);
    bb.attackT.fill(-1);
    noise.clear();
  });
  // Noise: swings that connect make noise at the target (a silent takedown makes none, B15); a shot
  // that lands only thuds (B50: the shot itself was heard where it was fired).
  sim.events.on('combat/hit', (h) => {
    const def = content.weapons.has(h.weapon) ? content.weapons.get(h.weapon) : null;
    const w = def ? (def.class === 'ranged' ? 2 : def.noise) : h.weapon === 'takedown' ? 0 : 4;
    noise.emit(h.x, h.z, w, sim.tick * SIM_STEP, hasComponent(sim.world, h.attacker, Prey));
  });

  const perception = () => getPerception(sim);
  // The Drowned (B33): quick in the water, slow out of it.
  const drowned = new Set(content.zombies.all.flatMap((z, i) => (z.behavior === 'drowned' ? [i] : [])));
  const waterPace = (e: number): number => {
    if (!drowned.has(Z.type[e]!) || !sim.water) return 1;
    return sim.water.depth(T.x[e]!, T.z[e]!) >= sim.water.wade ? content.balance.zombies.drownedWater : content.balance.zombies.drownedLand;
  };
  const speedTo = (e: number, dx: number, dz: number, speed: number) => {
    speed *= perception().slowAt(T.x[e]!, T.z[e]!) * waterPace(e); // caught in a light (B15); the Drowned (B33)
    const len = Math.hypot(dx, dz);
    V.x[e] = len > 1e-6 ? (dx / len) * speed : 0;
    V.z[e] = len > 1e-6 ? (dz / len) * speed : 0;
  };

  const doWander = (a: Agent): Status => {
    const e = a.e;
    bb.state[e] = AiState.Wander;
    const dx = Z.homeX[e]! - T.x[e]!,
      dz = Z.homeZ[e]! - T.z[e]!;
    let heading = Z.heading[e]! + a.ctx.rng.range(-wander.wanderTurn, wander.wanderTurn);
    if (Math.hypot(dx, dz) > Z.leash[e]!) heading = Math.atan2(dx, dz);
    Z.heading[e] = heading;
    const speed = a.def.speed * wander.wanderSpeedScale;
    V.x[e] = Math.sin(heading) * speed;
    V.z[e] = Math.cos(heading) * speed;
    return Status.Success;
  };

  const inReach = (a: Agent) => a.prey >= 0 && a.preyDist - Body.radius[a.e]! - Body.radius[a.prey]! <= a.def.attackRange;

  /** One swing: wind-up, the blow lands (`land`), recovery, cooldown. Shared by clawing and wall-banging. */
  const swingAt = (a: Agent, kind: 'claw' | 'bang', land: (a: Agent) => void): Status => {
    const e = a.e;
    V.x[e] = V.z[e] = 0;
    if (bb.attackT[e]! < 0) {
      if (bb.attackCd[e]! > 0) return Status.Running;
      bb.attackT[e] = 0;
      bb.struck[e] = 0;
      emitAttack(a.ctx, e, true, kind);
    }
    bb.attackT[e] = bb.attackT[e]! + a.ctx.dt;
    if (!bb.struck[e] && bb.attackT[e]! >= a.def.attackWindup) {
      bb.struck[e] = 1;
      land(a);
    }
    if (bb.attackT[e]! >= a.def.attackWindup + 0.25) {
      bb.attackT[e] = -1;
      bb.attackCd[e] = a.def.attackInterval / perception().slowAt(T.x[e]!, T.z[e]!); // light (B15, B23) slows blows too
      emitAttack(a.ctx, e, false, kind);
      return Status.Success;
    }
    return Status.Running;
  };
  const emitAttack = (ctx: SimContext, e: number, start: boolean, kind: 'claw' | 'bang') => {
    attackEvent.eid = e;
    attackEvent.start = start;
    attackEvent.kind = kind;
    ctx.events.emit('ai/attack', attackEvent);
  };
  const claw = (a: Agent) => combat.hitOne(a.ctx, a.e, a.prey, claws[Z.type[a.e]!]!);
  const bang = (a: Agent) => {
    wallEvent.eid = a.e;
    wallEvent.wall = bb.wall[a.e]!;
    wallEvent.damage = a.def.structureDamage;
    a.ctx.events.emit('ai/wallHit', wallEvent);
  };

  const doAttack = (a: Agent): Status => {
    bb.state[a.e] = AiState.Attack;
    if (a.prey >= 0) T.rot[a.e] = Math.atan2(T.x[a.prey]! - T.x[a.e]!, T.z[a.prey]! - T.z[a.e]!);
    return swingAt(a, 'claw', claw);
  };

  /** Batters the wall in the way (B10) until it breaks; the swing finishes even if it breaks mid-way. */
  const doBreach = (a: Agent): Status => {
    bb.state[a.e] = AiState.Breach;
    const r = swingAt(a, 'bang', bang);
    if (r === Status.Success) bb.wall[a.e] = -1; // look again before the next swing (it may be down)
    return r;
  };

  const gates = createGatePicker(sim);
  /** Zombies Scout is luring (B24), and whether each was hunting (it hunts again when the lure ends). */
  const distracted = new Map<number, boolean>();
  const gateFor = (a: Agent): number => {
    if (a.def.behavior !== 'brute' || bb.target[a.e] !== TARGET_PLAYER) return -1;
    if (bb.los[a.e] && a.preyDist < ai.bruteEngage) return -1;
    return gates.pick(a.ctx, a.e);
  };

  /** Walks to the gate, then batters it (the swing finishes even if the gate breaks mid-way). */
  const doGate = (a: Agent): Status => {
    const e = a.e,
      g = bb.wall[e]!;
    const b = getBase(sim)?.walls.box[g];
    if (!b) return Status.Failure;
    const dx = b.x - T.x[e]!,
      dz = b.z - T.z[e]!;
    const dist = Math.hypot(dx, dz);
    if (bb.attackT[e]! >= 0 || dist <= b.hw * 0.5 + Body.radius[e]! + a.def.attackRange + b.hd) {
      T.rot[e] = Math.atan2(dx, dz);
      return doBreach(a);
    }
    bb.state[e] = AiState.Chase;
    if (bb.unstickT[e]! > 0) {
      bb.unstickT[e] = bb.unstickT[e]! - a.ctx.dt;
      bb.state[e] = AiState.Unstick;
      speedTo(e, bb.ux[e]!, bb.uz[e]!, a.def.speed);
      return Status.Running;
    }
    speedTo(e, dx, dz, a.def.speed);
    trackProgress(a.ctx, e, dx, dz, dist);
    return Status.Running;
  };

  /** The breakable wall just ahead along the flow field, or −1. */
  const wallAhead = (e: number): number => {
    if (!fieldReady || !nav.field().direction(T.x[e]!, T.z[e]!, dir)) return -1;
    const reach = Body.radius[e]! + 0.45;
    let w = nav.wallAt(T.x[e]! + dir.x * reach, T.z[e]! + dir.z * reach);
    if (w < 0) w = nav.wallAt(T.x[e]! + dir.x * (reach + 0.5), T.z[e]! + dir.z * (reach + 0.5));
    if (w >= 0) T.rot[e] = Math.atan2(dir.x, dir.z);
    return w;
  };

  const doChase = (a: Agent): Status => {
    const e = a.e,
      ctx = a.ctx;
    const toPlayer = bb.target[e] === TARGET_PLAYER;
    bb.state[e] = toPlayer ? AiState.Chase : AiState.Investigate;
    let gx = bb.tx[e]!,
      gz = bb.tz[e]!;
    const x = T.x[e]!,
      z = T.z[e]!;
    let dist = Math.hypot(gx - x, gz - z);
    if (!toPlayer && dist < 1) {
      bb.target[e] = TARGET_NONE; // investigated: nothing here
      return Status.Failure;
    }
    // Runners swing out to the side and come in from the flank.
    if (toPlayer && a.def.behavior === 'runner' && dist > 4) {
      const px = -(gz - z) / dist,
        pz = (gx - x) / dist; // perpendicular to the approach
      gx += px * ai.flankOffset * bb.side[e]!;
      gz += pz * ai.flankOffset * bb.side[e]!;
      dist = Math.hypot(gx - x, gz - z);
    }
    const speed = toPlayer || distracted.has(e) ? a.def.speed : a.def.speed * 0.6; // lured (B24): after Scout at full tilt
    if (bb.unstickT[e]! > 0) {
      bb.unstickT[e] = bb.unstickT[e]! - ctx.dt;
      bb.state[e] = AiState.Unstick;
      speedTo(e, bb.ux[e]!, bb.uz[e]!, speed);
      return Status.Running;
    }
    const direct = bb.los[e] && !crossesDeep(ctx.water, x, z, gx, gz); // deep water between (B26): the field leads round, to a ford
    if (direct || !toPlayer || !fieldReady || !nav.field().direction(x, z, dir)) speedTo(e, gx - x, gz - z, speed);
    else speedTo(e, dir.x, dir.z, speed);
    trackProgress(ctx, e, gx - x, gz - z, dist);
    return Status.Running;
  };

  const trackProgress = (ctx: SimContext, e: number, dx: number, dz: number, dist: number): void => {
    if (trackStuck(bb, ai, ctx, e, dx, dz, dist)) stats.stuck++;
  };

  const tree: Node<Agent> = selector('zombie', [
    sequence('gate', [
      condition('a Brute with a gate to break', (a) => {
        if (bb.attackT[a.e]! >= 0) return bb.gateLock[a.e] === 1; // mid-swing on the gate
        const g = gateFor(a);
        bb.gateLock[a.e] = g >= 0 ? 1 : 0;
        if (g >= 0) bb.wall[a.e] = g;
        return g >= 0;
      }),
      action('go for the gate', doGate),
    ]),
    sequence('breach', [
      condition(
        'mid-bang, or a wall between us and the prey',
        (a) =>
          (bb.attackT[a.e]! >= 0 && bb.wall[a.e]! >= 0) ||
          (bb.attackT[a.e]! < 0 && bb.target[a.e] === TARGET_PLAYER && !bb.los[a.e] && (bb.wall[a.e] = wallAhead(a.e)) >= 0),
      ),
      action('bang', doBreach),
    ]),
    sequence('attack', [
      condition(
        'prey in reach or mid-swing',
        (a) => bb.attackT[a.e]! >= 0 || (bb.target[a.e] === TARGET_PLAYER && bb.los[a.e] === 1 && inReach(a)),
      ),
      action('claw', doAttack),
    ]),
    sequence('chase', [condition('has target', (a) => bb.target[a.e] !== TARGET_NONE), action('move to target', doChase)]),
    action('wander', doWander),
  ]);

  /** Senses + utility: who to go after. */
  const decide = (a: Agent, now: number): void => {
    const e = a.e;
    const sightAngle = (a.def.sightAngle * Math.PI) / 180;
    let seen = false;
    if (a.prey >= 0) {
      seen = canSee(
        sim.collision,
        ai,
        T.x[e]!,
        T.z[e]!,
        T.rot[e]!,
        a.def.sightRange,
        sightAngle,
        T.x[a.prey]!,
        T.z[a.prey]!,
        Prey.crouched[a.prey] === 1,
        perception().visibility(T.x[a.prey]!, T.z[a.prey]!),
        content.balance.stealth.crouchAware,
      );
      if (seen) {
        bb.seenAt[e] = now;
        bb.los[e] = 1;
      } else bb.los[e] = sim.collision.segmentClear(T.x[e]!, T.z[e]!, T.x[a.prey]!, T.z[a.prey]!) ? 1 : 0;
    }
    bb.seeing[e] = seen ? 1 : 0;
    const hunting = bb.hunter[e] === 1 && a.prey >= 0;
    if (hunting) bb.seenAt[e] = now;
    const gotNoise = noise.heard(T.x[e]!, T.z[e]!, a.def.hearingRange, now, ai.memory, heard);
    const pick = chooseTarget(
      ai,
      now,
      seen || hunting,
      bb.seenAt[e]!,
      a.preyDist,
      a.def.sightRange,
      gotNoise ? heard : null,
      bb.target[e]!,
    );
    if (pick !== bb.target[e]) {
      bb.bestDist[e] = Infinity;
      bb.stuckT[e] = 0;
    }
    bb.target[e] = pick;
    if (pick === TARGET_PLAYER && a.prey >= 0 && (seen || now - bb.seenAt[e]! < 0.5)) {
      bb.tx[e] = T.x[a.prey]!;
      bb.tz[e] = T.z[a.prey]!;
    } else if (pick === TARGET_NOISE) {
      bb.tx[e] = heard.x;
      bb.tz[e] = heard.z;
    }
  };

  sim.addSystem(
    'ai/zombies',
    (ctx) => {
      agent.ctx = ctx;
      const now = ctx.tick * ctx.dt;
      // The prey (one player for now; survivors later) and the shared flow field toward it.
      let prey = -1;
      for (const p of query(ctx.world, [Prey])) if (!combat.isDead(p)) prey = p;
      if (prey >= 0) {
        nav.field().build(T.x[prey]!, T.z[prey]!);
        fieldReady = true;
      }
      for (const e of query(ctx.world, [Z, V, T])) stepZombie(ctx, e, prey, now);
    },
    MOVEMENT_ORDER - 10,
  );

  const stepZombie = (ctx: SimContext, e: number, prey: number, now: number): void => {
    if (combat.isDisabled(e)) {
      if (bb.attackT[e]! >= 0) bb.attackT[e] = -1; // interrupted
      return;
    }
    bb.attackCd[e] = Math.max(0, bb.attackCd[e]! - ctx.dt);
    agent.e = e;
    agent.def = types[Z.type[e]!]!;
    agent.prey = prey;
    agent.preyDist = prey >= 0 ? Math.hypot(T.x[prey]! - T.x[e]!, T.z[prey]! - T.z[e]!) : Infinity;
    const lod = agent.preyDist <= ai.lodNear ? AiLod.Near : agent.preyDist <= ai.lodFar ? AiLod.Mid : AiLod.Far;
    bb.lod[e] = lod;
    if (lod === AiLod.Far && !bb.hunter[e] && !distracted.has(e)) {
      bb.target[e] = TARGET_NONE;
      doWander(agent);
      return;
    }
    if (bb.side[e] === 0) bb.side[e] = e % 2 ? 1 : -1;
    if (ctx.tick >= bb.nextDecision[e]!) {
      decide(agent, now);
      const period = lod === AiLod.Near ? nearPeriod : farPeriod;
      bb.nextDecision[e] = ctx.tick + period - (bb.nextDecision[e] === 0 ? e % period : 0); // staggered
    }
    tree.tick(agent);
    separate(e);
  };

  const separate = (e: number): void => separateFrom(combat.grid, sim.c, ai.separation, e);

  const alert = (e: number): void => {
    bb.hunter[e] = 1;
    bb.nextDecision[e] = 0;
  };
  /** What a zombie knows (B15, the "?" and "!" markers): 0 unaware, 1 suspicious (a noise, or lost sight of Rook), 2 alerted (sees or hunts him). */
  const awareness = (e: number): 0 | 1 | 2 => {
    const t = bb.target[e];
    if (t === TARGET_PLAYER) return bb.seeing[e] || bb.hunter[e] ? 2 : 1;
    return t === TARGET_NOISE ? 1 : 0;
  };

  return {
    bb,
    noise,
    stats,
    alert,
    awareness,
    distract: (e, on) => {
      if (on) {
        distracted.set(e, bb.hunter[e] === 1);
        bb.hunter[e] = 0;
        bb.target[e] = TARGET_NONE;
        bb.seenAt[e] = -1e9;
      } else {
        const hunted = distracted.get(e);
        distracted.delete(e);
        if (hunted) alert(e);
      }
    },
    reset: (e) => {
      distracted.delete(e);
      resetBlackboard(bb, e);
      gates.forget(e);
    },
  };
}
