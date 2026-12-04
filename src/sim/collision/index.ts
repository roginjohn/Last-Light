/**
 * Static-world collision (BUILD_PLAN.md §5.4): boxes (axis-aligned or rotated about y) in a uniform
 * spatial hash, and circles that slide along them. Pure and deterministic: no Three.js. Colliders
 * come from builder metadata (render extracts them); walls register and unregister as they're
 * built or destroyed (B10).
 */

/** A box on the ground plane: centre, half-extents along its own axes, and yaw (same convention as Transform.rot). */
export interface BoxCollider {
  x: number;
  z: number;
  hw: number;
  hd: number;
  rot: number;
}

interface StoredBox extends BoxCollider {
  /** 0 = static world; other values mark breakable structures (walls), which nav treats separately. */
  tag: number;
  /** A gate (B14): blocks everyone but bodies that pass gates (Rook). */
  gate: boolean;
  /** World height of its top (B52): a line of fire from an eye above it passes over (a deck's parapet). */
  top: number;
  id: number;
  cos: number;
  sin: number;
  cells: number[];
}

const CELL = 4;
const KEY_SPAN = 4096; // cells per row in the key; ±8 km at 4 m cells
const cellKey = (cx: number, cz: number): number => (cz + KEY_SPAN / 2) * KEY_SPAN + (cx + KEY_SPAN / 2);

export class CollisionWorld {
  private readonly boxes = new Map<number, StoredBox>();
  private readonly cells = new Map<number, number[]>();
  private nextId = 1;
  private readonly seen = new Set<number>();
  private readonly candidates: StoredBox[] = [];
  private readonly seenSeg = new Set<number>();

  /** Adds a box; returns an id for `remove`. `top` makes it low (B52): shots from above it pass over. */
  addBox(b: BoxCollider, tag = 0, gate = false, top = Infinity): number {
    const id = this.nextId++;
    const cos = Math.cos(b.rot),
      sin = Math.sin(b.rot);
    // World-space half-size of the rotated box's bounds.
    const ex = Math.abs(cos) * b.hw + Math.abs(sin) * b.hd,
      ez = Math.abs(sin) * b.hw + Math.abs(cos) * b.hd;
    const stored: StoredBox = { x: b.x, z: b.z, hw: b.hw, hd: b.hd, rot: b.rot, tag, gate, top, id, cos, sin, cells: [] };
    for (let cz = Math.floor((b.z - ez) / CELL); cz <= Math.floor((b.z + ez) / CELL); cz++) {
      for (let cx = Math.floor((b.x - ex) / CELL); cx <= Math.floor((b.x + ex) / CELL); cx++) {
        const key = cellKey(cx, cz);
        const list = this.cells.get(key);
        if (list) list.push(id);
        else this.cells.set(key, [id]);
        stored.cells.push(key);
      }
    }
    this.boxes.set(id, stored);
    return id;
  }

  addBoxes(list: readonly BoxCollider[]): number[] {
    return list.map((b) => this.addBox(b));
  }

  remove(id: number): void {
    const b = this.boxes.get(id);
    if (!b) return;
    for (const key of b.cells) {
      const list = this.cells.get(key);
      if (!list) continue;
      const i = list.indexOf(id);
      if (i >= 0) list.splice(i, 1);
      if (list.length === 0) this.cells.delete(key);
    }
    this.boxes.delete(id);
  }

  get size(): number {
    return this.boxes.size;
  }

  /** Boxes whose cells touch the circle's bounds, in insertion order (deterministic). */
  query(x: number, z: number, r: number): readonly BoxCollider[] {
    this.seen.clear();
    this.candidates.length = 0;
    for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
      for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) {
        const list = this.cells.get(cellKey(cx, cz));
        if (!list) continue;
        for (const id of list) {
          if (this.seen.has(id)) continue;
          this.seen.add(id);
          const b = this.boxes.get(id);
          if (b) this.candidates.push(b);
        }
      }
    }
    this.candidates.sort((a, b) => a.id - b.id);
    return this.candidates;
  }

  /**
   * Pushes a circle out of every overlapping box (a few relaxation passes for corners).
   * Writes the result into `out` and returns whether anything was hit.
   */
  resolve(x: number, z: number, r: number, out: { x: number; z: number }, staticOnly = false, throughGates = false): boolean {
    let hit = false;
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (const b of this.query(x, z, r) as readonly StoredBox[]) {
        if ((staticOnly && b.tag !== 0) || (throughGates && b.gate)) continue;
        // Circle centre in box space.
        const dx = x - b.x,
          dz = z - b.z;
        const lx = b.cos * dx - b.sin * dz,
          lz = b.sin * dx + b.cos * dz;
        const cx = Math.max(-b.hw, Math.min(b.hw, lx)),
          cz = Math.max(-b.hd, Math.min(b.hd, lz));
        let nx = lx - cx,
          nz = lz - cz;
        const d2 = nx * nx + nz * nz;
        if (d2 >= r * r) continue;
        let push: number;
        if (d2 > 1e-12) {
          const d = Math.sqrt(d2);
          nx /= d;
          nz /= d;
          push = r - d;
        } else {
          // Centre inside the box: leave by the nearest face.
          const px = b.hw - Math.abs(lx),
            pz = b.hd - Math.abs(lz);
          if (px < pz) {
            nx = Math.sign(lx) || 1;
            nz = 0;
            push = px + r;
          } else {
            nx = 0;
            nz = Math.sign(lz) || 1;
            push = pz + r;
          }
        }
        // Back to world space (inverse rotation).
        x += (b.cos * nx + b.sin * nz) * push;
        z += (-b.sin * nx + b.cos * nz) * push;
        hit = moved = true;
      }
      if (!moved) break;
    }
    out.x = x;
    out.z = z;
    return hit;
  }

  /**
   * True if nothing static blocks the straight line between two points (line of sight, B09).
   * Checks the boxes in cells along the segment with a slab test in each box's own frame. From an
   * `eye` (world height) above a low box's top, the line passes over it (B52: shooting off a roof).
   */
  segmentClear(x0: number, z0: number, x1: number, z1: number, eye = -Infinity): boolean {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(1, Math.ceil(len / CELL));
    this.seenSeg.clear();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      for (const b of this.query(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, CELL * 0.75) as readonly StoredBox[]) {
        if (this.seenSeg.has(b.id)) continue;
        this.seenSeg.add(b.id);
        if (b.top < eye) continue;
        if (segmentHitsBox(b, x0, z0, x1, z1)) return false;
      }
    }
    return true;
  }

  /**
   * Moves a circle by (dx, dz), sliding along boxes. The move is split into steps no longer than
   * half the radius, so even a dodge at full speed can't skip through a thin wall. `throughGates`
   * lets the body pass gates (Rook).
   */
  move(x: number, z: number, r: number, dx: number, dz: number, out: { x: number; z: number }, throughGates = false): boolean {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (r * 0.5)));
    let hit = false;
    for (let i = 0; i < steps; i++) {
      hit = this.resolve(x + dx / steps, z + dz / steps, r, out, false, throughGates) || hit;
      x = out.x;
      z = out.z;
    }
    return hit;
  }
}

/** Slab test: does the segment cross the box? (In the box's own frame, where it's axis-aligned.) No allocation. */
function segmentHitsBox(b: StoredBox, x0: number, z0: number, x1: number, z1: number): boolean {
  const ax = b.cos * (x0 - b.x) - b.sin * (z0 - b.z),
    az = b.sin * (x0 - b.x) + b.cos * (z0 - b.z);
  const dx = b.cos * (x1 - b.x) - b.sin * (z1 - b.z) - ax,
    dz = b.sin * (x1 - b.x) + b.cos * (z1 - b.z) - az;
  let t0 = 0,
    t1 = 1;
  if (Math.abs(dx) < 1e-9) {
    if (Math.abs(ax) > b.hw) return false;
  } else {
    const ta = (-b.hw - ax) / dx,
      tb = (b.hw - ax) / dx;
    t0 = Math.max(t0, Math.min(ta, tb));
    t1 = Math.min(t1, Math.max(ta, tb));
    if (t0 > t1) return false;
  }
  if (Math.abs(dz) < 1e-9) return Math.abs(az) <= b.hd;
  const ta = (-b.hd - az) / dz,
    tb = (b.hd - az) / dz;
  t0 = Math.max(t0, Math.min(ta, tb));
  t1 = Math.min(t1, Math.max(ta, tb));
  return t0 <= t1;
}
