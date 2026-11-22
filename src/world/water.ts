import type { PierDef, WaterDef } from '../content/schemas';

const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** One water body as the world sees it: how far inside its shore a point is, and how deep it's carved there. */
interface Body {
  id: string;
  name: string;
  kind: 'lake' | 'river';
  level: number;
  /** Metres inside the shore (negative outside) and the depth wanted there. */
  at(x: number, z: number): { inside: number; depth: number };
  /** Bounds of the water and its banks. */
  bounds: { minX: number; minZ: number; maxX: number; maxZ: number };
}

export interface WaterBody {
  readonly id: string;
  readonly name: string;
  readonly kind: 'lake' | 'river';
  readonly level: number;
  readonly bounds: { minX: number; minZ: number; maxX: number; maxZ: number };
}

function lake(l: WaterDef['lakes'][number], bank: number): Body {
  const a = (l.rot * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  const r = Math.max(l.rx, l.rz) + bank;
  const short = Math.min(l.rx, l.rz);
  return {
    id: l.id,
    name: l.name,
    kind: 'lake',
    level: l.level,
    bounds: { minX: l.x - r, minZ: l.z - r, maxX: l.x + r, maxZ: l.z + r },
    at(x, z) {
      const dx = x - l.x,
        dz = z - l.z;
      const lx = dx * c + dz * s,
        lz = -dx * s + dz * c;
      const theta = Math.atan2(lz, lx);
      const shape = 1 + l.wobble * (0.6 * Math.sin(3 * theta + 1.3) + 0.4 * Math.sin(5 * theta + 0.4));
      const e = Math.hypot(lx / l.rx, lz / l.rz) / shape;
      const inside = (1 - e) * short;
      return { inside, depth: l.depth * smooth(inside / (short * 0.6)) };
    },
  };
}

function river(rv: WaterDef['rivers'][number], bank: number): Body {
  const half = rv.width / 2;
  const pts = rv.points;
  const xs = pts.map((p) => p.x),
    zs = pts.map((p) => p.z);
  const pad = half + bank;
  return {
    id: rv.id,
    name: rv.name,
    kind: 'river',
    level: rv.level,
    bounds: { minX: Math.min(...xs) - pad, minZ: Math.min(...zs) - pad, maxX: Math.max(...xs) + pad, maxZ: Math.max(...zs) + pad },
    at(x, z) {
      let d = Infinity;
      for (let i = 0; i + 1 < pts.length; i++) {
        const p = pts[i],
          q = pts[i + 1];
        if (!p || !q) continue;
        const vx = q.x - p.x,
          vz = q.z - p.z;
        const t = Math.max(0, Math.min(1, ((x - p.x) * vx + (z - p.z) * vz) / (vx * vx + vz * vz || 1)));
        d = Math.min(d, Math.hypot(x - (p.x + vx * t), z - (p.z + vz * t)));
      }
      const inside = half - d;
      let deep = rv.depth;
      for (const f of rv.fords) {
        const k = smooth((Math.hypot(x - f.x, z - f.z) - f.length / 2) / 3);
        deep = Math.min(deep, f.depth + (rv.depth - f.depth) * k);
      }
      return { inside, depth: deep * smooth(inside / (half * 0.7)) };
    },
  };
}

/**
 * The map's water (B26, BUILD_PLAN §5.15): lakes and rivers with their own surface level. The ground
 * is carved below each (`carve`, applied to the analytic height the heightmaps sample), so the depth
 * anywhere is the surface minus the drawn ground: what you see is what plays.
 */
export class Water {
  private readonly bodies: Body[];

  constructor(def: WaterDef | undefined) {
    const bank = def?.bank ?? 4;
    this.bank = bank;
    this.bodies = [...(def?.lakes ?? []).map((l) => lake(l, bank)), ...(def?.rivers ?? []).map((r) => river(r, bank))];
    this.pierDefs = def?.piers ?? [];
  }

  private readonly pierDefs: readonly PierDef[];

  private readonly bank: number;

  get list(): readonly WaterBody[] {
    return this.bodies;
  }

  /** Piers (B27): decks over the water. */
  get piers(): readonly PierDef[] {
    return this.pierDefs;
  }

  /** The pier under (x, z), or null. */
  pierAt(x: number, z: number): PierDef | null {
    for (const p of this.pierDefs) {
      const [along, across] = p.axis === 'x' ? [x - p.x, z - p.z] : [z - p.z, x - p.x];
      if (Math.abs(along) <= p.len / 2 && Math.abs(across) <= p.width / 2) return p;
    }
    return null;
  }

  /**
   * The ground at (x, z) with every body carved in: under water, the surface minus the body's depth
   * there; on the banks, sloping from the natural ground down to the shore. `edge` (0..1) fades the
   * carving out where the map meets its backdrop.
   */
  carve(x: number, z: number, h: number, edge = 1): number {
    let out = h;
    for (const b of this.bodies) {
      const bb = b.bounds;
      if (x < bb.minX || x > bb.maxX || z < bb.minZ || z > bb.maxZ) continue;
      const { inside, depth } = b.at(x, z);
      if (inside >= 0) out = Math.min(out, b.level - depth * edge);
      else if (-inside < this.bank) out = Math.min(out, b.level + (out - b.level) * smooth(-inside / this.bank));
    }
    return edge >= 1 ? out : h + (out - h) * edge;
  }

  /** The body whose water covers (x, z), or null (on dry land and banks). */
  bodyAt(x: number, z: number): WaterBody | null {
    for (const b of this.bodies) {
      const bb = b.bounds;
      if (x < bb.minX || x > bb.maxX || z < bb.minZ || z > bb.maxZ) continue;
      if (b.at(x, z).inside >= 0) return b;
    }
    return null;
  }

  /** Whether (x, z) is in the water, on a bank within `margin` metres of it, or on a pier or bridge (scatter keeps off). */
  near(x: number, z: number, margin: number): boolean {
    for (const p of this.pierDefs) {
      const [along, across] = p.axis === 'x' ? [x - p.x, z - p.z] : [z - p.z, x - p.x];
      if (Math.abs(along) <= p.len / 2 + margin && Math.abs(across) <= p.width / 2 + margin) return true;
    }
    for (const b of this.bodies) {
      const bb = b.bounds;
      if (x < bb.minX - margin || x > bb.maxX + margin || z < bb.minZ - margin || z > bb.maxZ + margin) continue;
      if (b.at(x, z).inside >= -margin) return true;
    }
    return false;
  }

  /** Water depth at (x, z) over the drawn ground `ground(x, z)`; 0 on land. */
  depthAt(x: number, z: number, ground: (x: number, z: number) => number): number {
    let d = 0;
    for (const b of this.bodies) {
      const bb = b.bounds;
      if (x < bb.minX || x > bb.maxX || z < bb.minZ || z > bb.maxZ) continue;
      if (b.at(x, z).inside >= -0.5) d = Math.max(d, b.level - ground(x, z));
    }
    return Math.max(0, d);
  }
}

/** The water as the simulation reads it (B26–B27), from a map. */
export function waterOf(map: { depthAt(x: number, z: number): number; standAt(x: number, z: number): number; water: Water }): {
  depth(x: number, z: number): number;
  ground(x: number, z: number): number;
  body(x: number, z: number): 'lake' | 'river' | null;
  pier(x: number, z: number): boolean;
} {
  return {
    depth: map.depthAt,
    ground: map.standAt,
    body: (x, z) => map.water.bodyAt(x, z)?.kind ?? null,
    pier: (x, z) => map.water.pierAt(x, z) !== null,
  };
}
