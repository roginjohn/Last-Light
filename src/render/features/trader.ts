import * as THREE from 'three';
import { BuildKit, character } from '../../assets';
import { at, box } from '../../assets/kit';
import { PALETTE } from '../../assets/palette';
import { skinRig } from '../skinnedRig';
import { bakeStatic } from '../staticBatch';

/** Mack's cart (B41, mockup 19): a wooden cart on two wheels under a green canopy, crates and a barrel. */
function cart(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(box(2.2, 0.7, 1.3), PALETTE.wood2), 0, 0.85, 0));
  g.add(at(k.mesh(box(2.3, 0.08, 1.4), PALETTE.woodD), 0, 1.22, 0));
  for (const z of [-0.72, 0.72])
    g.add(at(k.mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.1, 14), PALETTE.woodD), 0.1, 0.45, z, 0, Math.PI / 2));
  g.add(at(k.mesh(box(1.6, 0.06, 0.06), PALETTE.wood), 1.85, 0.75, 0.3));
  g.add(at(k.mesh(box(1.6, 0.06, 0.06), PALETTE.wood), 1.85, 0.75, -0.3));
  for (const x of [-1, 1]) for (const z of [-0.62, 0.62]) g.add(at(k.mesh(box(0.06, 1.2, 0.06), PALETTE.woodD), x, 1.8, z));
  g.add(at(k.mesh(box(2.5, 0.06, 1.7), PALETTE.roof, { doubleSide: true }), 0, 2.45, 0, 0, 0, 0.08));
  g.add(at(k.mesh(box(0.6, 0.45, 0.5), PALETTE.wood), -0.5, 1.48, 0.2));
  g.add(at(k.mesh(box(0.5, 0.4, 0.45), PALETTE.rust), 0.25, 1.46, -0.25));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.7, 12), '#8a3b2e'), -1.5, 0.35, 0.6));
  g.name = 'trader-cart';
  return g;
}

/** Mack and his cart where he's trading today (hidden when he's elsewhere). */
export function createTraderFx(scene: THREE.Scene, groundHeight: (x: number, z: number) => number) {
  const kit = new BuildKit('trader');
  const root = new THREE.Group();
  root.name = 'trader';
  root.visible = false;
  root.add(bakeStatic(cart(kit)));
  const mack = character(kit, 'survivor', { shirt: '#c8642a', phase: 0, stride: 0 });
  mack.root.position.set(-0.4, 0, 1.4);
  mack.root.rotation.y = 0.4;
  mack.root.userData.character = 'trader';
  skinRig(mack.root); // one draw per kind of surface, not one per body part (B58)
  root.add(mack.root);
  scene.add(root);
  let t = 0;
  return {
    update(at: { x: number; z: number } | null, dt: number): void {
      root.visible = !!at;
      if (!at) return;
      root.position.set(at.x, groundHeight(at.x, at.z), at.z);
      t += dt;
      mack.head.rotation.y = Math.sin(t * 0.7) * 0.5; // looks about
    },
  };
}
