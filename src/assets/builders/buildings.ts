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
}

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

/** Picket fence; `broken` drops roughly a third of the pickets. */
export function woodFence(k: BuildKit, x: number, z: number, len: number, ry = 0, broken = false): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i <= len; i += 2) g.add(at(k.mesh(box(0.12, 1.2, 0.12), PALETTE.woodD), -len / 2 + i, 0.6, 0));
  for (const y of [0.4, 0.9]) g.add(at(k.mesh(box(len, 0.1, 0.05), PALETTE.woodGrey), 0, y, 0));
  for (let i = 0.2; i < len; i += 0.22) {
    if (broken && k.rr(0, 1) <= 0.3) continue;
    g.add(at(k.mesh(box(0.14, k.rr(1.0, 1.15), 0.03), k.pick([PALETTE.woodGrey, '#9A8E7C', '#8A7F6E'])), -len / 2 + i, 0.55, 0.04));
  }
  return solid(at(g, x, 0, z, ry), len / 2 + 0.06, 0.08);
}
