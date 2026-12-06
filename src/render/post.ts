import type * as THREE from 'three';
import { HalfFloatType, WebGLRenderTarget } from 'three';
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
  /**
   * Dynamic resolution (audit fix): the passes draw at `scale` × the canvas's size and the output pass
   * stretches the result over the whole canvas. Only the pipeline's own buffers are resized: the
   * canvas keeps its size, so a scale change never clears what is on screen.
   */
  setScale(scale: number): void;
  dispose(): void;
}

export interface PostOptions {
  /** Ambient occlusion (the High tier's look). Default true. */
  ao?: boolean;
  /** Passes after the colour output, in display colours (B54: photo mode's blur and looks). */
  after?: readonly Pass[];
  /** MSAA samples for the composer's buffers (the canvas's own antialiasing is bypassed). Default 0. */
  samples?: number;
  /** Render scale to start at (see `PostPipeline.setScale`). Default 1. */
  scale?: number;
}

/**
 * High-tier post-processing: ambient occlusion (GTAO) for contact shading, then tone mapping and
 * colour output (OutputPass), then any `after` passes. Loaded lazily, so Low/Medium never download it
 * (photo mode, B54, loads it on every tier for its own chain, with AO only where the tier has it).
 */
export function createPostPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  width: number,
  height: number,
  opts: PostOptions = {},
): PostPipeline {
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: opts.samples ?? 0 });
  const composer = new EffectComposer(renderer, target);
  let scale = opts.scale ?? 1,
    w = width,
    h = height;
  const fit = (): void => {
    composer.setPixelRatio(renderer.getPixelRatio() * scale);
    composer.setSize(w, h);
  };
  fit();
  composer.addPass(new RenderPass(scene, camera));
  let ao: GTAOPass | null = null;
  if (opts.ao ?? true) {
    ao = new GTAOPass(scene, camera, width, height);
    ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1, scale: 1 });
    ao.blendIntensity = 0.85;
    const visibility = new AoVisibility(scene);
    composer.addPass(visibility.hide);
    composer.addPass(ao);
    composer.addPass(visibility.show);
  }
  composer.addPass(new OutputPass());
  for (const p of opts.after ?? []) composer.addPass(p);
  return {
    render: () => composer.render(),
    setSize: (width, height) => {
      w = width;
      h = height;
      fit();
    },
    setScale: (s) => {
      if (s === scale) return;
      scale = s;
      fit();
    },
    dispose: () => {
      ao?.dispose();
      for (const p of opts.after ?? []) p.dispose();
      composer.dispose();
    },
  };
}
