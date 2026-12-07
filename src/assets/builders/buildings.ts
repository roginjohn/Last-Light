import * as THREE from 'three';
import { at, box, solid, shade, type BuildKit } from '../kit';
import { PALETTE } from '../palette';
import { debris } from './props';

export type WindowState = 'clean' | 'boarded' | 'broken' | 'lit';

export interface HouseOptions {
  w?: number;
  d?: number;
  h?: number;
  wall?: string;
  roof?: string;
  windows?: WindowState | WindowState[];
  doorX?: number;
  porch?: boolean;
  ruined?: boolean;
  chimney?: boolean;
  roofRise?: number;
  /** B30: hollow walls with a door gap and furnished rooms; the roof hides while Rook is inside. */
  enterable?: boolean;
}

/** Wall thickness of an enterable house (B30), metres. */
const WALL = 0.18;
/** The door gap of an enterable house: wide enough for Rook and a zombie. */
const DOOR = 1.3;

/** Single-storey house: foundation, siding courses, trim, framed windows, door, optional porch, gable roof, chimney. */
export function house(k: BuildKit, x: number, z: number, ry = 0, o: HouseOptions = {}): THREE.Group {
  const w = o.w ?? 7,
    d = o.d ?? 6,
    h = o.h ?? 3,
    wall = o.wall ?? PALETTE.sidingA,
    roof = o.roof ?? PALETTE.roof;
  const g = new THREE.Group();
  g.add(at(k.mesh(box(w + 0.3, 0.4, d + 0.3), PALETTE.concrete2), 0, 0.2, 0));
  g.add(at(k.mesh(box(w, h, d), wall, { roughness: 0.95 }), 0, 0.4 + h / 2, 0));
  const course = shade(wall, -0.05);
  for (let y = 0.8; y < h + 0.3; y += 0.45) {
    g.add(at(k.mesh(box(w + 0.02, 0.04, 0.02), course), 0, y, d / 2 + 0.01));
    g.add(at(k.mesh(box(0.02, 0.04, d + 0.02), course), w / 2 + 0.01, y, 0));
  }
  for (const [a, b] of [
    [w / 2, d / 2],
    [-w / 2, d / 2],
    [w / 2, -d / 2],
  ] as const)
    g.add(at(k.mesh(box(0.16, h, 0.16), PALETTE.trim), a, 0.4 + h / 2, b));

  const states = Array.isArray(o.windows) ? o.windows : [o.windows ?? 'clean'];
  const stateAt = (i: number): WindowState => states[i % states.length] ?? 'clean';
  const winY = 0.4 + h * 0.55;
  [-w * 0.36, w * 0.2].forEach((px, i) => g.add(at(windowFrame(k, stateAt(i)), px, winY, d / 2 + 0.04)));
  [-d * 0.22, d * 0.22].forEach((pz, i) => g.add(at(windowFrame(k, stateAt(i + 2)), w / 2 + 0.04, winY, pz, Math.PI / 2)));

  const doorX = o.doorX ?? -w * 0.18;
  g.add(at(k.mesh(box(1.0, 2.0, 0.1), PALETTE.woodD), doorX, 1.4, d / 2 + 0.05));
  g.add(at(k.mesh(box(1.2, 2.15, 0.06), PALETTE.trim), doorX, 1.45, d / 2 + 0.02));
  g.add(at(k.mesh(box(1.6, 0.2, 0.8), PALETTE.concrete2), doorX, 0.1, d / 2 + 0.4));
  if (o.porch) {
    const px = doorX + w * 0.1;
    g.add(at(k.mesh(box(w * 0.6, 0.18, 1.6), PALETTE.wood2), px, 0.42, d / 2 + 0.8));
    for (const sd of [-1, 1]) g.add(at(k.mesh(box(0.14, 2.4, 0.14), PALETTE.trim), px + sd * w * 0.28, 1.6, d / 2 + 1.5));
    g.add(at(k.mesh(box(w * 0.64, 0.1, 1.9), roof), px, 2.85, d / 2 + 0.85, 0, -0.18));
  }
  addGableRoof(k, g, w, d, h, roof, wall, o);
  return solid(at(g, x, 0, z, ry), (w + 0.3) / 2, (d + 0.3) / 2);
}

/**
 * An enterable house (B30): the same look outside, but hollow. Four walls with a door gap at
 * `doorX`, a plank floor, furniture inside, and the roof (gable, ridge, chimney) in its own group
 * marked `userData.cutaway` with the footprint, so the renderer can hide it while Rook is inside.
 * Colliders follow the walls (and the bed and table), so Rook and zombies walk in through the door.
 */
export function enterableHouse(k: BuildKit, x: number, z: number, ry: number, o: HouseOptions): THREE.Group {
  const w = o.w ?? 7,
    d = o.d ?? 6,
    h = o.h ?? 3,
    wall = o.wall ?? PALETTE.sidingA,
    roof = o.roof ?? PALETTE.roof;
  const g = new THREE.Group();
  const base = 0.05;
  const doorX = Math.max(-w / 2 + DOOR / 2 + 0.3, Math.min(w / 2 - DOOR / 2 - 0.3, o.doorX ?? -w * 0.18));
  // Floor and a low footing outside the walls.
  g.add(at(k.mesh(box(w - WALL, 0.04, d - WALL), PALETTE.wood2, { roughness: 0.9 }), 0, base - 0.01, 0));
  g.add(at(k.mesh(box(w + 0.3, 0.1, 0.2), PALETTE.concrete2), 0, 0.03, -d / 2));
  g.add(at(k.mesh(box(0.2, 0.1, d + 0.3), PALETTE.concrete2), w / 2, 0.03, 0));
  g.add(at(k.mesh(box(0.2, 0.1, d + 0.3), PALETTE.concrete2), -w / 2, 0.03, 0));
  // Walls: back, sides, and the front either side of the door with a lintel over it.
  const inner = shade(wall, 0.08);
  const slab = (len: number, cx: number, cz: number, along: boolean, y = base + h / 2, hh = h) => {
    g.add(at(k.mesh(box(along ? len : WALL, hh, along ? WALL : len), wall, { roughness: 0.95 }), cx, y, cz));
  };
  slab(w, 0, -d / 2 + WALL / 2, true);
  slab(d, -w / 2 + WALL / 2, 0, false);
  slab(d, w / 2 - WALL / 2, 0, false);
  const leftLen = doorX - DOOR / 2 + w / 2,
    rightLen = w / 2 - (doorX + DOOR / 2);
  slab(leftLen, -w / 2 + leftLen / 2, d / 2 - WALL / 2, true);
  slab(rightLen, w / 2 - rightLen / 2, d / 2 - WALL / 2, true);
  slab(DOOR, doorX, d / 2 - WALL / 2, true, base + 2.2 + (h - 2.2) / 2, h - 2.2);
  // Lighter inside faces (a thin skin) so rooms read from above.
  g.add(at(k.mesh(box(w - WALL * 2, h * 0.9, 0.02), inner), 0, base + h * 0.45, -d / 2 + WALL + 0.01));
  const course = shade(wall, -0.05);
  for (let y = 0.6; y < h; y += 0.6) g.add(at(k.mesh(box(w + 0.02, 0.04, 0.02), course), 0, base + y, d / 2 + 0.01));
  for (const [a, b] of [
    [w / 2, d / 2],
    [-w / 2, d / 2],
    [w / 2, -d / 2],
    [-w / 2, -d / 2],
  ] as const)
    g.add(at(k.mesh(box(0.16, h, 0.16), PALETTE.trim), a, base + h / 2, b));
  openings(k, g, { w, d, h, base, doorX, porch: !!o.porch, windows: o.windows });
  furnish(k, g, w, d, doorX, base);
  // The roof, in its own group: hidden while Rook is inside (B30).
  const top = new THREE.Group();
  top.name = 'roof';
  addGableRoof(k, top, w, d, h - 0.35, roof, wall, o);
  if (o.porch) top.add(at(k.mesh(box(w * 0.64, 0.1, 1.9), roof), doorX, 2.55, d / 2 + 0.85, 0, -0.18));
  top.userData.cutaway = { hw: w / 2, hd: d / 2 };
  g.add(top);
  // Colliders: each wall, and the bed and table.
  const t = WALL / 2;
  solid(g, w / 2, t, 0, -d / 2 + t);
  solid(g, t, d / 2, -w / 2 + t, 0);
  solid(g, t, d / 2, w / 2 - t, 0);
  solid(g, leftLen / 2, t, -w / 2 + leftLen / 2, d / 2 - t);
  solid(g, rightLen / 2, t, w / 2 - rightLen / 2, d / 2 - t);
  solid(g, 0.5, 0.95, -w / 2 + WALL + 0.55, -d / 2 + WALL + 1.0);
  solid(g, 0.45, 0.35, w * 0.18, -d * 0.08);
  return at(g, x, 0, z, ry);
}

/** An enterable house's windows, door frame and step, and the porch deck (its roof goes with the roof). */
function openings(
  k: BuildKit,
  g: THREE.Group,
  o: { w: number; d: number; h: number; base: number; doorX: number; porch: boolean; windows: HouseOptions['windows'] },
): void {
  const { w, d, h, base, doorX } = o;
  const states = Array.isArray(o.windows) ? o.windows : [o.windows ?? 'clean'];
  const winY = base + h * 0.55;
  const frontX = Math.abs(-w * 0.36 - doorX) > DOOR ? -w * 0.36 : w * 0.3;
  g.add(at(windowFrame(k, states[0] ?? 'clean'), frontX, winY, d / 2 + 0.04));
  [-d * 0.22, d * 0.22].forEach((pz, i) =>
    g.add(at(windowFrame(k, states[(i + 1) % states.length] ?? 'clean'), w / 2 + 0.04, winY, pz, Math.PI / 2)),
  );
  g.add(at(k.mesh(box(DOOR + 0.2, 0.12, 0.08), PALETTE.trim), doorX, base + 2.26, d / 2 + 0.02));
  g.add(at(k.mesh(box(1.6, 0.06, 0.8), PALETTE.concrete2), doorX, 0.03, d / 2 + 0.45));
  if (!o.porch) return;
  g.add(at(k.mesh(box(w * 0.6, 0.12, 1.6), PALETTE.wood2), doorX, 0.06, d / 2 + 0.85));
  for (const sd of [-1, 1]) g.add(at(k.mesh(box(0.14, 2.4, 0.14), PALETTE.trim), doorX + sd * w * 0.28, 1.2, d / 2 + 1.55));
}

/** A bed in the back corner, a table and chair, a shelf on the back wall and a rug by the door. */
function furnish(k: BuildKit, g: THREE.Group, w: number, d: number, doorX: number, y0: number): void {
  const bx = -w / 2 + WALL + 0.55,
    bz = -d / 2 + WALL + 1.0;
  g.add(at(k.mesh(box(1.0, 0.35, 1.9), PALETTE.woodD), bx, y0 + 0.18, bz));
  g.add(at(k.mesh(box(0.92, 0.12, 1.5), '#C9C2B0'), bx, y0 + 0.41, bz + 0.15));
  g.add(at(k.mesh(box(0.7, 0.1, 0.32), '#E4DFD2'), bx, y0 + 0.45, bz - 0.72));
  g.add(at(k.mesh(box(0.94, 0.06, 0.9), '#5E6E7E'), bx, y0 + 0.5, bz + 0.38));
  const tx = w * 0.18,
    tz = -d * 0.08;
  g.add(at(k.mesh(box(0.9, 0.06, 0.7), PALETTE.wood), tx, y0 + 0.75, tz));
  for (const [a, b] of [
    [-0.38, -0.28],
    [0.38, -0.28],
    [-0.38, 0.28],
    [0.38, 0.28],
  ] as const)
    g.add(at(k.mesh(box(0.06, 0.72, 0.06), PALETTE.woodD), tx + a, y0 + 0.36, tz + b));
  g.add(at(k.mesh(box(0.42, 0.45, 0.42), PALETTE.woodD), tx, y0 + 0.23, tz + 0.65));
  g.add(at(k.mesh(box(1.2, 1.4, 0.32), PALETTE.wood2), w / 2 - WALL - 0.75, y0 + 0.7, -d / 2 + WALL + 0.17));
  for (const sy of [0.45, 0.9])
    g.add(
      at(k.mesh(box(1.1, 0.24, 0.26), k.pick(['#8B5A3C', '#5D6E80', '#9A8F6A'])), w / 2 - WALL - 0.75, y0 + sy + 0.12, -d / 2 + WALL + 0.2),
    );
  g.add(at(k.mesh(box(1.4, 0.015, 1.0), '#7A3E32'), doorX, y0 + 0.02, d / 2 - WALL - 0.75));
}

function windowFrame(k: BuildKit, state: WindowState): THREE.Group {
  const fw = 1.1,
    fh = 1.25,
    g = new THREE.Group();
  const lit = state === 'lit';
  g.add(k.mesh(box(fw + 0.16, fh + 0.16, 0.08), PALETTE.trim));
  const pane = lit
    ? k.mesh(box(fw, fh, 0.1), '#F2C266', { roughness: 0.6, emissive: '#F0B04A', emissiveIntensity: 1.6 })
    : k.mesh(box(fw, fh, 0.1), PALETTE.glass, { roughness: 0.15, metalness: 0.3 });
  g.add(at(pane, 0, 0, 0.01));
  g.add(at(k.mesh(box(0.05, fh, 0.12), PALETTE.trim), 0, 0, 0.02));
  g.add(at(k.mesh(box(fw, 0.05, 0.12), PALETTE.trim), 0, 0, 0.02));
  g.add(at(k.mesh(box(fw + 0.3, 0.07, 0.2), PALETTE.trim), 0, -fh / 2 - 0.08, 0.06));
  if (state === 'boarded') {
    for (const [y, rz] of [
      [0.3, 0.35],
      [-0.2, -0.3],
      [0.05, 0],
    ] as const)
      g.add(at(k.mesh(box(fw + 0.35, 0.16, 0.05), k.pick([PALETTE.wood, PALETTE.woodGrey, PALETTE.wood2])), 0, y, 0.09, 0, 0, rz));
  }
  if (state === 'broken') g.add(at(k.mesh(new THREE.ConeGeometry(0.25, 0.5, 3), '#1A2026'), 0.2, 0.25, 0.08, 0, Math.PI / 2, 0.4));
  return g;
}

function addGableRoof(k: BuildKit, g: THREE.Group, w: number, d: number, h: number, roof: string, wall: string, o: HouseOptions): void {
  const rise = o.roofRise ?? 1.6,
    ov = 0.4,
    half = d / 2 + ov,
    slope = Math.hypot(half, rise),
    ang = Math.atan2(rise, half),
    top = 0.4 + h;
  const lit = shade(roof, 0.06);
  if (o.ruined) {
    g.add(at(k.mesh(box(w * 0.55 + ov, 0.14, slope), roof), -w * 0.22, top + rise / 2, -half / 2, 0, -ang));
    g.add(at(k.mesh(box(w * 0.45, 0.14, slope), lit), -w * 0.27, top + rise / 2, half / 2, 0, ang));
    g.add(debris(k, w * 0.2, 0, 5, 1.2));
  } else {
    g.add(at(k.mesh(box(w + ov * 2, 0.14, slope), roof, { roughness: 0.85 }), 0, top + rise / 2, -half / 2, 0, -ang));
    g.add(at(k.mesh(box(w + ov * 2, 0.14, slope), lit, { roughness: 0.85 }), 0, top + rise / 2, half / 2, 0, ang));
  }
  const tri = new THREE.Shape();
  tri.moveTo(-d / 2, 0);
  tri.lineTo(d / 2, 0);
  tri.lineTo(0, rise);
  tri.closePath();
  for (const px of [w / 2 - 0.1, -w / 2])
    g.add(at(k.mesh(new THREE.ExtrudeGeometry(tri, { depth: 0.1, bevelEnabled: false }), wall), px, top, 0, Math.PI / 2));
  g.add(at(k.mesh(box(w + ov * 2, 0.12, 0.2), shade(roof, -0.08)), 0, top + rise + 0.02, 0));
  if (o.chimney !== false) g.add(at(k.mesh(box(0.6, 1.6, 0.6), '#7E5F4E'), w * 0.28, top + rise * 0.7, -d * 0.15));
}

export interface ShopOptions {
  w?: number;
  d?: number;
  h?: number;
  wall?: string;
  awning?: string;
  airCon?: boolean;
}

/** Flat-roof shop with parapet, big windows, blank sign board (no brands) and optional awning. */
export function shop(k: BuildKit, x: number, z: number, ry = 0, o: ShopOptions = {}): THREE.Group {
  const w = o.w ?? 9,
    d = o.d ?? 7,
    h = o.h ?? 4,
    wall = o.wall ?? PALETTE.concrete,
    g = new THREE.Group();
  g.add(at(k.mesh(box(w, h, d), wall), 0, h / 2, 0));
  g.add(at(k.mesh(box(w + 0.2, 0.5, d + 0.2), shade(wall, -0.08)), 0, h + 0.1, 0));
  const glass = { roughness: 0.15, metalness: 0.3 };
  for (let wx = -w / 2 + 1.2; wx <= w / 2 - 0.8; wx += 2)
    g.add(at(k.mesh(box(1.4, 2.2, 0.1), PALETTE.glass, glass), wx, 1.4, d / 2 + 0.03));
  for (let wz = -d / 2 + 1.2; wz <= d / 2 - 0.8; wz += 2)
    g.add(at(k.mesh(box(0.1, 1.6, 1.3), PALETTE.glass, glass), w / 2 + 0.03, 1.6, wz));
  if (o.awning) g.add(at(k.mesh(box(w * 0.8, 0.08, 1.6), o.awning), 0, 2.9, d / 2 + 0.75, 0, 0.25));
  g.add(at(k.mesh(box(w * 0.5, 0.6, 0.12), '#E9E3D3'), 0, h - 0.5, d / 2 + 0.07));
  if (o.airCon) g.add(at(k.mesh(box(1.2, 0.7, 0.9), '#B7B9B4', { metalness: 0.3 }), w * 0.25, h + 0.6, -d * 0.2));
  return solid(at(g, x, 0, z, ry), w / 2, d / 2);
}

/** Fences outline at night (B66). */
const RIM = { tag: 'rim' } as const;

/** Picket fence; `broken` drops roughly a third of the pickets. */
export function woodFence(k: BuildKit, x: number, z: number, len: number, ry = 0, broken = false): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i <= len; i += 2) g.add(at(k.mesh(box(0.12, 1.2, 0.12), PALETTE.woodD, RIM), -len / 2 + i, 0.6, 0));
  for (const y of [0.4, 0.9]) g.add(at(k.mesh(box(len, 0.1, 0.05), PALETTE.woodGrey, RIM), 0, y, 0));
  for (let i = 0.2; i < len; i += 0.22) {
    if (broken && k.rr(0, 1) <= 0.3) continue;
    g.add(at(k.mesh(box(0.14, k.rr(1.0, 1.15), 0.03), k.pick([PALETTE.woodGrey, '#9A8E7C', '#8A7F6E']), RIM), -len / 2 + i, 0.55, 0.04));
  }
  return solid(at(g, x, 0, z, ry), len / 2 + 0.06, 0.08);
}
