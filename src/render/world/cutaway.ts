import type * as THREE from 'three';

interface Roof {
  mesh: THREE.Object3D;
  x: number;
  z: number;
  hw: number;
  hd: number;
  rot: number;
}

/** Parses a roof batch's name (`cutaway|x|z|hw|hd|rot`, see `bakeStatic`), or null for anything else. */
export function roofOf(mesh: THREE.Object3D): Omit<Roof, 'mesh'> | null {
  if (!mesh.name.startsWith('cutaway|')) return null;
  const [x, z, hw, hd, rot] = mesh.name.split('|').slice(1).map(Number);
  if ([x, z, hw, hd, rot].some((n) => n === undefined || Number.isNaN(n))) return null;
  return { x: x ?? 0, z: z ?? 0, hw: hw ?? 0, hd: hd ?? 0, rot: rot ?? 0 };
}

/** Whether (px, pz) is inside a roof's footprint (rotated box), give or take `pad`. */
export function under(r: Omit<Roof, 'mesh'>, px: number, pz: number, pad = 0): boolean {
  const dx = px - r.x,
    dz = pz - r.z,
    c = Math.cos(r.rot),
    s = Math.sin(r.rot);
  return Math.abs(c * dx - s * dz) <= r.hw + pad && Math.abs(s * dx + c * dz) <= r.hd + pad;
}

/**
 * Roof cut-away (B30, GAME_PLAN §4): the roofs of enterable buildings are baked one per building
 * (named with their footprint); while Rook stands under one, it's hidden, so the room shows from
 * the camera above. Rescans the loaded tiles only when they change.
 */
export class Cutaways {
  private roofs: Roof[] = [];
  private hidden = 0;

  /** Collects the roofs in the loaded tiles (call when tiles load or unload). */
  rescan(tiles: Iterable<THREE.Object3D>): void {
    this.roofs = [];
    for (const t of tiles)
      for (const m of t.children) {
        const r = roofOf(m);
        if (r) this.roofs.push({ ...r, mesh: m });
      }
  }

  /** Hides the roof over (x, z), shows the rest. */
  update(x: number, z: number): void {
    let n = 0;
    for (const r of this.roofs) {
      const inside = under(r, x, z, -0.1);
      r.mesh.visible = !inside;
      if (inside) n++;
    }
    this.hidden = n;
  }

  /** Roofs hidden now (debug). */
  get count(): number {
    return this.hidden;
  }
}
