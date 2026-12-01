import * as THREE from 'three';
import { bicycle, motorbike, motorboat, pickupTruck, raft, rowboat, trailer } from '../../assets/builders/vehicles';
import { BuildKit } from '../../assets/kit';
import type { Garage } from '../../sim/garage';
import type { Driving } from '../../sim/vehicles';
import type { RenderBridge } from '../bridge';
import { disposeObject } from '../dispose';
import { bakeStatic } from '../staticBatch';

const MODELS = { bicycle, motorbike, pickup: pickupTruck, trailer, raft, rowboat, motorboat } as const;
/** Headlight strength (the spot light the driven vehicle carries). */
const BEAM = 26;

/**
 * Vehicles in the world (B35): each one's entity is drawn by the render bridge as a holder whose
 * model is rebuilt when its parts change, tilted to the ground under its axles. The vehicle being
 * driven carries the one headlight spot (always in the scene, dark when off, so toggling it never
 * recompiles materials).
 */
export function createVehicleRender(
  scene: THREE.Scene,
  bridge: RenderBridge,
  garage: Garage,
  driving: Driving,
  groundHeight: (x: number, z: number) => number,
): { update(): void } {
  const kit = new BuildKit('vehicles');
  let byEid = new Map<number, number>(),
    seen = -1;
  const uidOf = (eid: number) => {
    if (seen !== driving.version()) {
      seen = driving.version();
      byEid = new Map(
        garage.vehicles().flatMap((v) => {
          const c = driving.car(v.uid);
          return c ? [[c.eid, v.uid] as const] : [];
        }),
      );
    }
    return byEid.get(eid);
  };

  const beam = new THREE.SpotLight('#ffe7b0', 0, 30, 0.5, 0.5, 1.2);
  beam.castShadow = false;
  scene.add(beam, beam.target);

  bridge.register(
    'vehicle',
    () => {
      const g = new THREE.Group();
      g.rotation.order = 'YXZ';
      g.name = 'vehicle';
      return g;
    },
    (obj, eid) => {
      const uid = uidOf(eid);
      const veh = uid !== undefined ? garage.vehicles().find((v) => v.uid === uid) : undefined;
      const def = veh && garage.defOf(veh.vehicle);
      if (!veh || !def?.handling) return;
      const filled = Object.entries(veh.parts).filter(([, f]) => f.durability > 0);
      const sig = `${veh.vehicle}|${filled
        .map(([s]) => s)
        .sort()
        .join(',')}`;
      if (obj.userData.sig !== sig) {
        for (const c of [...obj.children]) {
          obj.remove(c);
          disposeObject(c);
        }
        const model = bakeStatic(MODELS[def.model](kit, new Set(filled.map(([s]) => s)))); // a mesh per material
        model.rotation.y = -Math.PI / 2; // built along +x; the vehicle's heading is +z
        obj.add(model);
        obj.userData.sig = sig;
      }
      // A boat (B36) rides the swell: its roll comes from the sim's hull; a land vehicle follows the ground.
      const float = def.handling.draft ? driving.car(veh.uid)?.float : undefined;
      if (float) {
        obj.rotation.x = 0;
        obj.rotation.z = float.roll;
      } else tilt(obj, def.handling.length, def.handling.width, groundHeight);
    },
  );

  return {
    update() {
      const uid = driving.driving();
      const c = uid !== null ? driving.car(uid) : null;
      beam.intensity = c?.lights ? BEAM : 0;
      if (!c?.lights) return;
      const fx = Math.sin(c.heading),
        fz = Math.cos(c.heading);
      const y = groundHeight(c.x, c.z);
      beam.position.set(c.x + fx * 2, y + 1.2, c.z + fz * 2);
      beam.target.position.set(c.x + fx * 14, y, c.z + fz * 14);
    },
  };
}

/** Pitch and roll from the ground under the front and back axles and either side (render only). */
function tilt(obj: THREE.Object3D, length: number, width: number, ground: (x: number, z: number) => number): void {
  const h = obj.rotation.y,
    x = obj.position.x,
    z = obj.position.z;
  const fx = Math.sin(h) * (length / 2),
    fz = Math.cos(h) * (length / 2);
  const rx = Math.cos(h) * (width / 2),
    rz = -Math.sin(h) * (width / 2);
  obj.rotation.x = -Math.atan2(ground(x + fx, z + fz) - ground(x - fx, z - fz), length);
  obj.rotation.z = Math.atan2(ground(x + rx, z + rz) - ground(x - rx, z - rz), width);
}
