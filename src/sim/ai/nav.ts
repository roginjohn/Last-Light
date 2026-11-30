import type { BoxCollider, CollisionWorld } from '../collision';
import type { Simulation } from '../simulation';

/**
 * Navigation grid (B09, BUILD_PLAN.md §5.8): 1 m cells over an area, blocked where static
 * colliders (inflated by an agent radius) cover the cell centre. Built once per map from the
 * collision world; walls built in B10 will update cells incrementally.
 */
/**
 * Extra reach when stamping walls: a thin wall on a cell boundary would otherwise sit exactly
 * half a cell from both neighbouring centres and stamp neither (or both, by float luck).
 */
const STAMP_SLACK = 0.15;

/** Cells per side of a chunk the grid stamps at once, on first look (B31). */
const CHUNK = 16;

export class NavGrid {
  readonly blocked: Uint8Array;
  /** Per chunk: 1 once its cells are stamped from `fill` (B31: a whole map is stamped only where things go). */
  private readonly ready: Uint8Array;
  private readonly chunks: number;
  /** Whether a cell centre is blocked (static colliders, deep water); null = everything already stamped. */
  private fill: ((x: number, z: number) => boolean) | null = null;
  /** Breakable wall covering each cell: wall id + 1, or 0 for none (B10). */
  readonly wall: Int32Array;

  constructor(
    /** World position of the grid's min corner. */
    readonly minX: number,
    readonly minZ: number,
    /** Cells per side (1 m each). */
    readonly size: number,
  ) {
    this.blocked = new Uint8Array(size * size);
    this.wall = new Int32Array(size * size);
    this.chunks = Math.ceil(size / CHUNK);
    this.ready = new Uint8Array(this.chunks * this.chunks);
  }

  /**
   * A grid blocked where static colliders (inflated by `inflate`) or swim-depth water cover a cell
   * centre. Cells are stamped a 16 m chunk at a time when first looked at (B31): a 576 m map has a
   * third of a million cells, and play only ever looks at a few chunks.
   */
  static fromCollision(
    world: CollisionWorld,
    minX: number,
    minZ: number,
    size: number,
    inflate: number,
    water?: { depth(x: number, z: number): number; swim: number } | null,
  ): NavGrid {
    const g = new NavGrid(minX, minZ, size);
    const out = { x: 0, z: 0 };
    // Only the static world: breakable walls (tagged) are stamped separately, so a breach can open (B17 fix).
    g.fill = (x, z) => world.resolve(x, z, inflate, out, true) || (!!water && water.depth(x, z) >= water.swim);
    return g;
  }

  /** Stamps a chunk's cells from `fill`, once. */
  private stamp(chx: number, chz: number): void {
    const k = chz * this.chunks + chx;
    if (this.ready[k] || !this.fill) return;
    this.ready[k] = 1;
    const x1 = Math.min(this.size, (chx + 1) * CHUNK),
      z1 = Math.min(this.size, (chz + 1) * CHUNK);
    for (let cz = chz * CHUNK; cz < z1; cz++)
      for (let cx = chx * CHUNK; cx < x1; cx++)
        if (this.fill(this.minX + cx + 0.5, this.minZ + cz + 0.5)) this.blocked[cz * this.size + cx] = 1;
  }

  cellX(x: number): number {
    return Math.floor(x - this.minX);
  }

  cellZ(z: number): number {
    return Math.floor(z - this.minZ);
  }

  inside(cx: number, cz: number): boolean {
    return cx >= 0 && cz >= 0 && cx < this.size && cz < this.size;
  }

  isBlocked(cx: number, cz: number): boolean {
    if (!this.inside(cx, cz)) return true;
    this.stamp((cx / CHUNK) | 0, (cz / CHUNK) | 0);
    return this.blocked[cz * this.size + cx] === 1;
  }

  /** Wall id covering cell (cx, cz), or −1. */
  wallAtCell(cx: number, cz: number): number {
    return this.inside(cx, cz) ? this.wall[cz * this.size + cx]! - 1 : -1;
  }

  /** Wall id at world (x, z), or −1. */
  wallAt(x: number, z: number): number {
    return this.wallAtCell(this.cellX(x), this.cellZ(z));
  }

  /** Calls `cb` with the index of every cell a wall box covers, inflated by an agent radius. */
  forWallCells(b: BoxCollider, inflate: number, cb: (i: number) => void): void {
    const cos = Math.cos(b.rot),
      sin = Math.sin(b.rot);
    const ext = Math.abs(cos) * b.hw + Math.abs(sin) * b.hd + inflate + 1,
      extZ = Math.abs(sin) * b.hw + Math.abs(cos) * b.hd + inflate + 1;
    for (let cz = this.cellZ(b.z - extZ); cz <= this.cellZ(b.z + extZ); cz++) {
      for (let cx = this.cellX(b.x - ext); cx <= this.cellX(b.x + ext); cx++) {
        if (!this.inside(cx, cz)) continue;
        const dx = this.minX + cx + 0.5 - b.x,
          dz = this.minZ + cz + 0.5 - b.z;
        const lx = cos * dx - sin * dz,
          lz = sin * dx + cos * dz;
        if (Math.abs(lx) > b.hw + inflate + STAMP_SLACK || Math.abs(lz) > b.hd + inflate + STAMP_SLACK) continue;
        cb(cz * this.size + cx);
      }
    }
  }

  /** Marks (or clears) the cells a wall box covers, inflated by an agent radius. */
  stampWall(id: number, b: BoxCollider, inflate: number, active: boolean): void {
    this.forWallCells(b, inflate, (i) => {
      if (active) this.wall[i] = id + 1;
      else if (this.wall[i] === id + 1) this.wall[i] = 0;
    });
  }
}

/** Neighbour steps: 4 straight, then 4 diagonal. */
const DX = Int8Array.from([1, -1, 0, 0, 1, 1, -1, -1]);
const DZ = Int8Array.from([0, 0, 1, -1, 1, -1, 1, -1]);
const COST = Float32Array.from([1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2]);

/**
 * A flow field toward one goal (B09): Dijkstra outward from the goal over a square window of the
 * nav grid, then every cell points to its cheapest neighbour. Every chaser shares it, so a crowd
 * of 300 costs one search. Diagonals can't cut corners. Buffers are reused; rebuilding only happens
 * when the goal moves to another cell. The window's blocked cells are copied once per build so the
 * inner loops are plain array reads (ADR 0010 has the timings).
 */
export class FlowField {
  private readonly dist: Float32Array;
  /** Per window cell: neighbour index 0..7 to step to, or −1 (goal, blocked or unreachable). */
  private readonly dir: Int8Array;
  /** The window's cells: 0 open, 1 blocked, 2 breakable wall (costs `wallCost`), refreshed each build. */
  private readonly wall: Uint8Array;
  private readonly heap: Int32Array;
  private readonly heapKey: Float32Array;
  private heapSize = 0;
  /** Window min corner, in grid cells. */
  private ox = 0;
  private oz = 0;
  private goalCx = Number.NaN;
  private goalCz = Number.NaN;
  builds = 0;

  constructor(
    private readonly nav: NavGrid,
    readonly size: number,
    /** Extra cost (metres) for going through a breakable wall cell (B10): the horde would rather walk round. */
    private readonly wallCost = 0,
  ) {
    const n = size * size;
    this.dist = new Float32Array(n);
    this.dir = new Int8Array(n);
    this.wall = new Uint8Array(n);
    this.heap = new Int32Array(n * 8);
    this.heapKey = new Float32Array(n * 8);
  }

  /** Forces the next `build` to recompute (walls changed). */
  invalidate(): void {
    this.goalCx = Number.NaN;
  }

  /** Rebuilds toward (x, z) if that's in a different cell from the last goal. Returns whether it rebuilt. */
  build(x: number, z: number): boolean {
    const gx = this.nav.cellX(x),
      gz = this.nav.cellZ(z);
    if (gx === this.goalCx && gz === this.goalCz) return false;
    this.goalCx = gx;
    this.goalCz = gz;
    this.builds++;
    const s = this.size;
    this.ox = gx - (s >> 1);
    this.oz = gz - (s >> 1);
    for (let wz = 0; wz < s; wz++)
      for (let wx = 0; wx < s; wx++) {
        const cx = this.ox + wx,
          cz = this.oz + wz;
        this.wall[wz * s + wx] = this.nav.isBlocked(cx, cz) ? 1 : this.nav.wallAtCell(cx, cz) >= 0 ? 2 : 0;
      }
    this.dist.fill(Infinity);
    this.dir.fill(-1);
    this.heapSize = 0;
    const gi = (gz - this.oz) * s + (gx - this.ox);
    this.dist[gi] = 0;
    this.push(gi, 0);
    while (this.heapSize > 0) {
      const d = this.heapKey[0]!;
      const i = this.pop();
      if (d <= this.dist[i]!) this.relax(i, d); // skip stale heap entries
    }
    for (let i = 0; i < s * s; i++) if (this.dist[i] !== Infinity && this.dist[i] !== 0) this.dir[i] = this.downhill(i);
    return true;
  }

  /** Neighbour k of window cell i, or −1 if it's off the window, blocked, or a diagonal that cuts a corner. */
  private step(i: number, k: number): number {
    const s = this.size,
      wx = i % s,
      wz = (i - wx) / s;
    const nx = wx + DX[k]!,
      nz = wz + DZ[k]!;
    if (nx < 0 || nz < 0 || nx >= s || nz >= s) return -1;
    const ni = nz * s + nx;
    if (this.wall[ni] === 1) return -1;
    if (k >= 4 && (this.wall[ni] || this.wall[wz * s + nx] || this.wall[nz * s + wx])) return -1; // no diagonal squeezing past or through walls
    return ni;
  }

  private relax(i: number, d: number): void {
    for (let k = 0; k < 8; k++) {
      const ni = this.step(i, k);
      if (ni < 0) continue;
      const nd = d + COST[k]! + (this.wall[ni] === 2 ? this.wallCost : 0);
      if (nd < this.dist[ni]!) {
        this.dist[ni] = nd;
        this.push(ni, nd);
      }
    }
  }

  /** The neighbour index (0..7) of the cell's cheapest reachable neighbour. */
  private downhill(i: number): number {
    let best = this.dist[i]!,
      bestDir = -1;
    for (let k = 0; k < 8; k++) {
      const ni = this.step(i, k);
      if (ni >= 0 && this.dist[ni]! < best) {
        best = this.dist[ni]!;
        bestDir = k;
      }
    }
    return bestDir;
  }

  private index(x: number, z: number): number {
    const wx = this.nav.cellX(x) - this.ox,
      wz = this.nav.cellZ(z) - this.oz;
    return wx < 0 || wz < 0 || wx >= this.size || wz >= this.size ? -1 : wz * this.size + wx;
  }

  /** Path distance (m) from (x, z) to the goal, or Infinity outside the window or unreachable. */
  distance(x: number, z: number): number {
    const i = this.index(x, z);
    return i < 0 ? Infinity : this.dist[i]!;
  }

  /** Writes the unit direction to follow from (x, z). False at the goal, outside the window or unreachable. */
  direction(x: number, z: number, out: { x: number; z: number }): boolean {
    const i = this.index(x, z);
    const k = i < 0 ? -1 : this.dir[i]!;
    if (k < 0) return false;
    out.x = DX[k]! / (k >= 4 ? Math.SQRT2 : 1);
    out.z = DZ[k]! / (k >= 4 ? Math.SQRT2 : 1);
    return true;
  }
  private push(i: number, key: number): void {
    let k = this.heapSize++;
    while (k > 0) {
      const parent = (k - 1) >> 1;
      if (this.heapKey[parent]! <= key) break;
      this.heap[k] = this.heap[parent]!;
      this.heapKey[k] = this.heapKey[parent]!;
      k = parent;
    }
    this.heap[k] = i;
    this.heapKey[k] = key;
  }

  private pop(): number {
    const top = this.heap[0]!;
    const last = this.heap[--this.heapSize]!,
      lastKey = this.heapKey[this.heapSize]!;
    let k = 0;
    for (;;) {
      let c = 2 * k + 1;
      if (c >= this.heapSize) break;
      if (c + 1 < this.heapSize && this.heapKey[c + 1]! < this.heapKey[c]!) c++;
      if (this.heapKey[c]! >= lastKey) break;
      this.heap[k] = this.heap[c]!;
      this.heapKey[k] = this.heapKey[c]!;
      k = c;
    }
    this.heap[k] = last;
    this.heapKey[k] = lastKey;
    return top;
  }
}

/** Per-simulation navigation: the grid (built on first use) and the shared flow field toward the player. */
export interface NavService {
  grid(): NavGrid;
  field(): FlowField;
  /** Registers a breakable wall (B10); `active` = standing. Its cells cost `wallCost` to path through. */
  setWall(id: number, box: BoxCollider, active: boolean): void;
  /** Wall id at (x, z), or −1. */
  wallAt(x: number, z: number): number;
}

const navs = new WeakMap<Simulation, NavService>();
/** Area covered by the nav grid when nothing names one (scenario tests): 192 m around the origin. */
const AREA = { minX: -96, minZ: -96, size: 192 };
const INFLATE = 0.35;

/** The nav grid's area for a map (B31): the whole map, as a square. */
export function navArea(map: { origin: { x: number; z: number }; cols: number; rows: number; tileSize: number }): typeof AREA {
  return { minX: map.origin.x, minZ: map.origin.z, size: Math.max(map.cols, map.rows) * map.tileSize };
}

export function getNav(sim: Simulation, opts: { fieldSize: number; wallCost: number; area?: typeof AREA }): NavService {
  const existing = navs.get(sim);
  if (existing) return existing;
  let grid: NavGrid | null = null;
  let field: FlowField | null = null;
  const walls = new Map<number, { box: BoxCollider; active: boolean }>();
  const svc: NavService = {
    grid() {
      if (!grid) {
        const a = opts.area ?? AREA;
        grid = NavGrid.fromCollision(sim.collision, a.minX, a.minZ, a.size, INFLATE, sim.water);
        for (const [id, w] of walls) if (w.active) grid.stampWall(id, w.box, INFLATE, true);
      }
      return grid;
    },
    field() {
      return (field ??= new FlowField(svc.grid(), opts.fieldSize, opts.wallCost));
    },
    setWall(id, box, active) {
      walls.set(id, { box, active });
      if (grid) {
        grid.stampWall(id, box, INFLATE, active);
        field?.invalidate();
      }
    },
    wallAt: (x, z) => svc.grid().wallAt(x, z),
  };
  navs.set(sim, svc);
  return svc;
}
