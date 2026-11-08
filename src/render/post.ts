import type * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';

/**
 * GTAO renders its depth/normal buffer with one override material, which can't run custom vertex
 * shaders. Crowds (rigid-part skinning), particles and transparent decals would go in with the
 * wrong shape (crowd parts collapse at the feet) and leave dark AO ghosts (B09 fix). These two
 * no-op passes around GTAO hide objects marked `userData.noAO` while it runs.
 */
class AoVisibility {
  private readonly hidden: THREE.Object3D[] = [];
  constructor(private readonly scene: THREE.Scene) {}

  readonly hide = new (class extends Pass {
    constructor(private readonly owner: AoVisibility) {
      super();
      this.needsSwap = false;
    }
    override render(): void {
      this.owner.scene.traverse((o) => {
        if (o.visible && o.userData.noAO) {
          o.visible = false;
          this.owner.hidden.push(o);
        }
      });
    }
  })(this);

  readonly show = new (class extends Pass {
    constructor(private readonly owner: AoVisibility) {
      super();
      this.needsSwap = false;
    }
    override render(): void {
      for (const o of this.owner.hidden) o.visible = true;
      this.owner.hidden.length = 0;
    }
  })(this);
}

export interface PostPipeline {
  render(): void;
  setSize(width: number, height: number): void;
  dispose(): void;
}

/**
 * High-tier post-processing: ambient occlusion (GTAO) for contact shading, then tone mapping and
 * colour output (OutputPass must be last). Loaded lazily, so Low/Medium never download it.
 */
export function createPostPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  width: number,
  height: number,
): PostPipeline {
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(width, height);
  composer.addPass(new RenderPass(scene, camera));
  const ao = new GTAOPass(scene, camera, width, height);
  ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1, scale: 1 });
  ao.blendIntensity = 0.85;
  const visibility = new AoVisibility(scene);
  composer.addPass(visibility.hide);
  composer.addPass(ao);
  composer.addPass(visibility.show);
  composer.addPass(new OutputPass());
  return {
    render: () => composer.render(),
    setSize: (w, h) => composer.setSize(w, h),
    dispose: () => {
      ao.dispose();
      composer.dispose();
    },
  };
}
