import type { PierDef, RegionDef, WaterDef } from '../content/schemas';

/** What kind of water a body is (fish, the Drowned and the map tell them apart). */
export type WaterKind = 'lake' | 'river' | 'sea' | 'marsh' | 'flood';

const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** One water body as the world sees it: how far inside its shore a point is, and how deep it's carved there. */
interface Body {
  id: string;
  name: string;
  kind: WaterKind;
  access: 'wade' | 'swim' | 'boat';
  level: number;
  /** Metres inside the shore (negative outside) and the depth wanted there. */
  at(x: number, z: number): { inside: number; depth: number };
  /** Bounds of the water and its banks. */
  bounds: { minX: number; minZ: number; maxX: number; maxZ: number };
  /** Which way the water runs at (x, z) (a river's points run downstream, B36); still water has none. */
  flow?(x: number, z: number): { x: number; z: number };
}

export interface WaterBody {
  readonly id: string;
  readonly name: string;
  readonly kind: WaterKind;
  /** How a player is meant to reach it (B33 regions; lakes and rivers are swum or waded). */
  readonly access: 'wade' | 'swim' | 'boat';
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
    access: 'swim',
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
      let inside = (1 - e) * short;
      // Islands (B33): dry ground, the bank sloping up to it.
      for (const i of l.islands) inside = Math.min(inside, Math.hypot(x - i.x, z - i.z) - i.r);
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
    access: 'swim',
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
    flow(x, z) {
      let d = Infinity,
        out = { x: 0, z: 1 };
      for (let i = 0; i + 1 < pts.length; i++) {
        const p = pts[i],
          q = pts[i + 1];
        if (!p || !q) continue;
        const vx = q.x - p.x,
          vz = q.z - p.z;
        const t = Math.max(0, Math.min(1, ((x - p.x) * vx + (z - p.z) * vz) / (vx * vx + vz * vz || 1)));
        const e = Math.hypot(x - (p.x + vx * t), z - (p.z + vz * t));
        if (e < d) [d, out] = [e, { x: vx, z: vz }];
      }
      return out;
    },
  };
}

/** Whether (x, z) is inside a polygon (even-odd rule). */
function insidePoly(pts: readonly { x: number; z: number }[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i],
      b = pts[j];
    if (!a || !b) continue;
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

/** Metres from (x, z) to a polygon's outline: positive inside, negative outside. */
function signedToPoly(pts: readonly { x: number; z: number }[], x: number, z: number): number {
  let d = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const p = pts[j],
      q = pts[i];
    if (!p || !q) continue;
    const vx = q.x - p.x,
      vz = q.z - p.z;
    const t = Math.max(0, Math.min(1, ((x - p.x) * vx + (z - p.z) * vz) / (vx * vx + vz * vz || 1)));
    d = Math.min(d, Math.hypot(x - (p.x + vx * t), z - (p.z + vz * t)));
  }
  return insidePoly(pts, x, z) ? d : -d;
}

/** Water over an outline (B33): the sea, a marsh, a flooded town; islands are dry holes in it. */
function region(r: RegionDef, bank: number): Body {
  const xs = r.points.map((p) => p.x),
    zs = r.points.map((p) => p.z);
  return {
    id: r.id,
    name: r.name,
    kind: r.kind,
    access: r.access,
    level: r.level,
    bounds: { minX: Math.min(...xs) - bank, minZ: Math.min(...zs) - bank, maxX: Math.max(...xs) + bank, maxZ: Math.max(...zs) + bank },
    at(x, z) {
      let inside = signedToPoly(r.points, x, z);
      for (const i of r.islands) inside = Math.min(inside, -signedToPoly(i.points, x, z));
      return { inside, depth: r.depth * smooth(inside / r.shelf) };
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
    this.bodies = [
      ...(def?.lakes ?? []).map((l) => lake(l, bank)),
      ...(def?.rivers ?? []).map((r) => river(r, bank)),
      ...(def?.regions ?? []).map((r) => region(r, bank)),
    ];
    this.pierDefs = def?.piers ?? [];
  }

  private readonly pierDefs: readonly PierDef[];
  /** Piers that are down (B47: a blown bridge): no deck to stand on. */
  private readonly down = new Set<string>();

  /** A bridge blown (B47), or rebuilt. */
  setDown(id: string, down: boolean): void {
    if (down) this.down.add(id);
    else this.down.delete(id);
  }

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
      if (this.down.has(p.id)) continue;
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
      // The sea runs on past the map's edge (B33): it stays deep there instead of fading out.
      const e = b.kind === 'sea' ? 1 : edge;
      if (inside >= 0) out = Math.min(out, b.level - depth * e);
      else if (-inside < this.bank) out = Math.min(out, b.level + (out - b.level) * smooth(-inside / this.bank));
    }
    if (edge >= 1 || this.seaAt(x, z)) return out;
    return h + (out - h) * edge;
  }

  /** Whether the sea covers (x, z) (B33). */
  private seaAt(x: number, z: number): boolean {
    return this.bodies.some((b) => b.kind === 'sea' && b.at(x, z).inside >= 0);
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

  /** The surface over (x, z) (B36 boats): its level, and which way it runs (null on still water); null on land. */
  surfaceAt(x: number, z: number): { level: number; kind: WaterKind; flow: { x: number; z: number } | null } | null {
    for (const b of this.bodies) {
      const bb = b.bounds;
      if (x < bb.minX || x > bb.maxX || z < bb.minZ || z > bb.maxZ) continue;
      if (b.at(x, z).inside >= 0) return { level: b.level, kind: b.kind, flow: b.flow ? b.flow(x, z) : null };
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
  body(x: number, z: number): WaterKind | null;
  pier(x: number, z: number): boolean;
  blow(id: string, down: boolean): void;
} {
  return {
    depth: map.depthAt,
    ground: map.standAt,
    body: (x, z) => map.water.bodyAt(x, z)?.kind ?? null,
    pier: (x, z) => map.water.pierAt(x, z) !== null,
    blow: (id, down) => map.water.setDown(id, down),
  };
}
