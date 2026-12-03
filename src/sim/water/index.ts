import type { Content } from '../../content';
import { query } from 'bitecs';
import { MOVEMENT_ORDER, type Simulation, type WaterRules } from '../simulation';

/** Which band of water a depth is in (B26): 0 dry (or puddles), 1 wading, 2 swimming. */
export type WaterBand = 0 | 1 | 2;

/**
 * Water for the simulation (B26, GAME_PLAN §4.3). `depth` is the map's depth query (the world
 * carves the ground under its lakes and rivers); the rules come from `balance/water.json`. Once
 * registered, the player wades and swims, zombies and Scout stay out of swim-depth water and are
 * slowed wading, and the nav grid treats that water as a wall.
 */
/** What the world tells the sim about its water (`WorldMap` provides all of it). */
export interface WaterWorld {
  depth(x: number, z: number): number;
  /** What bodies stand on: the drawn ground, or a pier's deck. */
  ground?(x: number, z: number): number;
  body?(x: number, z: number): 'lake' | 'river' | 'sea' | 'marsh' | 'flood' | null;
  pier?(x: number, z: number): boolean;
  /** Takes a pier's deck away (a blown bridge, B47), or puts it back. */
  blow?(id: string, down: boolean): void;
}

export function registerWater(sim: Simulation, content: Content, world: WaterWorld): void {
  const { depth } = world;
  const ground = world.ground ?? (() => 0);
  const w = content.balance.water;
  sim.water = {
    depth,
    wade: w.wade,
    swim: w.swim,
    wadeScale: w.zombieWade,
    body: world.body ?? (() => null),
    pier: world.pier ?? (() => false),
    blow: world.blow ?? (() => {}),
  };
  // Bodies stand on the drawn ground (on the bed when wading); a swimmer floats with his head out.
  sim.addSystem(
    'water/heights',
    (ctx) => {
      const { Transform: T, Body } = ctx.world.components;
      for (const e of query(ctx.world, [T, Body])) {
        const x = T.x[e]!,
          z = T.z[e]!;
        const g = ground(x, z),
          d = depth(x, z);
        T.y[e] = d >= w.swim && Body.land[e] !== 1 ? g + d - w.sink : g;
      }
    },
    MOVEMENT_ORDER + 2,
  );
}

/** The band at (x, z), 0 without water. */
export function waterBand(sim: Simulation, x: number, z: number): WaterBand {
  const w = sim.water;
  if (!w) return 0;
  const d = w.depth(x, z);
  return d >= w.swim ? 2 : d >= w.wade ? 1 : 0;
}

/** Whether the straight line from (x, z) to (tx, tz) crosses swim-depth water (sampled every metre). */
export function crossesDeep(w: WaterRules | null, x: number, z: number, tx: number, tz: number): boolean {
  if (!w) return false;
  const n = Math.ceil(Math.hypot(tx - x, tz - z));
  for (let i = 1; i < n; i++) if (w.depth(x + ((tx - x) * i) / n, z + ((tz - z) * i) / n) >= w.swim) return true;
  return false;
}
