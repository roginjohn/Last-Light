import type { DeckDef, ZiplineDef } from '../content/schemas';
import type { BoxCollider } from '../sim/collision';

/** A parapet or railing: a box that a line of fire from above `top` passes over (B52). */
export interface LowWall extends BoxCollider {
  /** World height of its top, metres. */
  top: number;
  /** The deck it walls. */
  deck: string;
  /** A stair's railing rather than the deck's edge. */
  rail: boolean;
}

/** A stair laid out in the world: the strip it covers, and the heights at its two ends. */
export interface StairRun {
  deck: string;
  /** The strip, axis-aligned: x0..x1 × z0..z1. */
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Which way it runs down (unit, along x or z), and where it leaves the deck (that axis' coordinate). */
  dx: number;
  dz: number;
  edge: number;
  len: number;
}

/** Parapet height above a deck, and wall thickness (metres). */
export const PARAPET = 0.9;
const WALL = 0.3;
const RAIL = 0.2;

/**
 * A map's raised decks (B52, ADR 0057): rooftops, parking decks and upper floors, and the stairs up
 * to them. Collision stays on the ground plane: a deck is a plateau walled round by its edge (the
 * building's walls from below, a parapet from above), open only at the heads of its stairs, so
 * nothing gets on or off it but by a stair (or a zipline). `at` is what a body there stands on.
 */
export class Decks {
  readonly list: readonly DeckDef[];
  readonly stairs: readonly StairRun[];
  private readonly tops = new Map<string, number>();

  /** `ground` is the analytic ground height (decks stand `h` above it at their centre). */
  constructor(
    defs: readonly DeckDef[],
    private readonly ground: (x: number, z: number) => number,
  ) {
    this.list = defs;
    this.stairs = defs.flatMap((d) => d.stairs.map((s) => stairRun(d, s)));
  }

  /** A deck's walking height (world y). */
  top(d: DeckDef): number {
    let t = this.tops.get(d.id);
    if (t === undefined) this.tops.set(d.id, (t = this.ground(d.x, d.z) + d.h));
    return t;
  }

  /** The deck over a point (its footprint), if any. */
  deckAt(x: number, z: number): DeckDef | undefined {
    for (const d of this.list) if (Math.abs(x - d.x) <= d.w / 2 && Math.abs(z - d.z) <= d.d / 2) return d;
    return undefined;
  }

  /** What a body at (x, z) stands on, if it's on a deck or a stair: the height; else null (the ground). */
  at(x: number, z: number): number | null {
    if (this.list.length === 0) return null;
    const d = this.deckAt(x, z);
    if (d) return this.top(d);
    for (const s of this.stairs) {
      if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) continue;
      const deck = this.byId(s.deck);
      const out = s.dx !== 0 ? (x - s.edge) * s.dx : (z - s.edge) * s.dz; // metres down the stair
      const ex = s.dx !== 0 ? s.edge + s.dx * s.len : x,
        ez = s.dz !== 0 ? s.edge + s.dz * s.len : z;
      const t = Math.max(0, Math.min(1, out / s.len));
      return this.top(deck) + (this.ground(ex, ez) - this.top(deck)) * t;
    }
    return null;
  }

  /** Whether (x, z) is within `pad` metres of a deck or a stair (scatter keeps off them). */
  near(x: number, z: number, pad: number): boolean {
    for (const d of this.list) if (Math.abs(x - d.x) <= d.w / 2 + pad && Math.abs(z - d.z) <= d.d / 2 + pad) return true;
    for (const s of this.stairs) if (x >= s.x0 - pad && x <= s.x1 + pad && z >= s.z0 - pad && z <= s.z1 + pad) return true;
    return false;
  }

  private byId(id: string): DeckDef {
    const d = this.list.find((e) => e.id === id);
    if (!d) throw new Error(`unknown deck "${id}"`);
    return d;
  }

  /**
   * The walls: each deck's edge (inside its footprint, gapped at its stair heads) and each stair's two
   * railings. All low: a shot from up on the deck passes over them; nothing walks through them.
   */
  walls(): LowWall[] {
    const out: LowWall[] = [];
    for (const d of this.list) {
      const top = this.top(d) + PARAPET;
      for (const side of ['n', 's', 'e', 'w'] as const) {
        const along = side === 'n' || side === 's';
        const half = (along ? d.w : d.d) / 2;
        const gaps = d.stairs
          .filter((s) => s.side === side)
          .map((s) => [s.at - s.width / 2, s.at + s.width / 2] as const)
          .sort((a, b) => a[0] - b[0]);
        let from = -half;
        for (const [g0, g1] of [...gaps, [half, half] as const]) {
          if (g0 - from > 0.05) {
            const mid = (from + g0) / 2,
              len = g0 - from;
            const off = (along ? d.d : d.w) / 2 - WALL / 2;
            const sign = side === 'n' || side === 'w' ? -1 : 1;
            out.push(
              along
                ? { x: d.x + mid, z: d.z + sign * off, hw: len / 2, hd: WALL / 2, rot: 0, top, deck: d.id, rail: false }
                : { x: d.x + sign * off, z: d.z + mid, hw: WALL / 2, hd: len / 2, rot: 0, top, deck: d.id, rail: false },
            );
          }
          from = Math.max(from, g1);
        }
      }
    }
    for (const s of this.stairs) {
      const top = this.top(this.byId(s.deck)) + PARAPET;
      const r = { rot: 0, top, deck: s.deck, rail: true };
      if (s.dx !== 0) {
        const cx = (s.x0 + s.x1) / 2,
          hw = (s.x1 - s.x0) / 2;
        out.push({ ...r, x: cx, z: s.z0 - RAIL / 2, hw, hd: RAIL / 2 }, { ...r, x: cx, z: s.z1 + RAIL / 2, hw, hd: RAIL / 2 });
      } else {
        const cz = (s.z0 + s.z1) / 2,
          hd = (s.z1 - s.z0) / 2;
        out.push({ ...r, x: s.x0 - RAIL / 2, z: cz, hw: RAIL / 2, hd }, { ...r, x: s.x1 + RAIL / 2, z: cz, hw: RAIL / 2, hd });
      }
    }
    return out;
  }
}

function stairRun(d: DeckDef, s: DeckDef['stairs'][number]): StairRun {
  const hw = s.width / 2;
  switch (s.side) {
    case 'n': {
      const edge = d.z - d.d / 2;
      return { deck: d.id, x0: d.x + s.at - hw, x1: d.x + s.at + hw, z0: edge - s.len, z1: edge, dx: 0, dz: -1, edge, len: s.len };
    }
    case 's': {
      const edge = d.z + d.d / 2;
      return { deck: d.id, x0: d.x + s.at - hw, x1: d.x + s.at + hw, z0: edge, z1: edge + s.len, dx: 0, dz: 1, edge, len: s.len };
    }
    case 'w': {
      const edge = d.x - d.w / 2;
      return { deck: d.id, x0: edge - s.len, x1: edge, z0: d.z + s.at - hw, z1: d.z + s.at + hw, dx: -1, dz: 0, edge, len: s.len };
    }
    case 'e': {
      const edge = d.x + d.w / 2;
      return { deck: d.id, x0: edge, x1: edge + s.len, z0: d.z + s.at - hw, z1: d.z + s.at + hw, dx: 1, dz: 0, edge, len: s.len };
    }
  }
}

/** A zipline in the world: its two ends with the heights a rider leaves and lands at. */
export interface ZiplineRun {
  id: string;
  ax: number;
  az: number;
  ay: number;
  bx: number;
  bz: number;
  by: number;
  len: number;
}

/** A map's ziplines, with their ends' heights from what's under them (a deck, a stair or the ground). */
export function ziplineRuns(defs: readonly ZiplineDef[], standAt: (x: number, z: number) => number): ZiplineRun[] {
  return defs.map((l) => ({
    id: l.id,
    ax: l.from.x,
    az: l.from.z,
    ay: standAt(l.from.x, l.from.z),
    bx: l.to.x,
    bz: l.to.z,
    by: standAt(l.to.x, l.to.z),
    len: Math.hypot(l.to.x - l.from.x, l.to.z - l.from.z),
  }));
}
