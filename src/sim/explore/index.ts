import * as v from 'valibot';
import type { Content } from '../../content';
import { persist, S } from '../persist';
import type { Simulation } from '../simulation';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Sets the map waypoint (B32), or clears it with `null`. */
    'map/waypoint': { at: { x: number; z: number } | null };
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    /** Rook saw a tile of the map for the first time (B32). */
    'map/revealed': { col: number; row: number; count: number };
  }
}

/** Seconds between looks at what Rook can see. */
const EVERY = 0.5;
/** A tile is revealed once Rook is this close to it (metres from its nearest edge). */
const SIGHT = 16;

export interface Explore {
  readonly cols: number;
  readonly rows: number;
  /** Whether a tile has been seen. */
  seen(col: number, row: number): boolean;
  /** Tiles seen so far. */
  count(): number;
  waypoint(): { x: number; z: number } | null;
  /** Bumps when a tile is revealed or the waypoint changes (the map redraws then). */
  version(): number;
}

const handles = new WeakMap<Simulation, Explore>();
/** The simulation's fog of war, if registered. */
export function getExplore(sim: Simulation): Explore | undefined {
  return handles.get(sim);
}

/**
 * Fog of war and the waypoint (B32, GAME_PLAN §4.1): the map shows only the tiles Rook has been
 * near. Home's tile and its neighbours are known from the start; the rest reveal as he comes within
 * 16 m of them. The waypoint is the player's one mark on the map. Both are saved: seen tiles as a
 * string of 0s and 1s, row by row.
 */
export function registerExplore(sim: Simulation, content: Content, rook: number, home: { x: number; z: number }): Explore {
  const def = content.maps.get(content.balance.world.map);
  const { cols, rows, tileSize: size, origin } = def;
  const seen = new Uint8Array(cols * rows);
  let count = 0,
    version = 0,
    next = 0;
  let waypoint: { x: number; z: number } | null = null;
  const T = sim.c.Transform;

  const reveal = (col: number, row: number, emit?: (c: number, r: number) => void) => {
    if (col < 0 || row < 0 || col >= cols || row >= rows || seen[row * cols + col]) return;
    seen[row * cols + col] = 1;
    count++;
    version++;
    emit?.(col, row);
  };
  /** Every tile whose square comes within `r` of (x, z). */
  const around = (x: number, z: number, r: number, f: (col: number, row: number) => void) => {
    const c0 = Math.floor((x - r - origin.x) / size),
      c1 = Math.floor((x + r - origin.x) / size),
      r0 = Math.floor((z - r - origin.z) / size),
      r1 = Math.floor((z + r - origin.z) / size);
    for (let row = r0; row <= r1; row++)
      for (let col = c0; col <= c1; col++) {
        const nx = Math.max(origin.x + col * size, Math.min(x, origin.x + (col + 1) * size)),
          nz = Math.max(origin.z + row * size, Math.min(z, origin.z + (row + 1) * size));
        if (Math.hypot(x - nx, z - nz) <= r) f(col, row);
      }
  };
  // Home's tile and its neighbours: the street Rook already knows.
  const hc = Math.floor((home.x - origin.x) / size),
    hr = Math.floor((home.z - origin.z) / size);
  for (let row = hr - 1; row <= hr + 1; row++) for (let col = hc - 1; col <= hc + 1; col++) reveal(col, row);

  sim.addSystem('map/explore', (ctx) => {
    for (const c of ctx.commands)
      if (c.type === 'map/waypoint') {
        waypoint = c.payload.at ? { x: c.payload.at.x, z: c.payload.at.z } : null;
        version++;
      }
    const now = sim.tick * ctx.dt;
    if (now < next) return;
    next = now + EVERY;
    around(T.x[rook] ?? 0, T.z[rook] ?? 0, SIGHT, (col, row) =>
      reveal(col, row, (c, r) => ctx.events.emit('map/revealed', { col: c, row: r, count })),
    );
  });

  persist(sim, {
    key: 'explore',
    schema: v.object({
      seen: v.pipe(v.string(), v.regex(/^[01]*$/)),
      waypoint: v.nullable(v.object({ x: S.num, z: S.num })),
    }),
    save: () => ({ seen: Array.from(seen, (b) => (b ? '1' : '0')).join(''), waypoint }),
    load: (d) => {
      // A map that grew keeps what was seen in the cells it shares.
      for (let i = 0; i < Math.min(d.seen.length, seen.length); i++) if (d.seen[i] === '1' && !seen[i]) [seen[i], count] = [1, count + 1];
      waypoint = d.waypoint;
      version++;
    },
  });

  const handle: Explore = {
    cols,
    rows,
    seen: (col, row) => col >= 0 && row >= 0 && col < cols && row < rows && seen[row * cols + col] === 1,
    count: () => count,
    waypoint: () => waypoint,
    version: () => version,
  };
  handles.set(sim, handle);
  return handle;
}
