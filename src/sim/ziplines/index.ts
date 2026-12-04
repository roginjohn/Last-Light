import type { Content } from '../../content';
import type { ZiplineRun } from '../../world/decks';
import { getCombat } from '../combat';
import { PlayerState, ZIPLINE_SEAT, type PlayerHandle } from '../player';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';

declare module '../../core/events' {
  interface GameEventMap {
    /** Rook clipped on to a zipline (B52). */
    'zipline/started': { id: string };
    /** He let go at its foot. */
    'zipline/landed': { id: string };
  }
}

export { ZIPLINE_SEAT };
/** Cable height above each end's footing, and how far below it his feet hang. */
export const CABLE = 2.6;
const HANG = 2.2;

export interface Ziplines {
  readonly lines: readonly ZiplineRun[];
  /** The line whose top is within reach of (x, z), if any. */
  near(x: number, z: number): ZiplineRun | null;
  /** The ride under way: its line and how far along (0..1). */
  riding(): { line: ZiplineRun; t: number } | null;
  /** Progress holding E at a line's top (0..1), or null. */
  holding(): number | null;
  /** Height of a line's cable at `t` (it sags in the middle). */
  cableAt(line: ZiplineRun, t: number): number;
}

/** How far a line's cable sags at its middle, metres. */
const sagOf = (l: ZiplineRun): number => Math.min(1.5, l.len * 0.03);

/**
 * Ziplines (B52, GAME_PLAN §4.4 and §17): one-way cables from a high point (a rooftop) to a lower one.
 * Hold E at a line's top with free hands: Rook clips on and rides it at the line's speed, out of
 * reach of everything below, and lets go at its foot. Collision doesn't apply on the way (he's in the
 * air), so a line may cross a street of zombies or a building's parapet.
 */
export function registerZiplines(sim: Simulation, content: Content, runs: readonly ZiplineRun[], player: PlayerHandle): Ziplines | null {
  if (runs.length === 0) return null;
  const rules = content.balance.world.zipline;
  const combat = getCombat(sim, content);
  const e = player.eid;
  const { Transform: T, Velocity: V } = sim.world.components;
  let ride: { line: ZiplineRun; t: number } | null = null;
  let held = 0;

  const near = (x: number, z: number) => runs.find((l) => Math.hypot(x - l.ax, z - l.az) <= rules.reach) ?? null;
  const cableAt = (l: ZiplineRun, t: number) => l.ay + (l.by - l.ay) * t + CABLE - sagOf(l) * 4 * t * (1 - t);

  const land = (ctx: SimContext) => {
    if (!ride) return;
    const l = ride.line;
    T.x[e] = l.bx;
    T.z[e] = l.bz;
    player.Player.seated[e] = 0;
    player.Player.state[e] = PlayerState.Idle;
    ctx.events.emit('zipline/landed', { id: l.id });
    ride = null;
  };

  sim.addSystem(
    'ziplines/ride',
    (ctx) => {
      if (combat.isDead(e)) {
        if (ride) land(ctx);
        held = 0;
        return;
      }
      if (ride) {
        const l = ride.line;
        player.Player.interact[e] = 0; // E is the ride's: nothing below is searched or repaired on the way past
        ride.t = Math.min(1, ride.t + (rules.speed * ctx.dt) / Math.max(1, l.len));
        T.x[e] = l.ax + (l.bx - l.ax) * ride.t;
        T.z[e] = l.az + (l.bz - l.az) * ride.t;
        T.rot[e] = Math.atan2(l.bx - l.ax, l.bz - l.az);
        V.x[e] = V.z[e] = 0;
        if (ride.t >= 1) land(ctx);
        return;
      }
      const state = player.Player.state[e];
      const busy = state === PlayerState.Dodge || state === PlayerState.Attack || player.Player.seated[e];
      const line = near(T.x[e] ?? 0, T.z[e] ?? 0);
      const on = !busy && !!line && !!player.Player.interact[e];
      if (!on || !line) return void (held = 0);
      held += ctx.dt;
      if (held < rules.hold) return;
      held = 0;
      ride = { line, t: 0 };
      player.Player.seated[e] = ZIPLINE_SEAT;
      ctx.events.emit('zipline/started', { id: line.id });
    },
    MOVEMENT_ORDER - 6, // before every E-hold system (base repair, power, searching, …)
  );
  // After the ground heights (water/heights at +2): he hangs under the cable, not on the ground.
  sim.addSystem(
    'ziplines/hang',
    () => {
      if (ride) T.y[e] = cableAt(ride.line, ride.t) - HANG;
    },
    MOVEMENT_ORDER + 3,
  );
  // Out of reach on the way down.
  sim.addSystem(
    'ziplines/immune',
    () => {
      if (ride) combat.Defense.immune[e] = 1;
    },
    MOVEMENT_ORDER - 4,
  );

  return {
    lines: runs,
    near,
    riding: () => ride,
    holding: () => (held > 0 ? Math.min(1, held / Math.max(1e-6, rules.hold)) : null),
    cableAt,
  };
}
