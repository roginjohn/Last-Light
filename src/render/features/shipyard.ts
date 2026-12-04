import * as THREE from 'three';
import { BuildKit, at, box } from '../../assets/kit';
import type { Content } from '../../content';
import type { Shipyard } from '../../sim/shipyard';
import { disposeObject } from '../dispose';
import { bakeStatic } from '../staticBatch';
import { vehicleModel } from './vehicleModel';

/** The hulk's paint before it's done: old, faded. */
const RUST = '#6d5a48';
/** The cradle it stands on (m): the slipway prop's top. */
const CRADLE = 0.6;

/**
 * The shipyard's hulk (B49): the trawler on the slipway with what's been done to it (bare ribs, then
 * the hull, the engine, the wheelhouse), and a work lamp burning while a stage is underway. Rebuilt
 * only when the yard changes; gone once it's launched (the driving render draws it from then on).
 */
export function createShipyardFx(
  scene: THREE.Scene,
  content: Content,
  yard: Shipyard,
  groundHeight: (x: number, z: number) => number,
): { update(): void } {
  const y = content.balance.shipyard;
  const root = new THREE.Group();
  root.name = 'shipyard-fx';
  scene.add(root);
  const kit = new BuildKit('shipyard');
  let version = -1;

  const rebuild = () => {
    for (const c of [...root.children]) {
      root.remove(c);
      disposeObject(c);
    }
    if (!y || yard.launched()) return;
    const filled = new Set(y.stages.slice(0, yard.done()).flatMap((st) => Object.keys(st.parts)));
    const g = new THREE.Group();
    g.add(vehicleModel(kit, 'trawler', filled, RUST));
    if (yard.working()) {
      // A work lamp on a pole beside the hull, and the tools left out.
      g.add(at(kit.mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6), '#3b3f42'), 0, 1.6, 2.6));
      g.add(at(kit.mesh(box(0.35, 0.25, 0.25), '#f4e2b0', { emissive: '#ffd27a', emissiveIntensity: 1.2 }), 0, 3.25, 2.45));
      g.add(at(kit.mesh(box(0.8, 0.35, 0.45), '#8a3b2e'), 1.6, 0.18, 2.4));
    }
    const o = bakeStatic(g);
    o.position.set(y.hulk.x, groundHeight(y.hulk.x, y.hulk.z) + CRADLE, y.hulk.z);
    o.rotation.y = y.hulk.rot;
    root.add(o);
  };

  return {
    update: () => {
      if (yard.version() === version) return;
      version = yard.version();
      rebuild();
    },
  };
}
