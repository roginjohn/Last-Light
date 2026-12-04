import * as THREE from 'three';
import { at, box, shade, type BuildKit, type MatOptions } from '../kit';
import { PALETTE } from '../palette';

/**
 * Base levels' models (B51): the safehouse as it grows (a cabin; a porch and a lean-to; shutters and
 * a stovepipe; metal cladding and a solar panel; a second floor and a roof radio mast), and the new
 * pieces (the bunkhouse, the watchtower, the med station and the decor). They load with the levels
 * chunk after startup.
 */

const cyl = (r0: number, r1: number, h: number, seg = 8) => new THREE.CylinderGeometry(r0, r1, h, seg);
const steel: MatOptions = { metalness: 0.5, roughness: 0.5 };
const CLAD = '#7D8580';

/** A gable roof `w` wide (along x) over a `d` deep box, its ridge `h` above the eaves, at height `y`. */
function gable(k: BuildKit, w: number, d: number, h: number, y: number, color: string): THREE.Group {
  const g = new THREE.Group();
  const slope = Math.hypot(d / 2, h),
    tilt = Math.atan2(h, d / 2);
  for (const s of [-1, 1]) g.add(at(k.mesh(box(w + 0.3, 0.08, slope + 0.2), color), 0, y + h / 2, (s * d) / 4, 0, s * tilt));
  const tri = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, h)]);
  for (const s of [-1, 1])
    g.add(at(k.mesh(new THREE.ShapeGeometry(tri), shade(color, 0.1), { doubleSide: true }), (s * w) / 2, y, 0, Math.PI / 2));
  return g;
}

/** A window: a dark pane in a pale frame on the +z face; shuttered from level 3. */
function pane(k: BuildKit, x: number, y: number, z: number, shutters: boolean): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(box(0.7, 0.6, 0.04), PALETTE.trim), 0, 0, 0));
  g.add(at(k.mesh(box(0.58, 0.48, 0.05), PALETTE.glass, { emissive: '#ffcf7a', emissiveIntensity: 0.25 }), 0, 0, 0.01));
  if (shutters) for (const s of [-1, 1]) g.add(at(k.mesh(box(0.3, 0.64, 0.05), '#4F6A55'), s * 0.52, 0, 0.02));
  return at(g, x, y, z);
}

/**
 * The safehouse at home (B51), `w` × `d` metres, its door on the +z side. Each level adds to it:
 * 1 the cabin; 2 a porch and a lean-to with firewood; 3 shutters and a stovepipe; 4 metal cladding,
 * a tin roof and a solar panel; 5 a second floor with a ladder and a radio mast on the roof.
 */
export function safehouse(k: BuildKit, level: number, w: number, d: number): THREE.Group {
  const g = new THREE.Group();
  const H = 2.3;
  const clad = level >= 4;
  // Walls: logs at levels 1–3, steel sheet over the lower half from level 4.
  g.add(at(k.mesh(box(w, H, d), PALETTE.wood2), 0, H / 2, 0));
  for (let y = 0.25; y < H; y += 0.42) g.add(at(k.mesh(box(w + 0.06, 0.1, d + 0.06), PALETTE.woodD), 0, y, 0));
  if (clad) g.add(at(k.mesh(box(w + 0.1, 1.1, d + 0.1), CLAD, steel), 0, 0.55, 0));
  // The door, a step and a lamp by it.
  g.add(at(k.mesh(box(0.85, 1.85, 0.06), clad ? '#4E5552' : PALETTE.woodD), 0, 0.93, d / 2 + 0.03));
  g.add(at(k.mesh(box(0.06, 0.06, 0.06), '#C9A14A', steel), 0.3, 0.95, d / 2 + 0.08));
  g.add(at(k.mesh(box(1.2, 0.12, 0.4), PALETTE.concreteD), 0, 0.06, d / 2 + 0.2));
  g.add(at(k.mesh(box(0.14, 0.14, 0.14), PALETTE.lamp, { emissive: PALETTE.lamp, emissiveIntensity: 1.2 }), -0.6, 2.0, d / 2 + 0.1));
  g.add(pane(k, -w / 2 + 0.75, 1.35, d / 2 + 0.03, level >= 3));
  g.add(pane(k, w / 2 - 0.75, 1.35, d / 2 + 0.03, level >= 3));
  // The roof: shingles, then tin.
  g.add(gable(k, w, d, 1.0, H, clad ? PALETTE.roofGrey : PALETTE.roof));
  // A chimney (a stovepipe from level 3).
  if (level >= 3) g.add(at(k.mesh(cyl(0.1, 0.1, 1.4), PALETTE.steel, steel), w / 2 - 0.6, H + 1.2, -d / 4));
  else g.add(at(k.mesh(box(0.4, 1.2, 0.4), PALETTE.rock), w / 2 - 0.6, H + 0.8, -d / 4));
  if (level >= 2) porch(k, g, w, d, level);
  if (level >= 4) {
    const solar = new THREE.Group();
    solar.add(k.mesh(box(1.4, 0.05, 0.9), '#22324A', { metalness: 0.4, roughness: 0.3 }));
    solar.add(at(k.mesh(box(1.45, 0.03, 0.95), '#B8BCC0', steel), 0, -0.03, 0));
    g.add(at(solar, -w / 4, H + 0.6, d / 4 + 0.05, 0, Math.atan2(1, d / 2)));
  }
  if (level >= 5) upstairs(k, g, w, d, H + 0.05);
  g.name = `safehouse:${level}`;
  return g;
}

/** Level 2: a deck and posts with an awning over the door, and a lean-to of firewood on the west end. */
function porch(k: BuildKit, g: THREE.Group, w: number, d: number, level: number): void {
  const deck = level >= 4 ? PALETTE.concrete2 : PALETTE.wood;
  g.add(at(k.mesh(box(w * 0.7, 0.1, 0.6), deck), 0, 0.05, d / 2 + 0.3));
  for (const s of [-1, 1]) g.add(at(k.mesh(box(0.1, 2.1, 0.1), PALETTE.woodD), s * w * 0.33, 1.05, d / 2 + 0.55));
  g.add(at(k.mesh(box(w * 0.72, 0.06, 0.8), level >= 4 ? PALETTE.roofGrey : PALETTE.roofRust), 0, 2.15, d / 2 + 0.35, 0, 0.18));
  const lean = new THREE.Group();
  lean.add(at(k.mesh(box(0.9, 0.06, d), PALETTE.roofRust), 0, 1.7, 0, 0, 0, -0.3));
  for (const z of [-d / 2 + 0.1, d / 2 - 0.1]) lean.add(at(k.mesh(box(0.08, 1.4, 0.08), PALETTE.woodD), -0.4, 0.7, z));
  for (let i = 0; i < 6; i++)
    lean.add(
      at(
        k.mesh(cyl(0.09, 0.09, d * 0.7, 6).rotateX(Math.PI / 2), shade(PALETTE.bark, (i % 3) * 0.04)),
        -0.2 + (i % 3) * 0.18 - 0.1,
        0.1 + Math.floor(i / 3) * 0.17,
        0,
      ),
    );
  g.add(at(lean, -w / 2 - 0.45, 0, 0));
}

/** Level 5: a smaller room on top with its own roof, a ladder up the east end, and the radio mast with a blinking light. */
function upstairs(k: BuildKit, g: THREE.Group, w: number, d: number, y: number): void {
  const up = new THREE.Group();
  const uw = w * 0.6,
    uh = 1.8;
  up.add(at(k.mesh(box(uw, uh, d * 0.8), PALETTE.sidingB), 0, uh / 2, 0));
  up.add(at(k.mesh(box(uw + 0.3, 0.12, d + 0.2), PALETTE.concreteD), 0, 0, 0));
  up.add(pane(k, 0, 1.0, d * 0.4 + 0.03, true));
  up.add(gable(k, uw, d * 0.8, 0.7, uh, PALETTE.roofGrey));
  // The mast: a lattice of three poles to a whip, guy wires, a red light on top.
  const mast = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    mast.add(at(k.mesh(cyl(0.03, 0.03, 5, 4), '#B9BDC0', steel), Math.cos(a) * 0.12, 2.5, Math.sin(a) * 0.12));
  }
  for (let yy = 0.6; yy < 5; yy += 0.8) mast.add(at(k.mesh(cyl(0.16, 0.16, 0.03, 3), '#B9BDC0', steel), 0, yy, 0));
  mast.add(at(k.mesh(cyl(0.015, 0.015, 2, 4), '#B9BDC0', steel), 0, 6, 0));
  const light = k.mesh(new THREE.SphereGeometry(0.09, 8, 6), '#FF3A2A', { emissive: '#FF3A2A', emissiveIntensity: 2 });
  light.name = 'mast-light';
  mast.add(at(light, 0, 7.05, 0));
  for (const s of [-1, 1]) mast.add(at(k.mesh(cyl(0.006, 0.006, 4.4, 3), PALETTE.wire), s * 0.9, 2.1, 0, 0, 0, s * 0.42));
  up.add(at(mast, -uw / 4, uh + 0.3, 0));
  g.add(at(up, -w * 0.15, y, 0));
  // The ladder up the east end.
  const ladder = new THREE.Group();
  for (const s of [-1, 1]) ladder.add(at(k.mesh(box(0.05, 3.2, 0.05), PALETTE.woodD), 0, 1.6, s * 0.22));
  for (let yy = 0.3; yy < 3.2; yy += 0.35) ladder.add(at(k.mesh(box(0.04, 0.04, 0.46), PALETTE.wood), 0, yy, 0));
  g.add(at(ladder, w / 2 + 0.08, 0, d / 4, 0, 0, 0.08));
}

/** A bunkhouse (B51): a small timber hut with a tin roof, a door and a window, a stovepipe; two bunks inside. */
export function bunkhouse(k: BuildKit, depth = 2): THREE.Group {
  const g = new THREE.Group();
  const d = depth * 0.9,
    h = 2.0;
  g.add(at(k.mesh(box(1.9, h, d), PALETTE.sidingA), 0, h / 2, 0));
  for (let y = 0.3; y < h; y += 0.4) g.add(at(k.mesh(box(1.94, 0.05, d + 0.04), shade(PALETTE.sidingA, -0.1)), 0, y, 0));
  g.add(at(k.mesh(box(0.7, 1.6, 0.05), PALETTE.woodD), -0.45, 0.8, d / 2 + 0.02));
  g.add(pane(k, 0.45, 1.3, d / 2 + 0.02, false));
  g.add(gable(k, 1.9, d, 0.6, h, PALETTE.roofRust));
  g.add(at(k.mesh(cyl(0.06, 0.06, 0.8), PALETTE.steel, steel), 0.6, h + 0.6, -d / 4));
  g.name = 'bunkhouse';
  return g;
}

/** A watchtower (B51): four legs braced to a platform at 3.4 m with a rail and a roof, a ladder, a lamp. */
export function watchtower(k: BuildKit, depth = 2): THREE.Group {
  const g = new THREE.Group();
  const s = Math.min(1.8, depth * 0.9) / 2,
    top = 3.4;
  for (const x of [-s, s]) for (const z of [-s, s]) g.add(at(k.mesh(box(0.14, top + 1.6, 0.14), PALETTE.woodD), x, (top + 1.6) / 2, z));
  for (const z of [-s, s]) g.add(at(k.mesh(box(0.08, 2 * s * 1.5, 0.08), PALETTE.wood2), 0, top / 2, z, 0, 0, Math.PI / 4));
  for (const x of [-s, s]) g.add(at(k.mesh(box(0.08, 2 * s * 1.5, 0.08), PALETTE.wood2), x, top / 2, 0, 0, Math.PI / 4));
  g.add(at(k.mesh(box(2 * s + 0.3, 0.12, 2 * s + 0.3), PALETTE.wood), 0, top, 0));
  for (const z of [-s, s]) g.add(at(k.mesh(box(2 * s + 0.2, 0.08, 0.06), PALETTE.wood2), 0, top + 0.9, z));
  for (const x of [-s, s]) g.add(at(k.mesh(box(0.06, 0.08, 2 * s + 0.2), PALETTE.wood2), x, top + 0.9, 0));
  g.add(at(k.mesh(new THREE.ConeGeometry(s * 1.7, 0.8, 4), PALETTE.roofRust), 0, top + 2.0, 0, Math.PI / 4));
  for (let y = 0.3; y < top; y += 0.4) g.add(at(k.mesh(box(0.5, 0.04, 0.04), PALETTE.wood), 0, y, s + 0.08));
  g.add(at(k.mesh(box(0.14, 0.14, 0.14), PALETTE.lamp, { emissive: PALETTE.lamp, emissiveIntensity: 1.2 }), s, top + 1.4, s));
  g.name = 'watchtower';
  return g;
}

/** A med station (B51): a cot with a pillow and blanket, and a white supply cabinet with a red cross. */
export function medStation(k: BuildKit, depth = 1): THREE.Group {
  const g = new THREE.Group();
  const d = depth * 0.8;
  for (const x of [-0.85, 0.15])
    for (const z of [-d / 2 + 0.05, d / 2 - 0.05]) g.add(at(k.mesh(box(0.05, 0.45, 0.05), PALETTE.steel, steel), x, 0.22, z));
  g.add(at(k.mesh(box(1.1, 0.08, d), '#6F7B4A'), -0.35, 0.47, 0));
  g.add(at(k.mesh(box(0.7, 0.05, d * 0.95), '#C8D0D4'), -0.2, 0.53, 0));
  g.add(at(k.mesh(box(0.25, 0.08, d * 0.6), PALETTE.trim), -0.75, 0.55, 0));
  g.add(at(k.mesh(box(0.55, 1.3, d * 0.8), '#E8E6E0'), 0.62, 0.65, 0));
  for (const [w, h] of [
    [0.3, 0.08],
    [0.08, 0.3],
  ] as const)
    g.add(at(k.mesh(box(w, h, 0.02), '#C8352A'), 0.62, 0.95, (d * 0.8) / 2 + 0.01));
  g.name = 'med';
  return g;
}

type Add = (geo: THREE.BufferGeometry, color: string, x: number, y: number, z: number, o?: MatOptions) => void;

const DECOR: Record<string, (add: Add, g: THREE.Group, k: BuildKit, depth: number) => void> = {
  bench: (add) => {
    add(box(1.6, 0.06, 0.4), PALETTE.wood, 0, 0.45, 0);
    add(box(1.6, 0.3, 0.05), PALETTE.wood2, 0, 0.7, -0.2);
    for (const x of [-0.7, 0.7]) add(box(0.08, 0.45, 0.4), PALETTE.woodD, x, 0.22, 0);
  },
  planter: (add) => {
    add(box(1.4, 0.45, 0.6), PALETTE.wood2, 0, 0.22, 0);
    add(box(1.3, 0.05, 0.5), PALETTE.dirt, 0, 0.46, 0);
    for (let i = 0; i < 5; i++)
      add(new THREE.IcosahedronGeometry(0.16, 0), i % 2 ? '#C8A43A' : '#6F8E45', -0.5 + i * 0.25, 0.58, (i % 2) * 0.1 - 0.05);
  },
  flag: (add, g, k) => {
    add(cyl(0.04, 0.05, 4.2), '#B9BDC0', 0, 2.1, 0, steel);
    g.add(at(k.mesh(box(0.9, 0.55, 0.02), '#2F5E8A', { doubleSide: true }), 0.47, 3.8, 0));
    add(box(0.5, 0.15, 0.5), PALETTE.concreteD, 0, 0.07, 0);
  },
  'picnic-table': (add, _g, _k, depth) => {
    add(box(1.8, 0.07, 0.8), PALETTE.wood, 0, 0.76, 0);
    for (const s of [-1, 1]) {
      add(box(1.8, 0.06, 0.28), PALETTE.wood2, 0, 0.45, s * Math.min(0.65, depth * 0.33));
      add(box(0.08, 0.76, 0.08), PALETTE.woodD, s * 0.75, 0.38, 0);
    }
  },
  'string-lights': (add) => {
    for (const x of [-0.9, 0.9]) add(cyl(0.04, 0.05, 2.4, 6), PALETTE.pole, x, 1.2, 0);
    for (let i = 0; i <= 8; i++) {
      const u = i / 8,
        x = -0.9 + u * 1.8,
        y = 2.3 - Math.sin(u * Math.PI) * 0.35;
      const c = i % 2 ? '#FFD27A' : '#FFB36A';
      add(new THREE.SphereGeometry(0.05, 6, 4), c, x, y - 0.06, 0, { emissive: c, emissiveIntensity: 1.5 });
      if (i < 8) add(box(0.23, 0.01, 0.01), PALETTE.wire, x + 0.11, y - Math.cos(u * Math.PI) * 0.04, 0);
    }
  },
  chimes: (add) => {
    add(cyl(0.04, 0.05, 2, 6), PALETTE.pole, 0, 1, 0);
    add(box(0.6, 0.05, 0.05), PALETTE.woodD, 0.25, 1.95, 0);
    add(cyl(0.12, 0.12, 0.03, 10), PALETTE.wood, 0.45, 1.8, 0);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      add(
        cyl(0.015, 0.015, 0.3 + (i % 3) * 0.08, 5),
        '#C9CDD0',
        0.45 + Math.cos(a) * 0.09,
        1.55 - (i % 3) * 0.04,
        Math.sin(a) * 0.09,
        steel,
      );
    }
  },
};

/** Decor (B51): a bench, a planter, a flagpole, a picnic table, string lights (they glow) and wind chimes. */
export function decor(k: BuildKit, model: string, depth = 1): THREE.Group {
  const g = new THREE.Group();
  const add: Add = (geo, color, x, y, z, o = {}) => void g.add(at(k.mesh(geo, color, o), x, y, z));
  (DECOR[model] ?? DECOR.bench)?.(add, g, k, depth);
  g.name = `decor:${model}`;
  return g;
}
