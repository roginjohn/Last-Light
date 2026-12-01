import * as THREE from 'three';
import { at, box, BuildKit } from '../../assets/kit';
import { PALETTE } from '../../assets/palette';
import type { Outposts } from '../../sim/outposts';
import { disposeObject } from '../dispose';
import { bakeStatic } from '../staticBatch';

/**
 * An outpost's camp (B38): a flag on a post (grey until claimed, then Rook's orange); claimed, a
 * bedroll on a pallet and a stash crate beside it.
 */
function camp(k: BuildKit, claimed: boolean): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(box(0.1, 2.4, 0.1), PALETTE.wood), 0, 1.2, 0));
  g.add(at(k.mesh(box(0.7, 0.45, 0.03), claimed ? '#d9772b' : '#8f948c'), 0.38, 2.1, 0));
  g.add(at(k.mesh(box(0.5, 0.06, 0.5), '#7c7a72'), 0, 0.03, 0));
  if (claimed) {
    g.add(at(k.mesh(box(1.9, 0.14, 0.9), PALETTE.wood2), 1.6, 0.07, 0.9));
    g.add(at(k.mesh(box(1.7, 0.12, 0.75), '#5b6e7a', { roughness: 0.9 }), 1.6, 0.2, 0.9));
    g.add(at(k.mesh(box(0.45, 0.14, 0.6), '#cfc7b4'), 0.95, 0.3, 0.9));
    g.add(at(k.mesh(box(0.9, 0.7, 0.6), PALETTE.wood2), -1.4, 0.35, 0.8));
    g.add(at(k.mesh(box(0.92, 0.08, 0.62), PALETTE.woodD), -1.4, 0.72, 0.8));
  }
  return g;
}

/** Every outpost's camp in the world, rebuilt when one is claimed. */
export function createOutpostFx(scene: THREE.Scene, o: Outposts, groundHeight: (x: number, z: number) => number): { update(): void } {
  const root = new THREE.Group();
  root.name = 'outposts';
  scene.add(root);
  const kit = new BuildKit('outposts');
  let version = -1;
  return {
    update() {
      if (o.version() === version) return;
      version = o.version();
      for (const c of [...root.children]) {
        root.remove(c);
        disposeObject(c);
      }
      for (const { def, claimed } of o.list()) {
        const m = bakeStatic(camp(kit, claimed));
        m.position.set(def.x, groundHeight(def.x, def.z), def.z);
        root.add(m);
      }
    },
  };
}
