import { addComponent, query } from 'bitecs';
import { f32 } from '../components';
import type { SimContext, Simulation } from '../simulation';

/**
 * Sandbox feature (B02): a test probe that wanders, or moves with player input.
 * It proves the input → command → sim → interpolated render pipeline. Replaced by Rook in B06.
 */
declare module '../../core/commands' {
  interface GameCommandMap {
    /** Desired planar move direction, each axis in -1..1 (zero = no input). */
    'sandbox/move': { x: number; z: number };
  }
}

export const PROBE_VISUAL = 'sandbox/probe';
const CONTROL_SPEED = 4;
const WANDER_SPEED = 1.5;
const LEASH = 8;

export function registerSandbox(sim: Simulation): number {
  const { Transform, Velocity, Visual } = sim.c;
  const Probe = { heading: f32() };

  const eid = sim.spawn(0, 0, 0);
  addComponent(sim.world, eid, Velocity);
  addComponent(sim.world, eid, Visual);
  addComponent(sim.world, eid, Probe);
  Visual.kind[eid] = PROBE_VISUAL;

  sim.addSystem(
    'sandbox/steer',
    (ctx: SimContext) => {
      const move = latestMove(ctx);
      for (const e of query(ctx.world, [Probe, Velocity, Transform])) {
        if (move && (move.x !== 0 || move.z !== 0)) {
          const len = Math.hypot(move.x, move.z);
          Velocity.x[e] = (move.x / len) * CONTROL_SPEED;
          Velocity.z[e] = (move.z / len) * CONTROL_SPEED;
          Probe.heading[e] = Math.atan2(move.x, move.z);
          continue;
        }
        // Wander: gentle random turns, steering home when beyond the leash.
        let heading = Probe.heading[e]! + ctx.rng.range(-0.35, 0.35);
        const x = Transform.x[e]!,
          z = Transform.z[e]!;
        if (Math.hypot(x, z) > LEASH) heading = Math.atan2(-x, -z);
        Probe.heading[e] = heading;
        Velocity.x[e] = Math.sin(heading) * WANDER_SPEED;
        Velocity.z[e] = Math.cos(heading) * WANDER_SPEED;
      }
    },
    10,
  );

  sim.addSystem(
    'sandbox/integrate',
    (ctx: SimContext) => {
      for (const e of query(ctx.world, [Velocity, Transform])) {
        const vx = Velocity.x[e]!,
          vz = Velocity.z[e]!;
        Transform.x[e] = Transform.x[e]! + vx * ctx.dt;
        Transform.z[e] = Transform.z[e]! + vz * ctx.dt;
        if (vx !== 0 || vz !== 0) Transform.rot[e] = Math.atan2(vx, vz);
      }
    },
    20,
  );
  return eid;
}

function latestMove(ctx: SimContext): { x: number; z: number } | null {
  let move: { x: number; z: number } | null = null;
  for (const c of ctx.commands) if (c.type === 'sandbox/move') move = c.payload;
  return move;
}
