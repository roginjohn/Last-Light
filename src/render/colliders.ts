import * as THREE from 'three';
import type { Footprint } from '../assets/kit';
import type { BoxCollider } from '../sim/collision';

const pos = new THREE.Vector3(),
  off = new THREE.Vector3();

/**
 * Turns builder footprints (`userData.colliders`, see `solid()`) into world-space boxes for the
 * simulation. Call before `bakeStatic`, which merges the objects away. Yaw comes from each
 * object's world matrix, so footprints follow however the builder placed and rotated it.
 */
export function extractColliders(root: THREE.Object3D): BoxCollider[] {
  root.updateMatrixWorld(true);
  const out: BoxCollider[] = [];
  root.traverse((o) => {
    const list = o.userData.colliders as Footprint[] | undefined;
    if (!list) return;
    const e = o.matrixWorld.elements;
    const rot = Math.atan2(e[8] ?? 0, e[10] ?? 1);
    pos.setFromMatrixPosition(o.matrixWorld);
    for (const f of list) {
      off.set(f.ox, 0, f.oz).applyAxisAngle(THREE.Object3D.DEFAULT_UP, rot);
      out.push({ x: pos.x + off.x, z: pos.z + off.z, hw: f.hw, hd: f.hd, rot });
    }
  });
  return out;
}
