import * as THREE from 'three';
import { at, box, solid, type BuildKit } from '../kit';
import { PALETTE } from '../palette';
import { van } from './bigVehicles';

/**
 * The home lot's dressing (B64): the things that make Rook's yard a place someone lived. Built along
 * +x around the origin, then placed; each is solid where it stands proud of the ground.
 */

const CYL = (r: number, h: number, seg = 8) => new THREE.CylinderGeometry(r, r, h, seg);

/** A roadside mailbox on a post, flag up. */
export function mailbox(k: BuildKit, x: number, z: number, ry = 0): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(box(0.1, 1.05, 0.1), PALETTE.woodD), 0, 0.52, 0));
  g.add(at(k.mesh(box(0.5, 0.26, 0.24), '#3F5E77', { metalness: 0.3, roughness: 0.6 }), 0, 1.17, 0));
  g.add(at(k.mesh(CYL(0.12, 0.5, 10), '#3F5E77', { metalness: 0.3, roughness: 0.6 }), 0, 1.3, 0, 0, 0, Math.PI / 2));
  g.add(at(k.mesh(box(0.03, 0.22, 0.05), '#C8452F'), 0.08, 1.38, 0.14));
  return solid(at(g, x, 0, z, ry), 0.12, 0.12);
}

/** A raised garden bed: a plank frame of dark soil with a few rows of greens, some gone to seed. */
export function gardenBed(k: BuildKit, x: number, z: number, ry = 0, len = 3): THREE.Group {
  const g = new THREE.Group();
  const d = 1.2;
  for (const s of [-1, 1]) {
    g.add(at(k.mesh(box(len, 0.32, 0.08), PALETTE.wood2), 0, 0.16, (s * d) / 2));
    g.add(at(k.mesh(box(0.08, 0.32, d), PALETTE.wood2), (s * len) / 2, 0.16, 0));
  }
  g.add(at(k.mesh(box(len - 0.1, 0.24, d - 0.1), '#4A3A2A', { castShadow: false }), 0, 0.14, 0));
  for (let row = -1; row <= 1; row++)
    for (let i = 0.35; i < len - 0.2; i += k.rr(0.35, 0.55)) {
      const s = k.rr(0.12, 0.24);
      const leaf = k.mesh(k.jitter(new THREE.IcosahedronGeometry(s, 0), s * 0.3), k.pick(PALETTE.leaf));
      g.add(at(leaf, -len / 2 + i, 0.28 + s * 0.6, row * 0.35));
    }
  return at(g, x, 0, z, ry); // low enough to step over: not solid
}

/** A small tool shed: plank walls, a lean-to tin roof, a door ajar. */
export function shed(k: BuildKit, x: number, z: number, ry = 0): THREE.Group {
  const g = new THREE.Group();
  const w = 2.6,
    d = 2,
    h = 2.1;
  g.add(at(k.mesh(box(w, h, d), PALETTE.woodGrey), 0, h / 2, 0));
  g.add(at(k.mesh(box(w + 0.3, 0.06, d + 0.4), PALETTE.roofRust, { metalness: 0.3 }), 0, h + 0.18, 0, 0, -0.15));
  g.add(at(k.mesh(box(0.9, 1.8, 0.05), PALETTE.woodD), 0.35, 0.9, d / 2 + 0.2, -0.5));
  g.add(at(k.mesh(box(0.9, 1.8, 0.02), '#1E1A16'), 0.3, 0.9, d / 2 + 0.01));
  for (let i = -1; i <= 1; i += 2) g.add(at(k.mesh(box(0.06, h, 0.06), PALETTE.woodD), (i * w) / 2, h / 2, d / 2 + 0.02));
  return solid(at(g, x, 0, z, ry), w / 2, d / 2);
}

/** The Crew 7 utility van (B64): Rook's work van, white with an orange stripe, a ladder and a beacon on top. */
export function utilityVan(k: BuildKit, x: number, z: number, ry = 0): THREE.Group {
  const g = van(k, new Set(['wheels', 'engine', 'seat']), '#E9E3D3');
  const L = 5,
    W = 2,
    roof = 2.35;
  for (const s of [-1, 1]) g.add(at(k.mesh(box(L - 1.2, 0.2, 0.02), PALETTE.orange), -0.35, 1.2, s * (W / 2 + 0.01)));
  // The crew number on a panel by the sliding door.
  for (const s of [-1, 1]) g.add(at(k.mesh(box(0.6, 0.45, 0.02), '#2B3A4A'), 0.5, 1.75, s * (W / 2 + 0.015)));
  // Ladder on the roof rack.
  for (const zz of [-0.35, 0.35]) g.add(at(k.mesh(box(3.2, 0.06, 0.06), PALETTE.steel, { metalness: 0.5 }), -0.6, roof + 0.12, zz));
  for (let i = -1.9; i <= 0.7; i += 0.4) g.add(at(k.mesh(box(0.05, 0.05, 0.7), PALETTE.steel, { metalness: 0.5 }), i, roof + 0.12, 0));
  g.add(at(k.mesh(CYL(0.12, 0.16, 10), PALETTE.orange, { emissive: '#ff9a3c', emissiveIntensity: 0.4 }), 1.0, roof + 0.1, 0));
  // A cable reel at the back doors.
  g.add(at(k.mesh(CYL(0.45, 0.35, 12), PALETTE.woodD), -L / 2 - 0.5, 0.45, 0.4, 0, Math.PI / 2));
  return solid(at(g, x, 0, z, ry), L / 2, W / 2);
}
