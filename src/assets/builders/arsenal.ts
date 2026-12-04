import * as THREE from 'three';
import { at, box, type BuildKit, type MatOptions } from '../kit';
import { PALETTE } from '../palette';

/**
 * The combat toolkit's models (B50): the forge (a base piece) and the ranged weapons in Rook's hand.
 * They load with the arsenal chunk after startup.
 */

const steel: MatOptions = { role: 'char', metalness: 0.7, roughness: 0.4 };
const wood: MatOptions = { role: 'char' };

/** A forge: a stone hearth with glowing coals, a hood and chimney, bellows and an anvil on a stump. */
export function forge(k: BuildKit, depth = 1.2): THREE.Group {
  const g = new THREE.Group();
  const d = depth * 0.8;
  g.add(at(k.mesh(box(1.0, 0.8, d), '#6f6a62'), -0.45, 0.4, 0));
  g.add(at(k.mesh(box(0.8, 0.06, d * 0.8), '#ff7a2a', { emissive: '#ff5a1a' }), -0.45, 0.82, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.18, 0.5, 0.5, 4), PALETTE.steel), -0.45, 1.45, 0, Math.PI / 4));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.1, 8), PALETTE.steel), -0.45, 2.2, 0));
  g.add(at(k.mesh(box(0.35, 0.18, 0.5), PALETTE.woodD), -1.05, 0.55, 0, 0, 0, 0.3));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.5, 10), PALETTE.woodD), 0.55, 0.25, 0));
  g.add(at(k.mesh(box(0.5, 0.18, 0.2), '#2c2f32', steel), 0.55, 0.6, 0));
  g.add(at(k.mesh(box(0.2, 0.08, 0.14), '#2c2f32', steel), 0.85, 0.65, 0));
  g.name = 'forge';
  return g;
}

/** A ranged weapon held out along the forearm (its muzzle or arrow rest forward). */
export function rangedModel(k: BuildKit, id: string): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, color: string, x: number, y: number, z: number, rx = 0, o: MatOptions = steel) =>
    g.add(at(k.mesh(geo, color, o), x, y, z, 0, rx));
  switch (id) {
    case 'slingshot':
      add(new THREE.CylinderGeometry(0.02, 0.02, 0.18, 6), PALETTE.woodD, 0, 0, 0, 0, wood);
      add(new THREE.CylinderGeometry(0.015, 0.015, 0.12, 6), PALETTE.woodD, -0.04, 0.12, 0, 0, wood);
      add(new THREE.CylinderGeometry(0.015, 0.015, 0.12, 6), PALETTE.woodD, 0.04, 0.12, 0, 0, wood);
      break;
    case 'bow':
      g.add(at(k.mesh(new THREE.TorusGeometry(0.55, 0.018, 4, 16, Math.PI * 0.8), PALETTE.woodD, wood), 0, 0, -0.32, 0, 0, Math.PI * 0.6));
      add(new THREE.CylinderGeometry(0.004, 0.004, 0.95, 3), '#ddd6c4', 0, 0, 0.0, 0, wood);
      break;
    case 'crossbow':
      add(box(0.06, 0.06, 0.7), PALETTE.woodD, 0, 0, 0.2, 0, wood);
      add(box(0.7, 0.03, 0.05), '#2c2f32', 0, 0.02, 0.5);
      break;
    case 'pistol':
      add(box(0.04, 0.06, 0.2), '#26292b', 0, 0.03, 0.08);
      add(box(0.035, 0.12, 0.05), '#26292b', 0, -0.04, -0.01);
      break;
    case 'shotgun':
      add(new THREE.CylinderGeometry(0.025, 0.025, 0.75, 8), '#26292b', 0, 0.03, 0.35, Math.PI / 2);
      add(box(0.06, 0.06, 0.18), PALETTE.woodD, 0, -0.01, 0.25, 0, wood);
      add(box(0.06, 0.1, 0.35), PALETTE.woodD, 0, -0.03, -0.15, 0, wood);
      break;
    default: // rifle
      add(new THREE.CylinderGeometry(0.018, 0.018, 0.8, 8), '#26292b', 0, 0.03, 0.42, Math.PI / 2);
      add(box(0.06, 0.08, 0.6), PALETTE.woodD, 0, -0.01, 0.05, 0, wood);
      add(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 8), '#1d1f21', 0, 0.09, 0.15, Math.PI / 2);
  }
  g.name = `ranged:${id}`;
  // In the weapon hand: pointing forward from the fist.
  return at(g, 0, -0.32, 0.06, 0, -Math.PI / 2);
}

/** What a throwable looks like in the air (and a pipe bomb on the ground with its fuse lit). */
export function thrownModel(k: BuildKit, item: string): THREE.Object3D {
  if (item === 'pipe-bomb') return k.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.25, 8).rotateZ(Math.PI / 2), '#5d6166', steel);
  if (item === 'firecracker') return k.mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 6), '#c8352a');
  const bottle = new THREE.Group();
  bottle.add(k.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.18, 8), item === 'molotov' ? '#7a5a2a' : '#4f7a4a'));
  bottle.add(at(k.mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.08, 6), item === 'molotov' ? '#e0d0b0' : '#4f7a4a'), 0, 0.13, 0));
  return bottle;
}
