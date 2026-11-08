import * as THREE from 'three';
import { BuildKit, character } from '../assets';
import { Rng } from '../core/rng';
import { createZombieCrowd, CROWD_CLIP, CROWD_TINTS, type CrowdArchetype } from '../render/crowd';
import type { LightPresetName } from '../render/lighting';
import { QUALITY_PRESETS, type QualityTier } from '../render/quality';
import { createRenderer } from '../render/renderer';
import { buildStreet } from '../render/scenes/street';
import { bakeStatic } from '../render/staticBatch';
import { WorldView } from '../render/worldView';

/**
 * Look-dev scenes, used as visual targets and for the golden screenshot tests:
 * - `?lookdev=1`: the mockup-16 composition rebuilt with the game's own builders, lighting, camera
 *   and post-processing. Blood (mockup 16 shows it) arrives with combat in B08.
 * - `?lookdev=crowd`: the same street with an instanced, animated horde frozen at a fixed time (B05).
 */
export async function startLookdev(canvas: HTMLCanvasElement, tier: QualityTier, light: LightPresetName, mode: string): Promise<void> {
  const preset = QUALITY_PRESETS[tier];
  const renderer = createRenderer(canvas, preset);
  const view = new WorldView(renderer, preset, light, { fov: 38, pitch: 42 }, 16.5);
  const scenery = buildStreet(new BuildKit('pinewood-street'), preset.grassDensity);
  if (mode !== 'crowd') scenery.add(figures(new BuildKit('lookdev-figures')));
  view.scene.add(bakeStatic(scenery));
  view.rig.snapTo(0.4, 0.9, 0.5);
  view.resize(canvas.clientWidth, canvas.clientHeight);
  const camera = view.rig.camera;
  camera.updateMatrixWorld();
  if (mode === 'crowd') horde(view.scene, camera, preset.shadows);
  await view.initPost();

  // The scene is static: render a few frames (shadow maps, AO settle), then stop and redraw only on resize.
  let frames = 0;
  renderer.setAnimationLoop(() => {
    view.render();
    if (++frames < 5) return;
    renderer.setAnimationLoop(null);
    document.body.dataset.ready = 'true';
  });
  window.addEventListener('resize', () => {
    view.resize(canvas.clientWidth, canvas.clientHeight);
    view.render();
  });
}

/** 160 zombies on the road around the camera focus, posed at a fixed animation time. */
function horde(scene: THREE.Scene, camera: THREE.Camera, shadows: boolean): void {
  const rng = new Rng('lookdev-horde');
  const counts: [CrowdArchetype, number][] = [
    ['walker', 130],
    ['runner', 20],
    ['brute', 10],
  ];
  let eid = 0;
  for (const [archetype, n] of counts) {
    const { batch } = createZombieCrowd(archetype, n, shadows);
    scene.add(batch.object);
    for (let i = 0; i < n; i++) {
      const h = batch.add(eid++, { clip: CROWD_CLIP.shamble, speed: 0.6, tints: CROWD_TINTS[archetype] });
      batch.setTransform(h, rng.range(-14, 18), 0, rng.range(-3, 3.2), -Math.PI / 2 + rng.range(-0.6, 0.6));
    }
    batch.flush(camera, 0.73);
  }
}

/** Rook mid-swing, a walker falling, an earlier kill on the road, and the rest of the group. */
function figures(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  const place = (root: THREE.Object3D, x: number, z: number, ry: number): THREE.Object3D => {
    root.position.set(x, 0, z);
    root.rotation.y = ry;
    g.add(root);
    return root;
  };
  place(character(k, 'rook', { swing: true }).root, -2.4, 0.6, Math.PI / 2 - 0.15);
  const dying = character(k, 'walker', { shirt: '#5D6E80' });
  dying.root.children[0]?.rotation.set(-0.75, 0, 0);
  dying.root.children[0]?.position.set(0.25, -0.05, 0);
  place(dying.root, -0.9, 0.85, -Math.PI / 2);
  const corpse = place(character(k, 'walker', { shirt: '#7A6A55' }).root, 3.8, -0.9, 0.4);
  corpse.rotation.x = -Math.PI / 2 + 0.08;
  corpse.position.y = 0.22;
  place(character(k, 'walker').root, 1.6, 2.9, -Math.PI / 2 - 0.5);
  place(character(k, 'walker').root, 2.9, 0.1, -Math.PI / 2 + 0.2);
  place(character(k, 'walker').root, 5.4, 2.3, -Math.PI / 2 - 0.2);
  place(character(k, 'runner').root, 7.8, -2.6, -Math.PI / 2 + 0.3);
  return g;
}
