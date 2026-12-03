import * as THREE from 'three';
import { lightningRod } from '../../assets/builders/hazards';
import type { BaseHandle } from '../../sim/base';
import type { Hazards } from '../../sim/hazards';
import { addPieceModels } from './base';

const MAX_FLAMES = 12;
const FLAMES_PER_PIECE = 3;

/**
 * Hazard visuals (B44, mockup 20): flames on burning pieces (instanced, flickering), a pale green
 * haze over each toxic zone, and the lightning bolt with its flash. The lightning rod's model comes
 * with it. Loads in its own chunk.
 */
export function createHazardsFx(
  scene: THREE.Scene,
  base: BaseHandle,
  hazards: Hazards,
  zones: readonly { x: number; z: number; r: number }[],
  ground: (x: number, z: number) => number,
): { update(dt: number): void; strike(x: number, z: number): void } {
  addPieceModels({ 'lightning-rod': (k) => lightningRod(k) });
  const root = new THREE.Group();
  root.name = 'hazards';
  scene.add(root);

  // Flames: a few glowing cones per burning piece.
  const flameMat = new THREE.MeshBasicMaterial({ color: '#ff8a2a', transparent: true, opacity: 0.85, depthWrite: false });
  const flames = new THREE.InstancedMesh(new THREE.ConeGeometry(0.28, 1, 6).translate(0, 0.5, 0), flameMat, MAX_FLAMES * FLAMES_PER_PIECE);
  flames.name = 'hazards:flames';
  flames.frustumCulled = false;
  flames.count = 0;
  root.add(flames);
  const glow = new THREE.PointLight('#ff8a3a', 0, 9, 2);
  root.add(glow);

  // Toxic zones: a low translucent dome each.
  const hazeMat = new THREE.MeshBasicMaterial({
    color: '#9fcf5a',
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (const q of zones) {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(q.r, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), hazeMat);
    dome.scale.y = 0.18;
    dome.position.set(q.x, ground(q.x, q.z), q.z);
    dome.name = 'hazards:toxic';
    root.add(dome);
  }

  // Lightning: a jagged bolt and a flash of light.
  const boltMat = new THREE.LineBasicMaterial({ color: '#eef4ff', transparent: true, opacity: 0 });
  const bolt = new THREE.Line(new THREE.BufferGeometry(), boltMat);
  bolt.frustumCulled = false;
  root.add(bolt);
  const flash = new THREE.AmbientLight('#dfe8ff', 0);
  root.add(flash);
  let flashT = 0,
    t = 0;

  const m4 = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    p = new THREE.Vector3(),
    s = new THREE.Vector3();
  return {
    update(dt) {
      t += dt;
      const burning = hazards.burning().slice(0, MAX_FLAMES);
      let n = 0,
        gx = 0,
        gz = 0;
      for (const b of burning) {
        const box = base.walls.box[b.wall];
        if (!box) continue;
        gx += box.x;
        gz += box.z;
        for (let j = 0; j < FLAMES_PER_PIECE; j++) {
          const along = (j - 1) * box.hw * 0.6;
          const h = 0.8 + 0.5 * Math.sin(t * 9 + b.wall * 3 + j * 2.1) ** 2;
          p.set(box.x + Math.cos(box.rot) * along, ground(box.x, box.z) + 0.3, box.z - Math.sin(box.rot) * along);
          s.set(1, h * 1.4, 1);
          flames.setMatrixAt(n++, m4.compose(p, q, s));
        }
      }
      flames.count = n;
      flames.instanceMatrix.needsUpdate = true;
      if (burning.length) glow.position.set(gx / burning.length, 2, gz / burning.length);
      glow.intensity = burning.length ? 6 + Math.sin(t * 13) * 1.5 : 0;
      if (flashT > 0) {
        flashT = Math.max(0, flashT - dt);
        const k = flashT / 0.35;
        flash.intensity = 4 * k;
        boltMat.opacity = k;
      }
    },
    strike(x, z) {
      const pts: THREE.Vector3[] = [];
      const y0 = ground(x, z);
      let bx = x,
        bz = z;
      for (let i = 0; i <= 8; i++) {
        pts.push(new THREE.Vector3(bx, y0 + 40 - i * 5, bz));
        bx = x + (Math.random() - 0.5) * 3 * (1 - i / 8); // render-only jitter
        bz = z + (Math.random() - 0.5) * 3 * (1 - i / 8);
      }
      bolt.geometry.dispose();
      bolt.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      flashT = 0.35;
    },
  };
}
