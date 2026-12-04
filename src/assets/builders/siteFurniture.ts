import * as THREE from 'three';
import { at, box, type BuildKit } from '../kit';
import { PALETTE } from '../palette';

export type FurnitureModel = 'desk' | 'cabinet' | 'locker' | 'breaker' | 'console' | 'cot';

/**
 * What stands at a signature site's point (B48): a desk, a filing cabinet, a row of lockers, a
 * breaker box on its frame, a control console, a cot. Built facing +z (its front toward the room).
 */
export function siteFurniture(k: BuildKit, model: FurnitureModel): THREE.Group {
  const g = new THREE.Group();
  const add = (w: number, h: number, d: number, color: string, x: number, y: number, z: number, o = {}) =>
    g.add(at(k.mesh(box(w, h, d), color, o), x, y, z));
  const steel = { metalness: 0.45, roughness: 0.55 };
  if (model === 'desk') {
    add(1.6, 0.06, 0.8, PALETTE.wood2, 0, 0.76, 0);
    add(0.5, 0.72, 0.74, PALETTE.wood, -0.52, 0.37, 0);
    add(0.04, 0.72, 0.7, PALETTE.wood, 0.76, 0.37, 0);
    add(0.32, 0.22, 0.26, '#2A2E31', 0.25, 0.9, -0.12);
    add(0.4, 0.02, 0.3, '#EDE6D6', -0.2, 0.8, 0.12, { roughness: 1 });
  } else if (model === 'cabinet') {
    add(0.5, 1.3, 0.6, '#6F7A73', 0, 0.65, 0, steel);
    for (const y of [0.3, 0.72, 1.12]) add(0.42, 0.34, 0.02, '#808B84', 0, y, 0.31, steel);
  } else if (model === 'locker') {
    for (const x of [-0.6, -0.2, 0.2, 0.6]) {
      add(0.38, 1.9, 0.5, '#5B6E7C', x, 0.95, 0, steel);
      add(0.2, 0.05, 0.01, '#2A2E31', x, 1.6, 0.26);
    }
  } else if (model === 'breaker') {
    add(0.08, 1.9, 0.08, PALETTE.steel, -0.45, 0.95, -0.1, steel);
    add(0.08, 1.9, 0.08, PALETTE.steel, 0.45, 0.95, -0.1, steel);
    add(0.8, 1.0, 0.3, '#8C8F86', 0, 1.25, 0, steel);
    add(0.12, 0.3, 0.06, '#C23B32', 0.22, 1.25, 0.17);
    add(0.5, 0.06, 0.02, '#F2C94C', -0.1, 1.62, 0.16);
  } else if (model === 'console') {
    add(2.2, 0.9, 0.7, '#5E6B6A', 0, 0.45, 0, steel);
    add(2.2, 0.08, 0.6, '#3B4443', 0, 0.98, 0.05, { metalness: 0.3 });
    add(1.8, 0.6, 0.06, '#26302F', 0, 1.35, -0.28);
    for (const x of [-0.7, -0.2, 0.3, 0.8]) add(0.12, 0.05, 0.12, x > 0 ? '#3FA34D' : '#C23B32', x, 1.04, 0.1);
  } else {
    add(1.9, 0.08, 0.75, '#5D6B4E', 0, 0.42, 0, { roughness: 1 });
    add(0.4, 0.1, 0.6, '#C9C2AE', -0.7, 0.5, 0, { roughness: 1 });
    for (const x of [-0.85, 0.85]) for (const z of [-0.32, 0.32]) add(0.04, 0.4, 0.04, PALETTE.steel, x, 0.2, z);
  }
  return g;
}

export type DoorLeaf = 'key' | 'shutter' | 'bar';

/** What shuts a doorway: a steel door with its lock, a roll-up shutter, or a plank barred across. `w` wide, along x. */
export function siteDoor(k: BuildKit, kind: DoorLeaf, w: number): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'bar') {
    g.add(at(k.mesh(box(w + 0.3, 0.14, 0.1), PALETTE.wood), 0, 1.1, 0.18));
    g.add(at(k.mesh(box(w + 0.3, 0.14, 0.1), PALETTE.wood), 0, 0.5, 0.18));
    return g;
  }
  const shutter = kind === 'shutter';
  g.add(at(k.mesh(box(w, 2.25, 0.08), shutter ? '#9AA19C' : '#55606A', { metalness: 0.5, roughness: 0.5 }), 0, 1.13, 0));
  if (shutter) for (let y = 0.2; y < 2.2; y += 0.25) g.add(at(k.mesh(box(w + 0.02, 0.03, 0.1), '#7E8682'), 0, y, 0));
  else {
    g.add(at(k.mesh(box(0.12, 0.2, 0.12), '#C9A13B', { metalness: 0.7 }), w / 2 - 0.25, 1.05, 0));
    g.add(at(k.mesh(box(0.5, 0.3, 0.1), '#B9473E'), 0, 1.6, 0));
  }
  return g;
}
