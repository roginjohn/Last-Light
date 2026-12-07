/** The map's fixed shapes (B32): built once from the map's content. */
export interface MapBase {
  cols: number;
  rows: number;
  /** Tile edge, metres, and the north-west corner of tile (0, 0). */
  size: number;
  origin: { x: number; z: number };
  /** Row by row: each tile's place name and fill colour. */
  tiles: { name: string; color: string }[];
  /** Each road's centre line (straight roads have two points; B64's curves more) and width. */
  roads: { points: { x: number; z: number }[]; width: number }[];
  rivers: { points: { x: number; z: number }[]; width: number }[];
  lakes: { x: number; z: number; rx: number; rz: number; rot: number; islands: { x: number; z: number; r: number }[] }[];
  /** The sea, the marsh, flooded towns (B33), with their islands. */
  regions: { points: { x: number; z: number }[]; islands: { points: { x: number; z: number }[] }[] }[];
  /** Named places the map can pin: landmarks, and the places kits name. */
  pins: MapPin[];
  home: { x: number; z: number };
}

export interface MapPin {
  id: string;
  name: string;
  kind: 'home' | 'mast' | 'tower' | 'sign' | 'light' | 'place' | 'drop' | 'scout' | 'vehicle' | 'outpost' | 'horde' | 'stash';
  x: number;
  z: number;
}

/** The map as it is now (B32): what's been seen, where Rook is, the waypoint. */
export interface MapView {
  base: MapBase;
  /** One per tile, row by row: 1 once seen. */
  seen: Uint8Array;
  count: number;
  rook: { x: number; z: number; heading: number };
  /** The camera's yaw (the minimap turns with it). */
  yaw: number;
  waypoint: { x: number; z: number } | null;
  /** Pins that move or come and go: Scout, a supply drop. */
  live: MapPin[];
  /** Relay masts found of the campaign's total (B32 counts the ones seen; restoring them comes later). */
  masts: { found: number; total: number; repaired?: number; needed?: number };
  /** Dusk and night (B46): the map darkens and lit zones glow. */
  night?: boolean;
  /** The power grid once it has loaded (B46): substations, lines, lit zones and lamps. */
  grid?: {
    substations: { x: number; z: number; up: boolean }[];
    lines: { points: { x: number; z: number }[]; up: boolean; live: boolean }[];
    zones: { area: readonly [number, number, number, number]; lit: boolean }[];
    lamps: { x: number; z: number }[];
  };
  /** Horde tides once they've loaded (B47): spotted tides and their paths, lures, bridges. */
  tides?: {
    tides: { x: number; z: number; size: number; goal: 'lure' | 'glow' | 'home' | 'wander'; path: { x: number; z: number }[] }[];
    lures: { x: number; z: number; kind: string }[];
    bridges: { x: number; z: number; blown: boolean }[];
  };
  /** Fast travel (B38), by pin id ('home' or an outpost's): the trip's game minutes, or why not. */
  travel?: Record<string, { minutes: number; why: string | null }>;
}

export interface MapActions {
  waypoint(at: { x: number; z: number } | null): void;
  /** Fast travel there (B38): 'home' or an outpost's id. */
  travel(to: string): void;
}
