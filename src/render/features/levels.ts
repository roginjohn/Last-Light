import * as THREE from 'three';
import { BuildKit } from '../../assets/kit';
import { bunkhouse, decor, medStation, safehouse, watchtower } from '../../assets/builders/levels';
import type { Content } from '../../content';
import type { BaseLevels } from '../../sim/levels';
import { disposeObject } from '../dispose';
import { ditherAll } from '../dither';
import { bakeStatic } from '../staticBatch';
import { addPieceModels } from './base';

/**
 * Base levels on screen (B51): the safehouse in the yard, rebuilt as the base levels up (a porch,
 * shutters, cladding and solar, the second floor and the roof mast, its light blinking), and the
 * new pieces' models (the bunkhouse, the watchtower, the med station and the decor). Loads in its
 * own chunk with the levels.
 */
export function createLevelsFx(
  scene: THREE.Scene,
  content: Content,
  levels: BaseLevels,
  groundHeight: (x: number, z: number) => number,
): { update(dt: number): void } {
  const S = content.balance.levels?.safehouse ?? { x: 0, z: 0, w: 4, d: 2.6, rot: 0 };
  const kit = new BuildKit('levels');
  addPieceModels({
    bunkhouse: (k, d) => bunkhouse(k, d),
    watchtower: (k, d) => watchtower(k, d),
    med: (k, d) => medStation(k, d),
    bench: (k, d) => decor(k, 'bench', d),
    planter: (k, d) => decor(k, 'planter', d),
    flag: (k, d) => decor(k, 'flag', d),
    'picnic-table': (k, d) => decor(k, 'picnic-table', d),
    'string-lights': (k, d) => decor(k, 'string-lights', d),
    chimes: (k, d) => decor(k, 'chimes', d),
  });
  const root = new THREE.Group();
  root.name = 'safehouse';
  scene.add(root);
  let version = -1,
    t = 0;
  let light: THREE.Mesh | null = null;

  const rebuild = () => {
    for (const c of [...root.children]) {
      root.remove(c);
      disposeObject(c);
    }
    const built = safehouse(kit, levels.level(), S.w, S.d);
    // One draw per surface (a phone's night budget): the mast's light stays apart, to blink.
    built.updateMatrixWorld(true);
    light = (built.getObjectByName('mast-light') as THREE.Mesh | undefined) ?? null;
    if (light) {
      const world = light.matrixWorld.clone();
      light.removeFromParent();
      world.decompose(light.position, light.quaternion, light.scale);
    }
    const g = bakeStatic(built);
    if (light) g.add(light);
    ditherAll(g); // see-through when it stands between Rook and the camera, like the walls
    g.position.set(S.x, groundHeight(S.x, S.z), S.z);
    g.rotation.y = S.rot;
    root.add(g);
  };

  return {
    update(dt) {
      t += dt;
      if (levels.version() !== version) {
        version = levels.version();
        rebuild();
      }
      // The mast's light blinks: on a third of each two seconds.
      if (light) light.visible = t % 2 < 0.7;
    },
  };
}
