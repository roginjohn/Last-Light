import * as THREE from 'three';
import { clampDelta } from '../core/time';

/**
 * B01 placeholder scene: proves the renderer, lighting, shadows, tone mapping and the
 * render loop work on the target browser. Replaced by the real engine in B02/B03.
 */
export interface HelloScene {
  dispose(): void;
}

const PALETTE = { grass: '#7A9553', grassDark: '#6C8749', dirt: '#8A6A47', orange: '#E8761C', sky: '#E9D8BE', sun: '#FFD9A6' };

export function startHelloScene(canvas: HTMLCanvasElement): HelloScene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.sky);
  scene.fog = new THREE.Fog(PALETTE.sky, 14, 40);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 100);
  camera.position.set(9, 8.5, 9);
  camera.lookAt(0, 0.6, 0);

  scene.add(new THREE.HemisphereLight('#F2DCC0', '#5E4B38', 1.0));
  const sun = new THREE.DirectionalLight(PALETTE.sun, 3);
  sun.position.set(8, 7, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(30, 48).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: PALETTE.grass, roughness: 1 }),
  );
  ground.receiveShadow = true;
  scene.add(ground);
  const path = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.04, 12), new THREE.MeshStandardMaterial({ color: PALETTE.dirt, roughness: 1 }));
  path.position.set(0, 0.02, 3);
  path.receiveShadow = true;
  scene.add(path);

  const box = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 1.2, 1.2),
    new THREE.MeshStandardMaterial({ color: PALETTE.orange, roughness: 0.6, flatShading: true }),
  );
  box.position.y = 0.9;
  box.castShadow = true;
  scene.add(box);

  const pines: THREE.Mesh[] = [];
  const coneMat = new THREE.MeshStandardMaterial({ color: '#4F6E3C', flatShading: true, roughness: 0.9 });
  for (const [x, z, s] of [
    [-4, -3, 1.2],
    [3.5, -4.5, 1.4],
    [-5.5, 2.5, 1],
    [5, 1.5, 1.1],
  ] as const) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.9 * s, 2.6 * s, 7), coneMat);
    cone.position.set(x, 1.3 * s, z);
    cone.castShadow = true;
    scene.add(cone);
    pines.push(cone);
  }

  const resize = (): void => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(h, 1);
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  const timer = new THREE.Timer();
  timer.connect(document);
  renderer.setAnimationLoop(() => {
    timer.update();
    const dt = clampDelta(timer.getDelta());
    box.rotation.y += dt * 0.6;
    renderer.render(scene, camera);
  });

  return {
    dispose(): void {
      renderer.setAnimationLoop(null);
      window.removeEventListener('resize', resize);
      timer.dispose();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
      renderer.dispose();
    },
  };
}
