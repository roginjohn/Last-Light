import * as THREE from 'three';
import { at, type BuildKit } from '../kit';

/**
 * Held items (B07). Each is built in its socket's space, grip offset included, so
 * `attachItem(rig, 'weaponHand', crowbar(kit))` puts it in the hand. More weapons arrive in B08.
 */
export function crowbar(k: BuildKit, raised = false): THREE.Group {
  const g = new THREE.Group();
  const steel = { role: 'char' as const, metalness: 0.7, roughness: 0.4 };
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.9, 6), '#6E767C', steel), 0, -0.3, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 6), '#6E767C', steel), 0, 0.17, 0.05, 0, 0.7));
  g.name = 'crowbar';
  return at(g, 0, -0.36, 0.05, 0, Math.PI / 2 + (raised ? 0.3 : 0.9));
}
