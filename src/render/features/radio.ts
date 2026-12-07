import * as THREE from 'three';
import { radioBench, supplyCrate } from '../../assets/builders/stations';
import { BuildKit } from '../../assets/kit';
import { addPieceModels } from './base';
import type { Radio } from '../../sim/radio';

/** How long the crate takes to come down (s) and from how high (m). */
const FALL = 2.2;
const FALL_FROM = 28;
const PUFFS = 14;
const SMOKE_HEIGHT = 16;

export interface RadioFx {
  update(dt: number): void;
  dispose(): void;
}

/**
 * The supply drop on screen (B25): the crate falls in under its parachute when it lands, and a red
 * smoke column rises from it (seen from far off) until it's emptied. The radio bench's model comes
 * with this chunk too (B63: out of startup).
 */
export function createRadioFx(scene: THREE.Scene, radio: Radio, groundHeight: (x: number, z: number) => number): RadioFx {
  addPieceModels({ radio: radioBench });
  const root = new THREE.Group();
  root.name = 'radio-fx';
  root.visible = false;
  scene.add(root);
  const model = supplyCrate(new BuildKit('radio-visuals'));
  root.add(model);

  const smokeMat = new THREE.MeshBasicMaterial({ color: '#d0503c', transparent: true, opacity: 0.45, depthWrite: false });
  const smoke = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), smokeMat, PUFFS);
  smoke.frustumCulled = false;
  root.add(smoke);
  const m = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    p = new THREE.Vector3(),
    s = new THREE.Vector3();

  let site = '',
    landedAt = -1,
    time = 0;
  return {
    update(dt) {
      time += dt;
      const d = radio.drop();
      if (!d?.landed) {
        root.visible = false;
        landedAt = -1;
        return;
      }
      if (d.site !== site || landedAt < 0) {
        site = d.site;
        // Already down when we first see it (a reload): no fall.
        landedAt = landedAt < 0 && d.opened ? time - FALL : time;
      }
      root.visible = true;
      const y = groundHeight(d.x, d.z);
      root.position.set(d.x, y, d.z);
      const t = Math.min(1, (time - landedAt) / FALL);
      model.position.y = (1 - t) * (1 - t) * FALL_FROM;
      model.rotation.z = (1 - t) * Math.sin(time * 3) * 0.15;
      // Smoke: puffs rising and spreading on a loop, from the moment it's down.
      const rising = t >= 1;
      for (let i = 0; i < PUFFS; i++) {
        const k = (((time * 0.18 + i / PUFFS) % 1) + 1) % 1;
        const r = rising ? 0.35 + k * 1.6 : 0;
        p.set(Math.sin(i * 2.3 + time * 0.3) * k * 1.4, 0.9 + k * SMOKE_HEIGHT, Math.cos(i * 1.7) * k * 1.2);
        s.setScalar(r);
        smoke.setMatrixAt(i, m.compose(p, q, s));
      }
      smoke.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      scene.remove(root);
      smoke.geometry.dispose();
      smokeMat.dispose();
    },
  };
}
