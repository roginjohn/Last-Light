import * as THREE from 'three';
import { BuildKit } from '../../assets/kit';
import { dockSlip, garageLift } from '../../assets/builders/workshop';
import type { Garage } from '../../sim/garage';
import { disposeObject } from '../dispose';
import { bakeStatic } from '../staticBatch';
import { addPieceModels } from './base';
import { vehicleModel } from './vehicleModel';

export interface GarageFx {
  update(dt: number): void;
  dispose(): void;
}

/** A donor's paint, faded. */
const RUST = '#6d5a48';

/**
 * Donors in the world (B34): each one not yet stripped stands where it was found, on its rims with
 * whatever parts are left on it. Owned vehicles are drawn by the driving render (B35). Rebuilt only
 * when the donors change.
 */
export function createGarageFx(scene: THREE.Scene, garage: Garage, groundHeight: (x: number, z: number) => number): GarageFx {
  addPieceModels({ garage: garageLift, dock: dockSlip }); // the workshop's pieces (B63: out of startup)
  const root = new THREE.Group();
  root.name = 'garage-fx';
  scene.add(root);
  const kit = new BuildKit('garage-donors');
  let version = -1;

  const rebuild = () => {
    for (const c of [...root.children]) {
      root.remove(c);
      disposeObject(c);
    }
    for (const d of garage.donors.list()) {
      if (d.stripped) continue;
      const model = garage.defOf(d.def.vehicle)?.model ?? 'pickup';
      const filled = new Set(d.def.parts.map((p) => p.slot));
      // Baked into a mesh per material: a few draws and uploads, not one per part.
      const o = bakeStatic(vehicleModel(kit, model, filled, model === 'pickup' || model === 'van' ? RUST : undefined));
      o.position.set(d.def.x, groundHeight(d.def.x, d.def.z), d.def.z);
      o.rotation.y = d.def.rot;
      root.add(o);
    }
  };

  return {
    update: () => {
      if (garage.donors.version() === version) return;
      version = garage.donors.version();
      rebuild();
    },
    dispose: () => {
      for (const c of [...root.children]) disposeObject(c);
      scene.remove(root);
    },
  };
}
