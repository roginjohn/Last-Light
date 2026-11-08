import { query } from 'bitecs';
import type { Content, Zombie as ZombieDef } from '../../content';
import { SIM_STEP } from '../../core/fixedStep';
import { getCombat, type StrikeStats } from '../combat';
import { f32 } from '../components';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { action, condition, selector, sequence, Status, type Node } from './bt';
import { FlowField, NavGrid } from './nav';
import { canSee, chooseTarget, NoiseBoard, type SensedPoint } from './senses';

declare module '../../core/events' {
  interface GameEventMap {
    /** A zombie starts (`start`) or finishes an attack: visuals play the claw. Reused object. */
    'ai/attack': { eid: number; start: boolean };
  }
}

/** What each zombie is doing (the renderer and debug overlay read it). */
export const AiState = { Wander: 0, Investigate: 1, Chase: 2, Attack: 3, Unstick: 4 } as const;
/** Simulation level of detail by distance to the player. */
const AiLod = { Near: 0, Mid: 1, Far: 2 } as const;

const TARGET_NONE = 0,
  TARGET_PLAYER = 1,
  TARGET_NOISE = 2;

/** Per-zombie blackboard (typed arrays, indexed by entity). */
export interface Blackboard {
  state: Uint8Array;
  lod: Uint8Array;
  target: Uint8Array;
  tx: Float32Array;
  tz: Float32Array;
  seenAt: Float32Array;
  seeing: Uint8Array;
  los: Uint8Array;
  nextDecision: Int32Array;
  attackT: Float32Array;
  attackCd: Float32Array;
  struck: Uint8Array;
  stuckT: Float32Array;
  bestDist: Float32Array;
  unstickT: Float32Array;
  ux: Float32Array;
  uz: Float32Array;
  side: Int8Array;
}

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

/** Nav grid area for the test street (one map tile set from B31). */
const NAV_MIN = -96,
  NAV_SIZE = 192;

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
): { bb: Blackboard; noise: NoiseBoard; stats: { stuck: number; flowBuilds: () => number } } {
  const ai = content.balance.ai;
  const types = content.zombies.all;
  const wander = content.balance.zombies;
  const combat = getCombat(sim, content);
  const { Transform: T, Velocity: V, Body, Prey } = sim.c;
  const n = f32().length;
  const bb: Blackboard = {
    state: new Uint8Array(n),
    lod: new Uint8Array(n),
    target: new Uint8Array(n),
    tx: f32(),
    tz: f32(),
    seenAt: f32().fill(-1e9),
    seeing: new Uint8Array(n),
    los: new Uint8Array(n),
    nextDecision: new Int32Array(n),
    attackT: f32().fill(-1),
    attackCd: f32(),
    struck: new Uint8Array(n),
    stuckT: f32(),
    bestDist: f32().fill(Infinity),
    unstickT: f32(),
    ux: f32(),
    uz: f32(),
    side: new Int8Array(n),
  };
  const noise = new NoiseBoard();
  const heard: SensedPoint = { x: 0, z: 0, time: 0, dist: 0, range: 0 };
  const dir = { x: 0, z: 0 };
  const attackEvent = { eid: 0, start: false };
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
  const sprintSpeed = content.balance.player.walkSpeed * 1.15;
  let lastFootstep = -Infinity;
  let nav: NavGrid | null = null;
  let field: FlowField | null = null;
  const stats = { stuck: 0, flowBuilds: () => field?.builds ?? 0 };
  const agent: Agent = { ctx: null as unknown as SimContext, e: 0, def: types[0]!, prey: -1, preyDist: Infinity };

  // The player got back up: the crowd loses track of him (no spawn-camping).
  sim.events.on('player/respawned', () => {
    bb.target.fill(TARGET_NONE);
    bb.seenAt.fill(-1e9);
    bb.attackT.fill(-1);
    noise.clear();
  });
  // Noise: swings that connect make noise at the target.
  sim.events.on('combat/hit', (h) => {
    const w = content.weapons.has(h.weapon) ? content.weapons.get(h.weapon).noise : 4;
    noise.emit(h.x, h.z, w, sim.tick * SIM_STEP);
  });

  const speedTo = (e: number, dx: number, dz: number, speed: number) => {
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

  const doAttack = (a: Agent): Status => {
    const e = a.e;
    bb.state[e] = AiState.Attack;
    V.x[e] = V.z[e] = 0;
    T.rot[e] = Math.atan2(T.x[a.prey]! - T.x[e]!, T.z[a.prey]! - T.z[e]!);
    if (bb.attackT[e]! < 0) {
      if (bb.attackCd[e]! > 0) return Status.Running;
      bb.attackT[e] = 0;
      bb.struck[e] = 0;
      attackEvent.eid = e;
      attackEvent.start = true;
      a.ctx.events.emit('ai/attack', attackEvent);
    }
    bb.attackT[e] = bb.attackT[e]! + a.ctx.dt;
    if (!bb.struck[e] && bb.attackT[e]! >= a.def.attackWindup) {
      bb.struck[e] = 1;
      combat.hitOne(a.ctx, e, a.prey, claws[Z.type[e]!]!);
    }
    if (bb.attackT[e]! >= a.def.attackWindup + 0.25) {
      bb.attackT[e] = -1;
      bb.attackCd[e] = a.def.attackInterval;
      attackEvent.eid = e;
      attackEvent.start = false;
      a.ctx.events.emit('ai/attack', attackEvent);
      return Status.Success;
    }
    return Status.Running;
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
    const speed = toPlayer ? a.def.speed : a.def.speed * 0.6;
    if (bb.unstickT[e]! > 0) {
      bb.unstickT[e] = bb.unstickT[e]! - ctx.dt;
      bb.state[e] = AiState.Unstick;
      speedTo(e, bb.ux[e]!, bb.uz[e]!, speed);
      return Status.Running;
    }
    if (bb.los[e] || !toPlayer || !field?.direction(x, z, dir)) speedTo(e, gx - x, gz - z, speed);
    else speedTo(e, dir.x, dir.z, speed);
    trackProgress(ctx, e, gx - x, gz - z, dist);
    return Status.Running;
  };

  /** Stuck: no progress toward the goal for a while → sidestep, then try again. */
  const trackProgress = (ctx: SimContext, e: number, dx: number, dz: number, dist: number): void => {
    if (dist < bb.bestDist[e]! - 0.3) {
      bb.bestDist[e] = dist;
      bb.stuckT[e] = 0;
      return;
    }
    bb.stuckT[e] = bb.stuckT[e]! + ctx.dt;
    if (bb.stuckT[e]! <= ai.stuckTime) return;
    stats.stuck++;
    bb.stuckT[e] = 0;
    bb.bestDist[e] = dist;
    bb.unstickT[e] = ai.unstickTime;
    const s = ctx.rng.next() < 0.5 ? -1 : 1;
    bb.ux[e] = (-dz / Math.max(dist, 1e-6)) * s;
    bb.uz[e] = (dx / Math.max(dist, 1e-6)) * s;
  };

  const tree: Node<Agent> = selector('zombie', [
    sequence('attack', [
      condition('prey in reach or mid-swing', (a) => bb.attackT[a.e]! >= 0 || (bb.target[a.e] === TARGET_PLAYER && inReach(a))),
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
      );
      if (seen) {
        bb.seenAt[e] = now;
        bb.los[e] = 1;
      } else bb.los[e] = sim.collision.segmentClear(T.x[e]!, T.z[e]!, T.x[a.prey]!, T.z[a.prey]!) ? 1 : 0;
    }
    bb.seeing[e] = seen ? 1 : 0;
    const gotNoise = noise.heard(T.x[e]!, T.z[e]!, a.def.hearingRange, now, ai.memory, heard);
    const pick = chooseTarget(ai, now, seen, bb.seenAt[e]!, a.preyDist, a.def.sightRange, gotNoise ? heard : null, bb.target[e]!);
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
        nav ??= NavGrid.fromCollision(sim.collision, NAV_MIN, NAV_MIN, NAV_SIZE, 0.35);
        field ??= new FlowField(nav, ai.flowFieldSize);
        field.build(T.x[prey]!, T.z[prey]!);
        // Sprinting is loud (crouching is silent).
        const fast = Math.hypot(V.x[prey]!, V.z[prey]!) > sprintSpeed;
        if (fast && !Prey.crouched[prey] && now - lastFootstep > 0.5) {
          noise.emit(T.x[prey]!, T.z[prey]!, ai.sprintNoise, now);
          lastFootstep = now;
        }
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
    if (lod === AiLod.Far) {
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

  /** Pushes apart from overlapping neighbours, so a crowd spreads round its target instead of stacking. */
  const separate = (e: number): void => {
    if (ai.separation <= 0) return;
    const x = T.x[e]!,
      z = T.z[e]!,
      r = Body.radius[e]!;
    for (const o of combat.grid.query(x, z, r + 1)) {
      if (o === e) continue;
      const dx = x - T.x[o]!,
        dz = z - T.z[o]!;
      const d = Math.hypot(dx, dz),
        min = r + Body.radius[o]!;
      if (d >= min || d < 1e-6) continue;
      const push = ai.separation * (1 - d / min);
      V.x[e] = V.x[e]! + (dx / d) * push;
      V.z[e] = V.z[e]! + (dz / d) * push;
    }
  };

  return { bb, noise, stats };
}
