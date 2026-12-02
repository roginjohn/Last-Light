import * as THREE from 'three';
import { at, box, type BuildKit } from '../kit';
import { PALETTE } from '../palette';

/**
 * The farm's pieces (B42, mockup 27). They load with the farming chunk after startup, so the base's
 * renderer gets them through `addPieceModels`.
 */

/** A field plot: tilled dark soil in three furrows, edged with a low timber kerb. */
export function fieldPlot(k: BuildKit, depth = 2): THREE.Group {
  const g = new THREE.Group();
  const d = depth * 0.95;
  g.add(at(k.mesh(box(1.96, 0.08, d), '#4a3422'), 0, 0.04, 0));
  for (const z of [-d / 3, 0, d / 3]) g.add(at(k.mesh(box(1.9, 0.06, 0.18), '#3a281a'), 0, 0.1, z));
  for (const z of [-d / 2, d / 2]) g.add(at(k.mesh(box(2, 0.1, 0.05), PALETTE.woodD), 0, 0.05, z));
  g.name = 'field';
  return g;
}

/** A greenhouse: a timber frame with pale glass panes and a pitched glass roof over a bed. */
export function greenhouse(k: BuildKit, depth = 2): THREE.Group {
  const g = new THREE.Group();
  const d = depth * 0.95;
  g.add(at(k.mesh(box(1.9, 0.18, d - 0.2), '#3e2b1d'), 0, 0.1, 0));
  const glass = (geo: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0) =>
    g.add(at(k.mesh(geo, '#cfe3dc', { doubleSide: true, roughness: 0.2, metalness: 0.1 }), x, y, z, 0, rx));
  for (const x of [-0.98, 0.98]) for (const z of [-d / 2, d / 2]) g.add(at(k.mesh(box(0.06, 1.6, 0.06), PALETTE.wood), x, 0.8, z));
  glass(box(1.96, 1.5, 0.02), 0, 0.8, -d / 2);
  glass(box(1.96, 1.5, 0.02), 0, 0.8, d / 2);
  glass(box(0.02, 1.5, d), -0.98, 0.8, 0);
  for (const s of [-1, 1]) glass(box(2, 0.02, d / 2 + 0.15), 0, 1.85, (s * d) / 4, s * 0.45);
  g.add(at(k.mesh(box(2.02, 0.06, 0.06), PALETTE.wood), 0, 2.02, 0));
  g.name = 'greenhouse';
  return g;
}

/** A compost bin: a slatted timber box heaped with dark compost. */
export function compostBin(k: BuildKit, depth = 1): THREE.Group {
  const g = new THREE.Group();
  const d = depth * 0.8;
  for (const y of [0.12, 0.32, 0.52]) {
    for (const z of [-d / 2, d / 2]) g.add(at(k.mesh(box(1.2, 0.12, 0.05), PALETTE.wood2), 0, y, z));
    for (const x of [-0.6, 0.6]) g.add(at(k.mesh(box(0.05, 0.12, d), PALETTE.wood2), x, y, 0));
  }
  g.add(at(k.mesh(new THREE.SphereGeometry(0.55, 7, 5).scale(1, 0.4, d / 1.2), '#2e2218'), 0, 0.5, 0));
  g.name = 'compost-bin';
  return g;
}

/** An oil press: a timber frame with a steel screw, a press plate and a barrel catching the oil. */
export function oilPress(k: BuildKit, depth = 1): THREE.Group {
  const g = new THREE.Group();
  const d = depth * 0.7;
  for (const x of [-0.45, 0.45]) g.add(at(k.mesh(box(0.12, 1.5, 0.12), PALETTE.woodD), x, 0.75, 0));
  g.add(at(k.mesh(box(1.1, 0.14, 0.2), PALETTE.woodD), 0, 1.45, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 8), PALETTE.steel), 0, 1.0, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 12), PALETTE.steel), 0, 0.6, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.34, 0.3, 0.45, 12), PALETTE.wood2), 0, 0.3, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.6, 10), '#c9a33a'), 0.75, 0.3, d / 2));
  g.name = 'oil-press';
  return g;
}

/** A seed store: a shelf of labelled jars and sacks. */
export function seedStore(k: BuildKit, depth = 1): THREE.Group {
  const g = new THREE.Group();
  const d = depth * 0.5;
  for (const x of [-0.8, 0.8]) g.add(at(k.mesh(box(0.06, 1.4, d), PALETTE.wood2), x, 0.7, 0));
  for (const y of [0.3, 0.75, 1.2]) {
    g.add(at(k.mesh(box(1.66, 0.05, d), PALETTE.wood), 0, y, 0));
    for (let i = 0; i < 5; i++)
      g.add(
        at(
          k.mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.2, 8), k.pick(['#c9b27a', '#8fa35a', '#b8763a', '#d9c98a'])),
          -0.6 + i * 0.3,
          y + 0.12,
          0,
        ),
      );
  }
  g.add(at(k.mesh(new THREE.SphereGeometry(0.22, 7, 5).scale(1, 1.2, 1), '#b8a27a'), 1.1, 0.25, 0));
  g.name = 'seed-store';
  return g;
}

/** A scarecrow: a post and crossbar in an old orange shirt and a straw hat. */
export function scarecrow(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(box(0.08, 1.9, 0.08), PALETTE.woodD), 0, 0.95, 0));
  g.add(at(k.mesh(box(1.2, 0.06, 0.06), PALETTE.woodD), 0, 1.35, 0));
  g.add(at(k.mesh(box(0.5, 0.6, 0.22), '#c8642a'), 0, 1.2, 0));
  g.add(at(k.mesh(new THREE.SphereGeometry(0.16, 7, 5), '#d9c48a'), 0, 1.68, 0));
  g.add(at(k.mesh(new THREE.ConeGeometry(0.3, 0.22, 8), '#c9a85a'), 0, 1.86, 0));
  g.name = 'scarecrow';
  return g;
}

/** A sprinkler: a pipe on a stand with a turning head and a hose coil. */
export function sprinkler(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), PALETTE.steel), 0, 0.45, 0));
  g.add(at(k.mesh(box(0.4, 0.04, 0.04), PALETTE.steel), 0, 0.92, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 8), '#3f6f8f'), 0.2, 0.92, 0));
  g.add(at(k.mesh(new THREE.TorusGeometry(0.18, 0.03, 5, 12), '#3a5a3a'), -0.3, 0.05, 0, 0, Math.PI / 2));
  g.name = 'sprinkler';
  return g;
}

/** A cleaning table (B43): a slatted top with a gutting board, a tub of water and a knife. */
export function cleaningTable(k: BuildKit, depth = 1): THREE.Group {
  const g = new THREE.Group();
  const d = depth * 0.7;
  g.add(at(k.mesh(box(1.6, 0.08, d), PALETTE.wood2), 0, 0.85, 0));
  for (const x of [-0.72, 0.72])
    for (const z of [-d / 2 + 0.06, d / 2 - 0.06]) g.add(at(k.mesh(box(0.08, 0.84, 0.08), PALETTE.woodD), x, 0.42, z));
  g.add(at(k.mesh(box(0.6, 0.04, 0.35), '#c9b89a'), -0.35, 0.91, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.22, 12), PALETTE.steel), 0.4, 1.0, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.02, 12), '#5a8aa0'), 0.4, 1.1, 0));
  g.add(at(k.mesh(box(0.28, 0.02, 0.04), PALETTE.steel), -0.3, 0.94, 0.12, 0, 0.3));
  g.name = 'cleaning-table';
  return g;
}

/** A fish trap in the water (B43): a wire cage under a float, its line tied to a stake. */
export function fishTrap(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  g.add(
    at(k.mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.5, 8, 1, true), PALETTE.steel, { doubleSide: true }), 0, -0.3, 0, 0, 0, Math.PI / 2),
  );
  g.add(at(k.mesh(new THREE.SphereGeometry(0.12, 8, 6), '#e8761c'), 0, 0.05, 0));
  return g;
}
