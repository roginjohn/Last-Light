import { addComponent, query } from 'bitecs';
import type { Balance } from '../../content';
import { f32 } from '../components';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';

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

export function registerSandbox(sim: Simulation, tuning: Balance['sandbox']): number {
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
          Velocity.x[e] = (move.x / len) * tuning.controlSpeed;
          Velocity.z[e] = (move.z / len) * tuning.controlSpeed;
          Probe.heading[e] = Math.atan2(move.x, move.z);
          continue;
        }
        // Wander: gentle random turns, steering home when beyond the leash.
        let heading = Probe.heading[e]! + ctx.rng.range(-0.35, 0.35);
        const x = Transform.x[e]!,
          z = Transform.z[e]!;
        if (Math.hypot(x, z) > tuning.leash) heading = Math.atan2(-x, -z);
        Probe.heading[e] = heading;
        Velocity.x[e] = Math.sin(heading) * tuning.wanderSpeed;
        Velocity.z[e] = Math.cos(heading) * tuning.wanderSpeed;
      }
    },
    MOVEMENT_ORDER - 10,
  );
  return eid;
}

function latestMove(ctx: SimContext): { x: number; z: number } | null {
  let move: { x: number; z: number } | null = null;
  for (const c of ctx.commands) if (c.type === 'sandbox/move') move = c.payload;
  return move;
}
