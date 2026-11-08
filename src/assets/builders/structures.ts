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
