import { fbm2 } from '../core/noise';
import { mapTiles } from '../content/assemble';
import type { MapDef, StraightRoad, TileDef } from '../content/schemas';
import { Decks } from './decks';
import { centreLine, clipLine, isStraight, lineDistance, type Pt } from '../core/roadLine';
import { Water } from './water';

/** A tile placed on the map: its definition and world bounds (min inclusive, max exclusive). */
export interface Tile {
  readonly def: TileDef;
  readonly id: string;
  readonly col: number;
  readonly row: number;
  readonly minX: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxZ: number;
}

/**
 * The part of a map road inside one tile: a straight road's piece has a straight road's fields; a
 * road with a path (B64) gives the run of its centre line inside the tile.
 */
export type RoadPiece = StraightRoad | { path: Pt[]; width: number };

const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/**
 * A map's tiles and ground (B22, BUILD_PLAN §5.5). The height is one function over the whole map,
 * flattened along roads, in flat areas and at the map's edge; each tile samples it into a heightmap on a grid whose
 * edge rows are shared with its neighbours, so terrain meets without seams. `heightAt` reads the
 * heightmaps (what's drawn), so things set on the ground sit on the drawn ground.
 */
export class WorldMap {
  readonly tiles: readonly Tile[];
  readonly bounds: { minX: number; minZ: number; maxX: number; maxZ: number };
  private readonly grid: (Tile | undefined)[];
  private readonly heights = new Map<string, Float32Array>();
  /** Lakes and rivers (B26): the ground is carved below them. */
  readonly water: Water;
  /** Rooftops, parking decks and upper floors, and their stairs (B52). */
  readonly decks: Decks;

  constructor(readonly def: MapDef) {
    const s = def.tileSize;
    this.tiles = mapTiles(def).map((t) => {
      const minX = def.origin.x + t.col * s,
        minZ = def.origin.z + t.row * s;
      return { def: t, id: t.id, col: t.col, row: t.row, minX, minZ, maxX: minX + s, maxZ: minZ + s };
    });
    this.grid = new Array<Tile | undefined>(def.cols * def.rows);
    for (const t of this.tiles) this.grid[t.row * def.cols + t.col] = t;
    this.bounds = { minX: def.origin.x, minZ: def.origin.z, maxX: def.origin.x + def.cols * s, maxZ: def.origin.z + def.rows * s };
    this.water = new Water(def.water);
    this.decks = new Decks(def.decks, (x, z) => this.height(x, z));
    this.ids = new Map(this.tiles.map((t) => [t.id, t]));
    this.lines = def.roads.map(centreLine);
    this.kits = new Map(def.kits.map((k) => [k.id, k]));
  }
  private readonly ids: Map<string, Tile>;
  /** Each road's centre line (B64), in `def.roads` order. */
  readonly lines: readonly Pt[][];
  private readonly kits: Map<string, MapDef['kits'][number]>;

  get home(): Tile {
    return this.byId(this.def.home);
  }

  byId(id: string): Tile {
    const t = this.ids.get(id);
    if (!t) throw new Error(`unknown tile "${id}"`);
    return t;
  }

  /** The tile at a grid cell, or undefined off the map. */
  at(col: number, row: number): Tile | undefined {
    if (col < 0 || row < 0 || col >= this.def.cols || row >= this.def.rows) return undefined;
    return this.grid[row * this.def.cols + col];
  }

  /** Grid cell of a world point (it may be off the map). */
  cellOf(x: number, z: number): { col: number; row: number } {
    return {
      col: Math.floor((x - this.def.origin.x) / this.def.tileSize),
      row: Math.floor((z - this.def.origin.z) / this.def.tileSize),
    };
  }

  /** The tile under a world point, or undefined off the map. */
  tileAt(x: number, z: number): Tile | undefined {
    const c = this.cellOf(x, z);
    return this.at(c.col, c.row);
  }

  /** Tiles within `radius` grid steps of a cell (Chebyshev: radius 1 is the 3×3 ring). */
  ring(col: number, row: number, radius: number): Tile[] {
    const out: Tile[] = [];
    for (let r = row - radius; r <= row + radius; r++)
      for (let c = col - radius; c <= col + radius; c++) {
        const t = this.at(c, r);
        if (t) out.push(t);
      }
    return out;
  }

  /** The kit a tile is assembled from. */
  kitOf(t: Tile): MapDef['kits'][number] {
    const k = this.kits.get(t.def.kit);
    if (!k) throw new Error(`unknown kit "${t.def.kit}"`);
    return k;
  }

  /** The analytic ground height (heightmaps sample this). */
  height(x: number, z: number): number {
    const h = this.def.height;
    let flat = 1;
    for (let i = 0; i < this.lines.length; i++) flat = Math.min(flat, smooth(this.roadDistanceOf(i, x, z) / h.blend));
    for (const f of h.flats) flat = Math.min(flat, smooth((Math.hypot(x - f.x, z - f.z) - f.r) / h.blend));
    // Flat at the map's edge too, where it meets the backdrop's ground.
    const b = this.bounds;
    const edge = Math.min(x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z);
    flat = Math.min(flat, smooth(edge / h.blend));
    const ground = flat === 0 ? 0 : (fbm2(x * h.frequency, z * h.frequency) - 0.5) * h.amplitude * flat;
    // Water (B26) is carved last; it fades out over the last metres before the map's edge, where the backdrop's flat ground starts.
    return this.water.carve(x, z, ground, smooth((edge - 1) / 12));
  }

  /** Water depth at a point over the drawn ground (B26): 0 on land, on a pier's deck (B27) and up on a deck or stair (B52). */
  readonly depthAt = (x: number, z: number): number =>
    this.water.pierAt(x, z) || this.decks.at(x, z) !== null ? 0 : this.water.depthAt(x, z, this.heightAt);

  /** What a body stands on at a point: a pier's deck (B27), a raised deck or its stair (B52), else the drawn ground. */
  readonly standAt = (x: number, z: number): number => this.water.pierAt(x, z)?.deck ?? this.decks.at(x, z) ?? this.heightAt(x, z);

  /** What a prop stands on (B52): a raised deck or stair, else the drawn ground (piers carry no props). */
  readonly propAt = (x: number, z: number): number => this.decks.at(x, z) ?? this.heightAt(x, z);

  /** A tile's heightmap: `n × n` samples, row-major from its north-west corner (n = `def.heightmap`). */
  heightmap(t: Tile): Float32Array {
    let hm = this.heights.get(t.id);
    if (hm) return hm;
    const n = this.def.heightmap,
      step = this.def.tileSize / (n - 1);
    hm = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) hm[j * n + i] = this.height(t.minX + i * step, t.minZ + j * step);
    this.heights.set(t.id, hm);
    return hm;
  }

  /** Ground height under a point, read from the drawn heightmaps (0 off the map). */
  readonly heightAt = (x: number, z: number): number => {
    const t = this.tileAt(x, z);
    if (!t) return 0;
    const n = this.def.heightmap,
      step = this.def.tileSize / (n - 1);
    const fx = (x - t.minX) / step,
      fz = (z - t.minZ) / step;
    const i = Math.min(n - 2, Math.floor(fx)),
      j = Math.min(n - 2, Math.floor(fz));
    const u = fx - i,
      v = fz - j;
    const hm = this.heightmap(t);
    const a = hm[j * n + i] ?? 0,
      b = hm[j * n + i + 1] ?? 0,
      c = hm[(j + 1) * n + i] ?? 0,
      d = hm[(j + 1) * n + i + 1] ?? 0;
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };

  /** The pieces of the map's roads inside a tile. */
  roadsIn(t: Tile): RoadPiece[] {
    const out: RoadPiece[] = [];
    this.def.roads.forEach((r, i) => {
      if (!isStraight(r)) {
        for (const path of clipLine(this.lines[i] ?? [], t.minX, t.minZ, t.maxX, t.maxZ)) out.push({ path, width: r.width });
        return;
      }
      const [from, to] = r.axis === 'x' ? [t.minX, t.maxX] : [t.minZ, t.maxZ];
      const across = r.axis === 'x' ? r.z : r.x;
      const [lo, hi] = r.axis === 'x' ? [t.minZ, t.maxZ] : [t.minX, t.maxX];
      if (across < lo || across >= hi) return;
      const centre = r.axis === 'x' ? r.x : r.z;
      const a = Math.max(from, centre - r.len / 2),
        b = Math.min(to, centre + r.len / 2);
      if (b - a < 0.01) return;
      const mid = (a + b) / 2;
      out.push({ ...r, len: b - a, x: r.axis === 'x' ? mid : r.x, z: r.axis === 'x' ? r.z : mid });
    });
    return out;
  }

  /** Metres from a point to the nearest road edge (negative on the road). */
  roadDistance(x: number, z: number): number {
    let d = Infinity;
    for (let i = 0; i < this.lines.length; i++) d = Math.min(d, this.roadDistanceOf(i, x, z));
    return d;
  }

  /** Metres from a point to one road's edge (negative on it), by its index in `def.roads`. */
  roadDistanceOf(i: number, x: number, z: number): number {
    const r = this.def.roads[i];
    if (!r) return Infinity;
    return isStraight(r) ? roadDistance(r, x, z) : lineDistance(this.lines[i] ?? [], r.width / 2, x, z);
  }
}

/** Distance from a point to a straight road's edge (negative inside it). */
function roadDistance(r: StraightRoad, x: number, z: number): number {
  const [hl, hw] = [r.len / 2, r.width / 2];
  const [a, c] = r.axis === 'x' ? [Math.abs(x - r.x) - hl, Math.abs(z - r.z) - hw] : [Math.abs(z - r.z) - hl, Math.abs(x - r.x) - hw];
  return a > 0 ? Math.hypot(a, Math.max(c, 0)) : c;
}
