import * as THREE from 'three';
import { PALETTE } from '../palette';
import { at, box, rbox, type BuildKit } from '../kit';

/**
 * Player-built structures (B10). Each is built centred on the origin, running along x, so the base
 * renderer can instance it per wall segment from the sim's box (centre, length, yaw).
 */

/** A boarded barricade: two posts, a rail and overlapping planks at slightly uneven angles. */
export function barricade(k: BuildKit, len = 2, height = 1.5): THREE.Group {
  const g = new THREE.Group();
  for (const x of [-len / 2 + 0.08, len / 2 - 0.08])
    g.add(at(k.mesh(box(0.14, height + 0.1, 0.14), PALETTE.woodD), x, (height + 0.1) / 2, 0));
  g.add(at(k.mesh(box(len, 0.08, 0.06), PALETTE.woodGrey), 0, height * 0.5, -0.08));
  for (let y = 0.22; y < height; y += 0.26) {
    const plank = k.mesh(box(len * k.rr(0.92, 1.04), 0.2, 0.05), k.pick([PALETTE.wood, PALETTE.wood2, PALETTE.woodGrey]));
    g.add(at(plank, k.rr(-0.05, 0.05), y, 0.06, 0, 0, k.rr(-0.06, 0.06)));
  }
  g.name = 'barricade';
  return g;
}

/** What's left of a barricade once it's broken through: a post stump and planks on the ground. */
export function barricadeRubble(k: BuildKit, len = 2): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(box(0.14, 0.4, 0.14), PALETTE.woodD), -len / 2 + 0.08, 0.2, 0, 0, 0, 0.15));
  g.add(at(k.mesh(box(0.14, 0.25, 0.14), PALETTE.woodD), len / 2 - 0.08, 0.12, 0));
  for (let i = 0; i < 4; i++) {
    const plank = k.mesh(box(len * k.rr(0.4, 0.8), 0.05, 0.2), k.pick([PALETTE.wood, PALETTE.wood2, PALETTE.woodGrey]));
    g.add(at(plank, k.rr(-len / 3, len / 3), 0.04 + i * 0.03, k.rr(-0.4, 0.4), k.rr(-0.6, 0.6), 0, k.rr(-0.1, 0.1)));
  }
  g.name = 'barricade-rubble';
  return g;
}

/** Rook's dropped backpack: a canvas pack with a flap and straps. */
export function backpack(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(rbox(0.42, 0.5, 0.26, 0.06, 1), '#5E6B47', { role: 'char' }), 0, 0.25, 0, 0, -0.25));
  g.add(at(k.mesh(rbox(0.44, 0.16, 0.28, 0.05, 1), '#4C5739', { role: 'char' }), 0, 0.48, 0.02, 0, -0.25));
  for (const x of [-0.12, 0.12]) g.add(at(k.mesh(box(0.05, 0.42, 0.03), '#3A3328', { role: 'char' }), x, 0.24, -0.16, 0, -0.25));
  g.name = 'backpack';
  return g;
}

/**
 * Crafting stations (B18), centred on the origin along x like a wall segment, `depth` deep. A
 * workbench: a heavy top on four legs, a vise and a pegboard with tools.
 */
export function workbench(k: BuildKit, depth = 1): THREE.Group {
  const g = new THREE.Group();
  const d = depth * 0.8;
  g.add(at(k.mesh(box(1.9, 0.1, d), PALETTE.wood2), 0, 0.88, 0));
  for (const x of [-0.85, 0.85])
    for (const z of [-d / 2 + 0.06, d / 2 - 0.06]) g.add(at(k.mesh(box(0.1, 0.84, 0.1), PALETTE.woodD), x, 0.42, z));
  g.add(at(k.mesh(box(1.8, 0.06, d * 0.8), PALETTE.woodGrey), 0, 0.25, 0));
  g.add(at(k.mesh(box(1.9, 0.9, 0.05), PALETTE.woodGrey), 0, 1.38, -d / 2 + 0.02));
  g.add(at(k.mesh(box(0.22, 0.14, 0.18), PALETTE.steel), 0.7, 1.0, d / 2 - 0.12));
  g.add(at(k.mesh(box(0.05, 0.4, 0.04), PALETTE.steel), -0.4, 1.35, -d / 2 + 0.06, 0, 0, 0.5));
  g.add(at(k.mesh(box(0.3, 0.06, 0.04), PALETTE.orange), 0.2, 1.5, -d / 2 + 0.06));
  g.name = 'workbench';
  return g;
}

/** A sawhorse: two A-frame trestles, a log across them and a bow saw resting on it. */
export function sawhorse(k: BuildKit, depth = 0.8): THREE.Group {
  const g = new THREE.Group();
  for (const x of [-0.6, 0.6]) {
    for (const z of [-0.18, 0.18])
      g.add(at(k.mesh(box(0.08, 0.8, 0.08), PALETTE.woodD), x, 0.38, z * (depth / 0.8), 0, z > 0 ? -0.35 : 0.35));
    g.add(at(k.mesh(box(0.1, 0.1, 0.5), PALETTE.wood), x, 0.72, 0, Math.PI / 2, 0, Math.PI / 2));
  }
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.8, 10), PALETTE.bark), 0, 0.92, 0, 0, 0, Math.PI / 2));
  g.add(at(k.mesh(box(0.7, 0.03, 0.03), PALETTE.steel), 0.2, 1.12, 0.12, 0.3));
  g.add(at(k.mesh(box(0.05, 0.3, 0.05), PALETTE.orange), -0.12, 1.2, 0.12, 0.3));
  g.name = 'sawhorse';
  return g;
}

/** A kitchen: a stone hearth with a grill and a pot, and a prep table beside it. */
export function kitchen(k: BuildKit, depth = 1): THREE.Group {
  const g = new THREE.Group();
  const d = depth * 0.8;
  g.add(at(k.mesh(rbox(0.9, 0.6, d, 0.06, 1), PALETTE.rock), -0.45, 0.3, 0));
  g.add(at(k.mesh(box(0.8, 0.04, d * 0.8), PALETTE.steel), -0.45, 0.64, 0));
  g.add(at(k.mesh(box(0.4, 0.06, d * 0.5), PALETTE.orange, { emissive: '#ff6a1a' }), -0.45, 0.58, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.24, 10), PALETTE.steel), -0.45, 0.78, 0));
  g.add(at(k.mesh(box(0.8, 0.08, d * 0.7), PALETTE.wood2), 0.5, 0.78, 0));
  for (const x of [0.15, 0.85]) g.add(at(k.mesh(box(0.08, 0.74, 0.08), PALETTE.woodD), x, 0.37, 0));
  g.name = 'kitchen';
  return g;
}

/** A radio bench (B25): a desk with a shortwave set, a handset and a whip antenna on a pole beside it. */
export function radioBench(k: BuildKit, depth = 0.9): THREE.Group {
  const g = new THREE.Group();
  const d = depth * 0.8;
  g.add(at(k.mesh(box(1.5, 0.08, d), PALETTE.wood2), -0.15, 0.78, 0));
  for (const x of [-0.8, 0.5])
    for (const z of [-d / 2 + 0.06, d / 2 - 0.06]) g.add(at(k.mesh(box(0.08, 0.74, 0.08), PALETTE.woodD), x, 0.37, z));
  // The set: a steel case with a dial and a glowing tuning window.
  g.add(at(k.mesh(rbox(0.7, 0.34, 0.4, 0.03, 1), PALETTE.steel), -0.3, 0.99, -0.05));
  g.add(at(k.mesh(box(0.34, 0.1, 0.02), '#e9c45a', { emissive: '#f2b544', emissiveIntensity: 0.6 }), -0.38, 1.04, 0.16));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12), PALETTE.orange), -0.05, 1.0, 0.16, Math.PI / 2));
  // The handset on its cord, and a notepad.
  g.add(at(k.mesh(box(0.08, 0.06, 0.2), PALETTE.wire), 0.22, 0.86, 0.08, 0, 0.4));
  g.add(at(k.mesh(box(0.22, 0.02, 0.16), PALETTE.trim), 0.2, 0.83, -0.18, 0, -0.2));
  // The antenna: a pole at the end of the desk and a thin whip with a tip light.
  g.add(at(k.mesh(box(0.08, 1.6, 0.08), PALETTE.pole), 0.72, 0.8, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.012, 0.02, 1.3, 6), PALETTE.steel), 0.72, 2.25, 0));
  g.add(at(k.mesh(new THREE.SphereGeometry(0.05, 8, 6), '#e0503c', { emissive: '#ff4a2a', emissiveIntensity: 0.8 }), 0.72, 2.92, 0));
  g.name = 'radio-bench';
  return g;
}

/** A bunk (B40): a two-high timber frame, a mattress and a blanket on each, a ladder at the end. */
export function bunk(k: BuildKit, depth = 1): THREE.Group {
  const g = new THREE.Group();
  const d = depth * 0.85;
  for (const x of [-0.92, 0.92])
    for (const z of [-d / 2 + 0.05, d / 2 - 0.05]) g.add(at(k.mesh(box(0.08, 1.7, 0.08), PALETTE.woodD), x, 0.85, z));
  for (const y of [0.35, 1.25]) {
    g.add(at(k.mesh(box(1.9, 0.08, d), PALETTE.wood2), 0, y, 0));
    g.add(at(k.mesh(rbox(1.7, 0.12, d * 0.86, 0.04, 1), PALETTE.trim), 0, y + 0.1, 0));
    g.add(at(k.mesh(box(1.1, 0.04, d * 0.9), PALETTE.jacket), 0.25, y + 0.18, 0));
    g.add(at(k.mesh(rbox(0.36, 0.1, d * 0.5, 0.04, 1), PALETTE.sidingD), -0.62, y + 0.2, 0));
  }
  for (const y of [0.6, 0.85, 1.1]) g.add(at(k.mesh(box(0.06, 0.05, 0.4), PALETTE.wood), 0.98, y, 0));
  g.name = 'bunk';
  return g;
}

/** A supply crate (B25): a banded wooden crate on a crumpled orange parachute. */
export function supplyCrate(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(box(1.6, 0.04, 1.2), PALETTE.orange, { doubleSide: true }), 0.6, 0.02, 0.5, 0, 0.5));
  g.add(at(k.mesh(rbox(0.9, 0.7, 0.7, 0.04, 1), PALETTE.wood), 0, 0.35, 0));
  for (const x of [-0.3, 0.3]) g.add(at(k.mesh(box(0.06, 0.72, 0.72), PALETTE.steel), x, 0.35, 0));
  g.add(at(k.mesh(box(0.5, 0.18, 0.02), PALETTE.trim), 0, 0.42, 0.36));
  g.name = 'supply-crate';
  return g;
}

/** A smoker (B27): a stone firebox with a glowing mouth, a wooden smoking chamber on top and a stovepipe. */
export function smoker(k: BuildKit, depth = 0.9): THREE.Group {
  const g = new THREE.Group();
  const d = depth * 0.8;
  g.add(at(k.mesh(rbox(1.0, 0.55, d, 0.06, 1), PALETTE.rock), 0, 0.28, 0));
  g.add(at(k.mesh(box(0.34, 0.2, 0.04), PALETTE.orange, { emissive: '#ff6a1a' }), 0, 0.24, d / 2 + 0.01));
  g.add(at(k.mesh(box(0.86, 0.75, d * 0.8), PALETTE.wood2), 0, 0.92, 0));
  for (const y of [0.7, 1.0, 1.24]) g.add(at(k.mesh(box(0.88, 0.04, d * 0.82), PALETTE.woodD), 0, y, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.7, 8), PALETTE.steel), 0.28, 1.6, 0));
  g.name = 'smoker';
  return g;
}

/** A raised garden bed (B28): a plank frame 2 m long filled with dark soil, in two rows. Crops draw on top. */
export function gardenBed(k: BuildKit, depth = 1): THREE.Group {
  const g = new THREE.Group();
  const d = depth * 0.9;
  g.add(at(k.mesh(box(1.9, 0.18, d - 0.1), '#3e2b1d'), 0, 0.1, 0));
  for (const z of [-d / 2, d / 2]) g.add(at(k.mesh(box(1.96, 0.24, 0.06), PALETTE.wood2), 0, 0.12, z));
  for (const x of [-0.95, 0.95]) g.add(at(k.mesh(box(0.06, 0.24, d), PALETTE.wood2), x, 0.12, 0));
  g.add(at(k.mesh(box(1.8, 0.02, 0.05), '#2f2116'), 0, 0.2, 0)); // the furrow between the rows
  g.name = 'garden-bed';
  return g;
}

/** An improvised fishing rod (B27): a planed shaft with wire guides and a reel; held in the weapon hand. */
export function fishingRod(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.012, 0.025, 1.9, 6), PALETTE.wood2), 0, 0.95, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 8), PALETTE.steel), 0.04, 0.32, 0, 0, 0, Math.PI / 2));
  g.name = 'fishing-rod';
  return g;
}

/**
 * The Garage (B34, mockup 25): a concrete pad, a two-post lift with its arms, a hoist and a tool board.
 * The vehicle being built is drawn on the lift by the garage feature.
 */
export function garageLift(k: BuildKit, depth = 2): THREE.Group {
  const g = new THREE.Group();
  const d = depth * 0.95;
  g.add(at(k.mesh(box(2, 0.06, d), PALETTE.concrete2), 0, 0.03, 0));
  for (const z of [-d / 2 + 0.12, d / 2 - 0.12]) {
    g.add(at(k.mesh(box(0.16, 2.2, 0.16), '#e3b23c'), 0, 1.1, z));
    g.add(at(k.mesh(box(0.9, 0.06, 0.1), PALETTE.steel), 0, 0.3, z * 0.8));
  }
  g.add(at(k.mesh(box(0.12, 0.12, d), '#e3b23c'), 0, 2.2, 0));
  // The tool board on one end, with a few tools hung on it, and a hoist chain.
  g.add(at(k.mesh(box(0.06, 1.0, d * 0.6), PALETTE.wood2), -0.97, 1.2, 0));
  for (const [z, c] of [
    [-0.3, PALETTE.steel],
    [0, PALETTE.orange],
    [0.3, PALETTE.steel],
  ] as const)
    g.add(at(k.mesh(box(0.04, 0.35, 0.06), c), -0.92, 1.25, z));
  g.add(at(k.mesh(box(0.03, 0.9, 0.03), PALETTE.wire), 0.5, 1.75, 0));
  g.name = 'garage';
  return g;
}

/** The Dock (B36): a plank slipway on posts with a rack of oars and a coil of fibre rope. */
export function dockSlip(k: BuildKit, depth = 2): THREE.Group {
  const g = new THREE.Group();
  const d = depth * 0.95;
  g.add(at(k.mesh(box(2, 0.1, d), PALETTE.wood2), 0, 0.3, 0));
  for (let z = -d / 2 + 0.2; z < d / 2; z += 0.4) g.add(at(k.mesh(box(2.02, 0.02, 0.05), PALETTE.woodD), 0, 0.36, z));
  for (const x of [-0.9, 0.9])
    for (const z of [-d / 2 + 0.1, d / 2 - 0.1]) g.add(at(k.mesh(box(0.14, 0.5, 0.14), PALETTE.woodD), x, 0.15, z));
  g.add(at(k.mesh(box(0.08, 1.2, 0.08), PALETTE.woodD), -0.9, 0.95, -d / 2 + 0.15));
  g.add(at(k.mesh(box(0.08, 1.2, 0.08), PALETTE.woodD), -0.9, 0.95, d / 2 - 0.15));
  g.add(at(k.mesh(box(0.06, 0.06, d - 0.2), PALETTE.woodD), -0.9, 1.4, 0));
  for (const z of [-0.4, 0, 0.4]) g.add(at(k.mesh(box(0.05, 1.1, 0.09), PALETTE.wood), -0.86, 0.9, z, 0, 0, 0.12));
  g.add(at(k.mesh(new THREE.TorusGeometry(0.22, 0.06, 6, 12), PALETTE.woodGrey), 0.5, 0.4, 0.3, Math.PI / 2));
  g.name = 'dock';
  return g;
}
