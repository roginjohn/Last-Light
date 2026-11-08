import * as THREE from 'three';
import type { QualityPreset } from './quality';

/**
 * B02 test stage: ground, path, a few pines, golden-hour sun with shadows, haze.
 * The real world (terrain, tiles, mockup-16 look) arrives in B03 and B22.
 */
const PALETTE = { grass: '#7A9553', dirt: '#8A6A47', pine: '#4F6E3C', sky: '#E9D8BE', sun: '#FFD9A6' };

export interface Stage {
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
}

export function createStage(preset: QualityPreset): Stage {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.sky);
  scene.fog = new THREE.Fog(PALETTE.sky, 18, 48);

  scene.add(new THREE.HemisphereLight('#F2DCC0', '#5E4B38', 1.0));
  const sun = new THREE.DirectionalLight(PALETTE.sun, 3);
  sun.position.set(10, 9, 3);
  sun.castShadow = preset.shadows;
  sun.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 40 });
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(40, 48).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: PALETTE.grass, roughness: 1 }),
  );
  ground.receiveShadow = true;
  const path = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.04, 20), new THREE.MeshStandardMaterial({ color: PALETTE.dirt, roughness: 1 }));
  path.position.set(0, 0.02, 2);
  path.receiveShadow = true;
  scene.add(ground, path);

  const pineMat = new THREE.MeshStandardMaterial({ color: PALETTE.pine, flatShading: true, roughness: 0.9 });
  for (const [x, z, s] of [
    [-6, -4, 1.2],
    [5, -6, 1.4],
    [-7.5, 4, 1],
    [7, 2.5, 1.1],
    [-2, -10, 1.3],
    [10, -9, 1.2],
  ] as const) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.9 * s, 2.6 * s, 7), pineMat);
    cone.position.set(x, 1.3 * s, z);
    cone.castShadow = true;
    scene.add(cone);
  }
  return { scene, sun };
}

/** Disposes every geometry and material in the scene (BUILD_PLAN.md §5.5: dispose on unload). */
export function disposeScene(scene: THREE.Scene): void {
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      const m = o.material as THREE.Material | THREE.Material[];
      for (const mat of Array.isArray(m) ? m : [m]) mat.dispose();
    }
  });
}
