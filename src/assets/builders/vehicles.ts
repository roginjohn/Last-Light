import * as THREE from 'three';
import { PALETTE } from '../palette';
import { at, box, rbox, type BuildKit } from '../kit';

/**
 * Vehicles on the Garage lift (B34, mockup 25), built along +x around the origin. Each part slot is
 * drawn only when a part fills it, so the lift shows how far a build has got.
 */

/** Which slots are filled (by slot id). */
export type FilledSlots = ReadonlySet<string>;

const CYL = (r: number, h: number, seg = 12) => new THREE.CylinderGeometry(r, r, h, seg);

type Paint = { roughness: number; metalness: number };
const BODY: Paint = { roughness: 0.6, metalness: 0.2 };

/** The hood: shut over an engine, or propped open on an empty bay. */
function front(k: BuildKit, g: THREE.Group, filled: FilledSlots, paint: string, W: number): void {
  const hood = k.mesh(box(1.25, 0.08, W - 0.1), paint, BODY);
  if (filled.has('engine')) {
    g.add(at(hood, 2.0, 1.12, 0));
    g.add(at(k.mesh(box(1.2, 0.5, W - 0.12), paint, BODY), 2.0, 0.86, 0));
    g.add(at(k.mesh(box(0.7, 0.4, 0.9), '#5b5f63', { metalness: 0.5 }), 2.0, 1.0, 0));
  } else {
    g.add(at(hood, 1.55, 1.6, 0, 0, 0, 1.1));
    g.add(at(k.mesh(box(1.2, 0.3, W - 0.12), PALETTE.steel), 2.0, 0.7, 0));
  }
}

/** The bed: walls, a floor and a roof rack with a cargo bed fitted, else bare rails. */
function back(k: BuildKit, g: THREE.Group, filled: FilledSlots, paint: string, W: number): void {
  if (!filled.has('bed')) {
    for (const z of [-0.45, 0.45]) g.add(at(k.mesh(box(2.1, 0.1, 0.1), PALETTE.rust), -1.35, 0.6, z));
    return;
  }
  g.add(at(k.mesh(box(2.1, 0.08, W - 0.1), PALETTE.woodD), -1.35, 0.78, 0));
  for (const z of [-W / 2 + 0.05, W / 2 - 0.05]) g.add(at(k.mesh(box(2.1, 0.45, 0.08), paint, BODY), -1.35, 1.0, z));
  g.add(at(k.mesh(box(0.08, 0.45, W - 0.1), paint, BODY), -2.38, 1.0, 0));
  g.add(at(k.mesh(box(1.2, 0.05, 1.5), PALETTE.steel), 0.4, 1.92, 0));
}

/** The smaller parts: seat, tank, battery, ram bar, armor and the light bar. */
function extras(k: BuildKit, g: THREE.Group, filled: FilledSlots, W: number): void {
  if (filled.has('seat')) g.add(at(k.mesh(box(0.5, 0.45, W - 0.4), '#7a4a3a'), 0.15, 1.25, 0));
  if (filled.has('tank')) g.add(at(k.mesh(CYL(0.25, 0.9), PALETTE.steel), -0.7, 0.48, 0.62, Math.PI / 2, 0, Math.PI / 2));
  if (filled.has('battery')) g.add(at(k.mesh(box(0.3, 0.22, 0.2), '#2a2c2e'), 2.35, 1.0, -0.6));
  if (filled.has('ram')) {
    g.add(at(k.mesh(box(0.1, 0.5, W + 0.1), PALETTE.steel), 2.75, 0.75, 0));
    for (const z of [-0.6, 0, 0.6]) g.add(at(k.mesh(box(0.25, 0.08, 0.08), PALETTE.steel), 2.68, 0.95, z));
  }
  if (filled.has('armor'))
    for (const z of [-W / 2 - 0.03, W / 2 + 0.03]) g.add(at(k.mesh(box(1.4, 0.6, 0.05), PALETTE.rust, { metalness: 0.4 }), 0.55, 1.05, z));
  if (filled.has('lights'))
    g.add(at(k.mesh(box(0.12, 0.1, 1.1), PALETTE.lamp, { emissive: '#ffd27a', emissiveIntensity: 0.5 }), 0.95, 1.95, 0));
}

/** A pickup (B34): `paint` for the body; a stripped donor shows bare hubs and a rusted frame. */
export function pickupTruck(k: BuildKit, filled: FilledSlots, paint = '#3F5B52'): THREE.Group {
  const g = new THREE.Group();
  const W = 1.9;
  // The frame and cab are always there: that's the donor.
  g.add(at(k.mesh(box(4.8, 0.18, 1.2), PALETTE.steel), 0, 0.42, 0));
  g.add(at(k.mesh(rbox(1.7, 0.75, W, 0.08, 1), paint, BODY), 0.55, 0.98, 0));
  g.add(at(k.mesh(rbox(1.5, 0.55, W - 0.1, 0.08, 1), paint, BODY), 0.4, 1.6, 0));
  g.add(at(k.mesh(box(0.08, 0.44, W - 0.3), PALETTE.glass, { roughness: 0.25 }), 1.16, 1.6, 0, 0, 0, -0.35));
  front(k, g, filled, paint, W);
  back(k, g, filled, paint, W);
  extras(k, g, filled, W);
  // Wheels, or the bare hubs it's sitting on.
  for (const x of [-1.5, 1.75])
    for (const z of [-W / 2, W / 2]) {
      if (filled.has('wheels')) g.add(at(k.mesh(CYL(0.42, 0.32, 14), PALETTE.tire), x, 0.42, z, Math.PI / 2));
      else g.add(at(k.mesh(CYL(0.18, 0.2, 8), PALETTE.rust), x, 0.32, z, Math.PI / 2));
    }
  g.name = 'pickup';
  return g;
}

/** A bicycle (B34): the frame, then wheels, chain and pedals, a saddle and a rack as they're fitted. */
export function bicycle(k: BuildKit, filled: FilledSlots): THREE.Group {
  const g = new THREE.Group();
  const tube = (len: number, x: number, y: number, rz: number) =>
    g.add(at(k.mesh(box(len, 0.05, 0.05), PALETTE.orange), x, y, 0, 0, 0, rz));
  // The frame (always there).
  tube(0.62, 0.02, 0.62, 0.25);
  tube(0.55, -0.2, 0.5, -1.0);
  tube(0.5, 0.33, 0.52, 1.15);
  tube(0.42, -0.38, 0.36, 0.1);
  g.add(at(k.mesh(box(0.05, 0.4, 0.05), PALETTE.steel), 0.42, 0.85, 0, 0, 0, -0.3));
  g.add(at(k.mesh(box(0.05, 0.05, 0.5), PALETTE.steel), 0.47, 1.04, 0));
  if (filled.has('wheels'))
    for (const x of [-0.58, 0.58]) g.add(at(k.mesh(new THREE.TorusGeometry(0.33, 0.035, 6, 18), PALETTE.tire), x, 0.35, 0));
  if (filled.has('drive')) {
    g.add(at(k.mesh(CYL(0.1, 0.03, 12), PALETTE.steel), -0.05, 0.3, 0.05, Math.PI / 2));
    g.add(at(k.mesh(box(0.55, 0.02, 0.02), PALETTE.wire), -0.3, 0.32, 0.06));
  }
  if (filled.has('seat')) g.add(at(k.mesh(rbox(0.24, 0.06, 0.12, 0.02, 1), PALETTE.boots), -0.22, 0.86, 0));
  if (filled.has('rack')) g.add(at(k.mesh(box(0.36, 0.04, 0.22), PALETTE.wood), -0.55, 0.74, 0));
  g.name = 'bicycle';
  return g;
}

/** A motorbike (B35): frame and tank, then wheels, engine, seat as they're fitted. Built along +x. */
export function motorbike(k: BuildKit, filled: FilledSlots, paint = '#8a2f2a'): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(box(1.3, 0.08, 0.12), PALETTE.steel), 0, 0.5, 0, 0, 0, 0.1));
  g.add(at(k.mesh(box(0.08, 0.7, 0.08), PALETTE.steel), 0.62, 0.72, 0, 0, 0, -0.35));
  g.add(at(k.mesh(box(0.08, 0.08, 0.7), PALETTE.steel), 0.7, 1.05, 0));
  if (filled.has('tank')) g.add(at(k.mesh(rbox(0.5, 0.22, 0.32, 0.08, 1), paint, { roughness: 0.5, metalness: 0.3 }), 0.25, 0.78, 0));
  if (filled.has('engine')) g.add(at(k.mesh(box(0.42, 0.34, 0.3), '#5b5f63', { metalness: 0.5 }), 0.05, 0.42, 0));
  if (filled.has('seat')) g.add(at(k.mesh(rbox(0.55, 0.1, 0.28, 0.04, 1), PALETTE.boots), -0.3, 0.8, 0));
  if (filled.has('battery')) g.add(at(k.mesh(box(0.16, 0.14, 0.14), '#2a2c2e'), -0.2, 0.55, 0.12));
  for (const x of [-0.62, 0.68])
    g.add(
      at(
        k.mesh(
          filled.has('wheels') ? new THREE.TorusGeometry(0.3, 0.08, 6, 16) : CYL(0.1, 0.12, 8),
          filled.has('wheels') ? PALETTE.tire : PALETTE.rust,
        ),
        x,
        0.34,
        0,
        filled.has('wheels') ? 0 : Math.PI / 2,
      ),
    );
  g.add(at(k.mesh(box(0.06, 0.08, 0.14), PALETTE.lamp, { emissive: '#ffd27a', emissiveIntensity: 0.4 }), 0.78, 0.95, 0));
  g.name = 'motorbike';
  return g;
}

/** A trailer (B35): drawbar and axle, then its wheels and bed. Built along +x, the hitch at +x. */
export function trailer(k: BuildKit, filled: FilledSlots): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(box(2.2, 0.12, 1.2), PALETTE.steel), 0, 0.42, 0));
  g.add(at(k.mesh(box(0.9, 0.08, 0.08), PALETTE.steel), 1.5, 0.42, 0));
  if (filled.has('bed')) {
    g.add(at(k.mesh(box(2.2, 0.06, 1.6), PALETTE.woodD), 0, 0.52, 0));
    for (const z of [-0.78, 0.78]) g.add(at(k.mesh(box(2.2, 0.4, 0.06), PALETTE.wood2), 0, 0.74, z));
    g.add(at(k.mesh(box(0.06, 0.4, 1.6), PALETTE.wood2), -1.1, 0.74, 0));
  }
  for (const z of [-0.85, 0.85])
    if (filled.has('wheels')) g.add(at(k.mesh(CYL(0.36, 0.26, 14), PALETTE.tire), -0.1, 0.36, z, Math.PI / 2));
    else g.add(at(k.mesh(CYL(0.15, 0.18, 8), PALETTE.rust), -0.1, 0.26, z, Math.PI / 2));
  g.name = 'trailer';
  return g;
}

/** A raft (B36): logs lashed side by side, then a paddle and crates as they're fitted. Built along +x, at the waterline. */
export function raft(k: BuildKit, filled: FilledSlots): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 6; i++)
    g.add(at(k.mesh(CYL(0.17, 2.6, 8), k.pick([PALETTE.bark, PALETTE.woodD])), 0, 0.12, -0.85 + i * 0.34, 0, 0, Math.PI / 2));
  for (const x of [-0.9, 0.9]) g.add(at(k.mesh(box(0.1, 0.06, 2.1), PALETTE.woodGrey), x, 0.3, 0));
  if (filled.has('oars')) g.add(at(k.mesh(box(1.5, 0.05, 0.12), PALETTE.wood), -0.3, 0.38, 0.75, 0, 0.3));
  if (filled.has('crates')) g.add(at(k.mesh(rbox(0.7, 0.45, 0.6, 0.03, 1), PALETTE.wood2), -0.7, 0.5, -0.3));
  g.name = 'raft';
  return g;
}

/** A rowboat (B36): the hull (or its bare ribs), a thwart, oars and crates as they're fitted. Built along +x, at the waterline. */
export function rowboat(k: BuildKit, filled: FilledSlots, paint = '#6f8a8c'): THREE.Group {
  const g = new THREE.Group();
  const L = 3.6,
    W = 1.4;
  if (filled.has('hull')) {
    g.add(at(k.mesh(box(L * 0.8, 0.12, W * 0.7), PALETTE.woodD), 0, 0.02, 0));
    for (const z of [-W / 2 + 0.05, W / 2 - 0.05])
      g.add(at(k.mesh(box(L * 0.85, 0.5, 0.08), paint, { roughness: 0.7 }), 0, 0.25, z * 0.92, 0, z > 0 ? -0.08 : 0.08));
    g.add(at(k.mesh(box(0.08, 0.5, W * 0.6), paint), -L * 0.42, 0.25, 0));
    g.add(at(k.mesh(new THREE.ConeGeometry(W * 0.42, 0.8, 4), paint), L * 0.47, 0.28, 0, 0, Math.PI / 4, -Math.PI / 2));
  } else
    for (const x of [-1.2, -0.4, 0.4, 1.2])
      g.add(at(k.mesh(new THREE.TorusGeometry(0.6, 0.05, 4, 8, Math.PI), PALETTE.woodD), x, 0.55, 0, Math.PI, Math.PI / 2));
  if (filled.has('seat')) g.add(at(k.mesh(box(0.3, 0.06, W * 0.85), PALETTE.wood), -0.2, 0.42, 0));
  if (filled.has('oars')) for (const z of [-1, 1]) g.add(at(k.mesh(box(2.2, 0.05, 0.1), PALETTE.wood), -0.2, 0.45, z * 0.95, 0, z * 0.35));
  if (filled.has('crates')) g.add(at(k.mesh(rbox(0.6, 0.4, 0.6, 0.03, 1), PALETTE.wood2), 0.8, 0.3, 0));
  g.name = 'rowboat';
  return g;
}

/**
 * The motorboat (B37, mockup 24): a white fibreglass hull with a raised bow and a transom, the
 * outboard on its stern, a thwart, crates and a spotlight. Built along +x (bow at +x).
 */
export function motorboat(k: BuildKit, filled: FilledSlots, paint = '#e9e6dd'): THREE.Group {
  const g = new THREE.Group();
  const L = 4.6,
    W = 1.8;
  if (filled.has('hull')) {
    g.add(at(k.mesh(box(L * 0.82, 0.14, W * 0.72), '#b8b2a4'), -0.1, 0.03, 0));
    for (const z of [-1, 1])
      g.add(at(k.mesh(box(L * 0.8, 0.62, 0.09), paint, { roughness: 0.45 }), -0.15, 0.3, z * W * 0.45, 0, z * -0.06));
    g.add(at(k.mesh(box(0.1, 0.62, W * 0.86), paint), -L * 0.47, 0.3, 0));
    g.add(at(k.mesh(new THREE.ConeGeometry(W * 0.55, 1.1, 4), paint, { roughness: 0.45 }), L * 0.4, 0.34, 0, 0, Math.PI / 4, -Math.PI / 2));
    g.add(at(k.mesh(box(L * 0.8, 0.06, 0.1), '#3d6f8e'), -0.15, 0.55, W * 0.46));
    g.add(at(k.mesh(box(L * 0.8, 0.06, 0.1), '#3d6f8e'), -0.15, 0.55, -W * 0.46));
  } else
    for (const x of [-1.5, -0.5, 0.5, 1.4])
      g.add(at(k.mesh(new THREE.TorusGeometry(0.75, 0.06, 4, 8, Math.PI), '#b8b2a4'), x, 0.7, 0, Math.PI, Math.PI / 2));
  if (filled.has('outboard')) {
    g.add(at(k.mesh(rbox(0.42, 0.5, 0.36, 0.06, 1), '#2b2f33', BODY), -L * 0.52, 0.72, 0));
    g.add(at(k.mesh(box(0.12, 0.8, 0.12), '#3a3f44'), -L * 0.52, 0.15, 0));
  }
  if (filled.has('tank')) g.add(at(k.mesh(rbox(0.45, 0.28, 0.32, 0.05, 1), '#b3362c'), -L * 0.36, 0.25, W * 0.25));
  if (filled.has('seat')) g.add(at(k.mesh(box(0.34, 0.07, W * 0.84), PALETTE.wood), -0.6, 0.45, 0));
  if (filled.has('crates')) g.add(at(k.mesh(rbox(0.7, 0.45, 0.7, 0.03, 1), PALETTE.wood2), 0.6, 0.32, 0));
  if (filled.has('spotlight')) {
    g.add(at(k.mesh(CYL(0.05, 0.5, 6), PALETTE.steel), 1.2, 0.8, 0));
    g.add(at(k.mesh(CYL(0.14, 0.2, 10), '#d8d4c0', { emissive: '#4a4630' }), 1.25, 1.05, 0, 0, 0, Math.PI / 2));
  }
  g.name = 'motorboat';
  return g;
}
