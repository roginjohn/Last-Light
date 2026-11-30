import * as THREE from 'three';
import { BuildKit } from '../../assets/kit';
import { bicycle, pickupTruck } from '../../assets/builders/vehicles';
import type { Garage, OwnedVehicle } from '../../sim/garage';
import { disposeObject } from '../dispose';

export interface GarageFx {
  update(dt: number): void;
  dispose(): void;
}

/** Spacing of vehicles parked beside the Garage, metres (across the lift). */
const PARK = 3.2;
/** A donor's paint, faded. */
const RUST = '#6d5a48';

/**
 * Vehicles on screen (B34): the first one at home sits on the Garage lift, the others are parked
 * beside it (by home without one), each drawn with the parts it has; donors not yet stripped stand
 * where they were found. Rebuilt only when the garage or its place changes.
 */
export function createGarageFx(
  scene: THREE.Scene,
  garage: Garage,
  home: { x: number; z: number },
  groundHeight: (x: number, z: number) => number,
): GarageFx {
  const root = new THREE.Group();
  root.name = 'garage-fx';
  scene.add(root);
  const kit = new BuildKit('garage-vehicles');
  let key = '';

  const model = (veh: OwnedVehicle, model: 'bicycle' | 'pickup'): THREE.Object3D => {
    const filled = new Set(Object.keys(veh.parts));
    return model === 'bicycle' ? bicycle(kit, filled) : pickupTruck(kit, filled);
  };
  const place = (o: THREE.Object3D, x: number, z: number, rot: number, lift = 0) => {
    o.position.set(x, groundHeight(x, z) + lift, z);
    o.rotation.y = rot;
    root.add(o);
  };

  const rebuild = () => {
    for (const c of [...root.children]) {
      root.remove(c);
      disposeObject(c);
    }
    const at = garage.garageAt();
    const rot = at ? at.rot * (Math.PI / 2) : 0;
    // Across the lift: the garage's depth axis.
    const ax = Math.sin(rot),
      az = Math.cos(rot);
    const ox = at?.x ?? home.x + 6,
      oz = at?.z ?? home.z + 6;
    garage.vehicles().forEach((veh, i) => {
      const def = garage.defOf(veh.vehicle);
      if (!def) return;
      const side = i === 0 ? 0 : Math.ceil(i / 2) * (i % 2 ? 1 : -1);
      place(model(veh, def.model), ox + ax * side * PARK, oz + az * side * PARK, rot, i === 0 && at ? 0.06 : 0);
    });
    for (const d of garage.donors.list()) {
      if (d.stripped) continue;
      const filled = new Set(d.def.parts.map((p) => p.slot));
      place(pickupTruck(kit, filled, RUST), d.def.x, d.def.z, d.def.rot);
    }
  };

  return {
    update: () => {
      const at = garage.garageAt();
      const next = `${garage.version()}|${at ? `${at.x},${at.z},${at.rot}` : '-'}`;
      if (next === key) return;
      key = next;
      rebuild();
    },
    dispose: () => {
      for (const c of [...root.children]) disposeObject(c);
      scene.remove(root);
    },
  };
}
