import * as THREE from 'three';
import { PALETTE } from '../palette';
import { at, box, type BuildKit } from '../kit';

/**
 * The workshop's build pieces (B34 garage, B36 dock): late-game pieces whose models load after
 * startup with the garage's render chunk (moved out of startup in B63).
 */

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
