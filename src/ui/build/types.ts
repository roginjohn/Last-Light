/**
 * What build mode shows (B17). Built by the game from the sim's base and building modules; the UI
 * never imports the sim.
 */
export interface CostView {
  item: string;
  name: string;
  need: number;
  have: number;
}

export interface PieceView {
  id: string;
  name: string;
  kind: 'wall' | 'gate' | 'station' | 'power' | 'light' | 'trap' | 'bed' | 'yard';
  /** Its tab, when not its kind's (B44). */
  tab?: 'station' | 'trap' | 'power' | 'bed' | 'decor';
  tier: number;
  hp: number;
  description: string;
  cost: readonly CostView[];
  /** Enough materials to build one. */
  affordable: boolean;
}

export interface BuildView {
  /** Tonight's forecast in one line (B19), or null before dusk. */
  tonight: string | null;
  pieces: readonly PieceView[];
  selected: string;
  /** 0 along x, 1 along z. */
  rot: 0 | 1;
  /** The ghost: whether it can go there, and why not. Null while it has no spot (cursor off the ground). */
  ghost: { ok: boolean; reason: string | null } | null;
  /** The wall under the ghost, if any: what it is and what can be done to it. */
  target: {
    name: string;
    hp: number;
    max: number;
    upgrade: { name: string; cost: readonly CostView[]; reason: string | null } | null;
    refund: readonly { name: string; count: number }[];
    demolish: string | null;
  } | null;
  rating: number;
  /** The base level (B51): its number and name, and the walls standing at home against its cap. Null before levels load. */
  level: { n: number; name: string; walls: number; cap: number } | null;
  weakest: { side: string; pct: number } | null;
  /** Building materials Rook has (backpack and stash). */
  materials: readonly { item: string; name: string; count: number }[];
  /** Dusk slows while building: the speed now (1 outside dusk). */
  speed: number;
}
