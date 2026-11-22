import * as THREE from 'three';
import { at, box, shade, solid, type BuildKit } from '../kit';
import { PALETTE } from '../palette';

/**
 * Pinewood Hollow's places (B31, GAME_PLAN §4.2): the gas stop, the clinic, the farm, the
 * campground, relay masts, substations and the town's water tower. Low-poly like everything else;
 * landmarks are tall enough to steer by from a few tiles away.
 */

const cyl = (r0: number, r1: number, h: number, seg = 8) => new THREE.CylinderGeometry(r0, r1, h, seg);

/** A gas stop's canopy over two pump islands (B31): pillars and islands block, the rest is open. */
export function gasCanopy(k: BuildKit, x: number, z: number, ry = 0): THREE.Group {
  const g = new THREE.Group();
  const w = 10,
    d = 7,
    h = 4.6;
  g.add(at(k.mesh(box(w, 0.6, d), '#E9E3D3'), 0, h, 0));
  g.add(at(k.mesh(box(w + 0.1, 0.22, d + 0.1), PALETTE.orange), 0, h - 0.2, 0));
  const pillars: [number, number][] = [
    [-w / 2 + 1.2, -d / 2 + 1.4],
    [w / 2 - 1.2, -d / 2 + 1.4],
    [-w / 2 + 1.2, d / 2 - 1.4],
    [w / 2 - 1.2, d / 2 - 1.4],
  ];
  for (const [px, pz] of pillars) g.add(at(k.mesh(box(0.35, h, 0.35), PALETTE.concrete), px, h / 2, pz));
  for (const iz of [-1.4, 1.4]) {
    g.add(at(k.mesh(box(4.2, 0.2, 1.0), PALETTE.concrete2), 0, 0.1, iz));
    for (const ix of [-1.1, 1.1]) {
      g.add(at(k.mesh(box(0.7, 1.5, 0.5), '#D9D4C7'), ix, 0.95, iz));
      g.add(at(k.mesh(box(0.5, 0.35, 0.04), PALETTE.glass), ix, 1.3, iz + 0.27));
      g.add(at(k.mesh(box(0.72, 0.12, 0.52), PALETTE.orange), ix, 1.72, iz));
    }
    solid(g, 2.1, 0.5, 0, iz);
  }
  for (const [px, pz] of pillars) solid(g, 0.2, 0.2, px, pz);
  return at(g, x, 0, z, ry);
}

/** A tall roadside sign on a pole (B31 landmark): a blank board, no brands. */
export function roadSign(k: BuildKit, x: number, z: number, ry = 0, color: string = PALETTE.orange): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(cyl(0.18, 0.22, 9, 6), PALETTE.steel, { metalness: 0.5 }), 0, 4.5, 0));
  g.add(at(k.mesh(box(3.2, 2.2, 0.35), color), 0, 9.6, 0));
  g.add(at(k.mesh(box(2.6, 0.5, 0.37), '#F3EEE2'), 0, 9.3, 0));
  return solid(at(g, x, 0, z, ry), 0.25, 0.25);
}

export interface ClinicOptions {
  w?: number;
  d?: number;
}

/** The clinic (B31): a two-storey white block with a red cross, a flat roof and an entrance canopy. */
export function clinic(k: BuildKit, x: number, z: number, ry = 0, o: ClinicOptions = {}): THREE.Group {
  const w = o.w ?? 14,
    d = o.d ?? 10,
    h = 6.4,
    wall = '#E7E3DA',
    g = new THREE.Group();
  g.add(at(k.mesh(box(w, h, d), wall), 0, h / 2, 0));
  g.add(at(k.mesh(box(w + 0.3, 0.4, d + 0.3), shade(wall, -0.12)), 0, h + 0.1, 0));
  g.add(at(k.mesh(box(w, 0.18, 0.05), '#B9473E'), 0, 3.2, d / 2 + 0.03));
  const glass = { roughness: 0.2, metalness: 0.3 };
  for (const y of [1.6, 4.6])
    for (let wx = -w / 2 + 1.4; wx <= w / 2 - 1; wx += 2.4)
      if (y > 3 || Math.abs(wx) > 1.6) g.add(at(k.mesh(box(1.4, 1.3, 0.08), PALETTE.glass, glass), wx, y, d / 2 + 0.03));
  // The red cross, and the entrance under a canopy.
  g.add(at(k.mesh(box(2.2, 2.2, 0.1), '#F5F2EA'), w / 2 - 2.2, h - 1.4, d / 2 + 0.06));
  g.add(at(k.mesh(box(1.6, 0.5, 0.12), '#C23B32'), w / 2 - 2.2, h - 1.4, d / 2 + 0.08));
  g.add(at(k.mesh(box(0.5, 1.6, 0.12), '#C23B32'), w / 2 - 2.2, h - 1.4, d / 2 + 0.08));
  g.add(at(k.mesh(box(2.4, 2.3, 0.1), PALETTE.glass, glass), 0, 1.15, d / 2 + 0.04));
  g.add(at(k.mesh(box(4, 0.2, 2.4), shade(wall, -0.05)), 0, 2.7, d / 2 + 1.2));
  for (const px of [-1.8, 1.8]) g.add(at(k.mesh(box(0.18, 2.6, 0.18), PALETTE.concreteD), px, 1.3, d / 2 + 2.3));
  g.add(at(k.mesh(box(1.4, 0.8, 1.1), '#B7B9B4', { metalness: 0.3 }), -w * 0.25, h + 0.7, -d * 0.2));
  solid(g, w / 2, d / 2);
  for (const px of [-1.8, 1.8]) solid(g, 0.15, 0.15, px, d / 2 + 2.3);
  return at(g, x, 0, z, ry);
}

export interface BarnOptions {
  w?: number;
  d?: number;
  wall?: string;
}

/** A barn (B31, mockup 05's Hale Farm): red board walls under a two-pitch gambrel roof, big doors in front. */
export function barn(k: BuildKit, x: number, z: number, ry = 0, o: BarnOptions = {}): THREE.Group {
  const w = o.w ?? 10,
    d = o.d ?? 8,
    h = 3.6,
    wall = o.wall ?? '#8E3B2E',
    g = new THREE.Group();
  g.add(at(k.mesh(box(w, h, d), wall), 0, h / 2, 0));
  // Gambrel ends, then the two roof pitches each side.
  const end = new THREE.Shape([
    new THREE.Vector2(-w / 2, 0),
    new THREE.Vector2(w / 2, 0),
    new THREE.Vector2(w * 0.32, 1.6),
    new THREE.Vector2(0, 2.6),
    new THREE.Vector2(-w * 0.32, 1.6),
  ]);
  for (const pz of [d / 2 - 0.05, -d / 2 - 0.05])
    g.add(at(k.mesh(new THREE.ExtrudeGeometry(end, { depth: 0.1, bevelEnabled: false }), wall), 0, h, pz));
  const roof = PALETTE.roofGrey;
  const lower = Math.hypot(w * 0.18, 1.6),
    upper = Math.hypot(w * 0.32, 1.0);
  for (const s of [-1, 1]) {
    g.add(at(k.mesh(box(lower + 0.1, 0.12, d + 0.4), roof), s * w * 0.41, h + 0.8, 0, 0, 0, s * -Math.atan2(1.6, w * 0.18)));
    g.add(at(k.mesh(box(upper + 0.1, 0.12, d + 0.4), roof), s * w * 0.16, h + 2.1, 0, 0, 0, s * -Math.atan2(1.0, w * 0.32)));
  }
  g.add(at(k.mesh(box(3.2, 3.0, 0.1), shade(wall, -0.12)), 0, 1.5, d / 2 + 0.04));
  for (const r of [0.8, -0.8]) g.add(at(k.mesh(box(0.12, 3.6, 0.04), PALETTE.trim), 0, 1.5, d / 2 + 0.1, 0, 0, r));
  g.add(at(k.mesh(box(1.1, 1.1, 0.1), PALETTE.trim), 0, h + 1.2, d / 2 + 0.06));
  return solid(at(g, x, 0, z, ry), w / 2, d / 2);
}

/** A round hay bale on its side. */
export function hayBale(k: BuildKit, x: number, z: number, ry = 0): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(cyl(0.7, 0.7, 1.2, 10).rotateZ(Math.PI / 2), '#CDB26A', { roughness: 1 }), 0, 0.7, 0));
  return solid(at(g, x, 0, z, ry), 0.6, 0.7);
}

/** A ridge tent (B31 campground): two canvas slopes over a ground sheet. */
export function tent(k: BuildKit, x: number, z: number, ry = 0, color = '#5E7F48'): THREE.Group {
  const g = new THREE.Group();
  const tri = new THREE.Shape([new THREE.Vector2(-1.1, 0), new THREE.Vector2(1.1, 0), new THREE.Vector2(0, 1.3)]);
  g.add(at(k.mesh(new THREE.ExtrudeGeometry(tri, { depth: 2.4, bevelEnabled: false }), color, { roughness: 1 }), 0, 0, -1.2));
  g.add(at(k.mesh(box(0.7, 1.0, 0.04), shade(color, -0.15)), 0, 0.5, 1.22));
  return solid(at(g, x, 0, z, ry), 1.1, 1.2);
}

/** A picnic table with its benches. */
export function picnicTable(k: BuildKit, x: number, z: number, ry = 0): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(box(1.9, 0.07, 0.8), PALETTE.wood), 0, 0.76, 0));
  for (const s of [-1, 1]) {
    g.add(at(k.mesh(box(1.9, 0.06, 0.28), PALETTE.wood2), 0, 0.45, s * 0.65));
    g.add(at(k.mesh(box(0.08, 0.9, 1.6), PALETTE.woodD), s * 0.75, 0.4, 0, 0, 0, 0));
  }
  return solid(at(g, x, 0, z, ry), 0.95, 0.8);
}

/** A ring of stones round a cold fire. */
export function firePit(k: BuildKit, x: number, z: number): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    g.add(at(k.mesh(new THREE.DodecahedronGeometry(0.2, 0), PALETTE.rock), Math.cos(a) * 0.6, 0.12, Math.sin(a) * 0.6, a));
  }
  for (const a of [0.4, 1.9]) g.add(at(k.mesh(cyl(0.07, 0.07, 0.8, 5), '#3B2E24'), 0, 0.12, 0, a, Math.PI / 2));
  return at(g, x, 0, z);
}

/** How tall a relay mast is (its light sits on top). */
const MAST_HEIGHT = 22;

/**
 * A relay mast (B31; the campaign's objectives, GAME_PLAN §15): a tapering steel lattice, a
 * platform, dishes and a red light on top that the map steers by. Four legs and a few braces keep
 * it cheap; it's seen from tiles away.
 */
export function relayMast(k: BuildKit, x: number, z: number, ry = 0): THREE.Group {
  const g = new THREE.Group();
  const h = MAST_HEIGHT,
    base = 1.5,
    top = 0.35;
  const steel = '#9AA0A3';
  for (const [sx, sz] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ] as const) {
    const leg = at(k.mesh(box(0.14, h, 0.14), steel, { metalness: 0.5 }), (sx * (base + top)) / 2, h / 2, (sz * (base + top)) / 2);
    leg.rotation.set(sz * Math.atan2(base - top, h), 0, -sx * Math.atan2(base - top, h));
    g.add(leg);
  }
  for (let i = 1; i < 6; i++) {
    const y = (h * i) / 6,
      half = base - ((base - top) * i) / 6;
    for (const [rot, ox, oz] of [
      [0, 0, half],
      [0, 0, -half],
      [Math.PI / 2, half, 0],
      [Math.PI / 2, -half, 0],
    ] as const)
      g.add(at(k.mesh(box(half * 2, 0.08, 0.08), steel), ox, y, oz, rot));
  }
  g.add(at(k.mesh(box(1.6, 0.12, 1.6), PALETTE.steel), 0, h - 2, 0));
  for (const a of [0.4, 2.6])
    g.add(at(k.mesh(cyl(0.55, 0.3, 0.25, 10).rotateX(Math.PI / 2), '#DCDAD3'), Math.sin(a) * 0.5, h - 3, Math.cos(a) * 0.5, a));
  g.add(at(k.mesh(cyl(0.04, 0.04, 3, 4), steel), 0, h + 1.5, 0));
  g.add(at(k.mesh(new THREE.SphereGeometry(0.22, 6, 4), '#FF4A3A', { emissive: '#FF2A1A', emissiveIntensity: 2 }), 0, h + 3, 0));
  // A hut at its foot holds the relay.
  g.add(at(k.mesh(box(2.2, 2.2, 1.8), PALETTE.concrete2), 2.6, 1.1, 0));
  g.add(at(k.mesh(box(0.8, 1.7, 0.06), PALETTE.steel), 2.6, 0.85, 0.93));
  solid(g, base, base);
  solid(g, 1.1, 0.9, 2.6, 0);
  return at(g, x, 0, z, ry);
}

/** A substation transformer (B31): a ribbed tank on a plinth with three insulators. */
export function transformer(k: BuildKit, x: number, z: number, ry = 0): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(box(2.6, 0.3, 1.8), PALETTE.concreteD), 0, 0.15, 0));
  g.add(at(k.mesh(box(2.0, 1.9, 1.3), '#7F8A7E', { metalness: 0.3 }), 0, 1.25, 0));
  for (let i = -2; i <= 2; i++) g.add(at(k.mesh(box(0.06, 1.5, 1.6), '#6D776B'), i * 0.4, 1.2, 0));
  for (const ix of [-0.6, 0, 0.6]) g.add(at(k.mesh(cyl(0.08, 0.12, 0.8, 6), '#A9B4AE', { roughness: 0.4 }), ix, 2.6, 0));
  return solid(at(g, x, 0, z, ry), 1.3, 0.9);
}

/** The town's water tower (B31 landmark): a tank on four legs, seen from far off. */
export function waterTower(k: BuildKit, x: number, z: number): THREE.Group {
  const g = new THREE.Group();
  const h = 13;
  for (const [sx, sz] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ] as const)
    g.add(at(k.mesh(box(0.22, h, 0.22), PALETTE.steel), sx * 1.8, h / 2, sz * 1.8));
  for (const y of [4, 8.5]) for (const r of [0, Math.PI / 2]) g.add(at(k.mesh(box(3.8, 0.1, 0.1), PALETTE.steel), 0, y, 0, r));
  g.add(at(k.mesh(cyl(3, 3, 4, 12), '#B9B4A8', { metalness: 0.2 }), 0, h + 2, 0));
  g.add(at(k.mesh(new THREE.ConeGeometry(3.2, 1.6, 12), '#8B8C88'), 0, h + 4.8, 0));
  g.add(at(k.mesh(cyl(3.05, 3.05, 0.5, 12), '#A94A3A'), 0, h + 2.4, 0));
  for (const [sx, sz] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ] as const)
    solid(g, 0.2, 0.2, sx * 1.8, sz * 1.8);
  return at(g, x, 0, z);
}
