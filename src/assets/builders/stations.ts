import * as THREE from 'three';
import { PALETTE } from '../palette';
import { at, box, rbox, type BuildKit } from '../kit';

/**
 * Stations that come with a feature's chunk after startup (moved out of startup in B63): the radio
 * bench and supply crate (B25), the smoker (B27), the garden bed (B28) and the bunk (B40). Until a
 * chunk is in, its pieces show as plain slabs.
 */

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
