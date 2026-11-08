import type { CollisionWorld } from '../collision';

/**
 * Navigation grid (B09, BUILD_PLAN.md §5.8): 1 m cells over an area, blocked where static
 * colliders (inflated by an agent radius) cover the cell centre. Built once per map from the
 * collision world; walls built in B10 will update cells incrementally.
 */
export class NavGrid {
  readonly blocked: Uint8Array;

  constructor(
    /** World position of the grid's min corner. */
    readonly minX: number,
    readonly minZ: number,
    /** Cells per side (1 m each). */
    readonly size: number,
  ) {
    this.blocked = new Uint8Array(size * size);
  }

  static fromCollision(world: CollisionWorld, minX: number, minZ: number, size: number, inflate: number): NavGrid {
    const g = new NavGrid(minX, minZ, size);
    const out = { x: 0, z: 0 };
    for (let z = 0; z < size; z++)
      for (let x = 0; x < size; x++) if (world.resolve(minX + x + 0.5, minZ + z + 0.5, inflate, out)) g.blocked[z * size + x] = 1;
    return g;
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
    return !this.inside(cx, cz) || this.blocked[cz * this.size + cx] === 1;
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
  /** The window's blocked cells (1 = blocked), refreshed each build. */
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
  ) {
    const n = size * size;
    this.dist = new Float32Array(n);
    this.dir = new Int8Array(n);
    this.wall = new Uint8Array(n);
    this.heap = new Int32Array(n * 8);
    this.heapKey = new Float32Array(n * 8);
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
      for (let wx = 0; wx < s; wx++) this.wall[wz * s + wx] = this.nav.isBlocked(this.ox + wx, this.oz + wz) ? 1 : 0;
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
    if (this.wall[ni]) return -1;
    if (k >= 4 && (this.wall[wz * s + nx] || this.wall[nz * s + wx])) return -1;
    return ni;
  }

  private relax(i: number, d: number): void {
    for (let k = 0; k < 8; k++) {
      const ni = this.step(i, k);
      if (ni < 0) continue;
      const nd = d + COST[k]!;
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
