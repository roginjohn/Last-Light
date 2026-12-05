import * as THREE from 'three';
import { backpack, BuildKit } from '../../assets';
import { disposeObject } from '../dispose';
import { bakeStatic } from '../staticBatch';

/**
 * Dropped bags (B10, B13): a backpack model bobbing where Rook went down, one per bag still on
 * the ground. A small pool, rebuilt only when the number of bags changes.
 */
export function createBagVisuals(
  scene: THREE.Scene,
  bags: () => readonly { x: number; z: number }[],
  groundHeight: (x: number, z: number) => number,
  /** Zombie drops (B20) are small pouches: the same model, smaller. */
  scale = 1,
): { update(dt: number): void; dispose(): void } {
  const kit = new BuildKit('bag-visuals');
  const root = new THREE.Group();
  root.name = 'bags';
  scene.add(root);
  const pool: THREE.Object3D[] = [];
  let time = 0;
  return {
    update(dt) {
      time += dt;
      const list = bags();
      while (pool.length < list.length) {
        const pack = bakeStatic(backpack(kit)); // one draw, not four (B58)
        pack.name = 'backpack';
        pack.scale.setScalar(scale);
        root.add(pack);
        pool.push(pack);
      }
      pool.forEach((pack, i) => {
        const b = list[i];
        pack.visible = !!b;
        if (!b) return;
        pack.position.set(b.x, groundHeight(b.x, b.z) + 0.04 * (1 + Math.sin(time * 3 + i)), b.z);
        pack.rotation.y = time * 0.6 + i;
      });
    },
    dispose() {
      scene.remove(root);
      disposeObject(root);
    },
  };
}
