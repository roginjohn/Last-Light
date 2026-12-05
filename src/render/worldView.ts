import * as THREE from 'three';
import { CameraRig, type CameraSettings } from './cameraRig';
import { disposeObject } from './dispose';
import { SceneLighting, type LightPresetName } from './lighting';
import type { PostPipeline } from './post';
import type { QualityPreset } from './quality';

/**
 * Everything needed to draw the world for one quality tier: scene, lighting with fitted shadows,
 * the camera rig and (High tier) lazily loaded post-processing. Shared by the game and look-dev.
 */
export class WorldView {
  readonly scene = new THREE.Scene();
  readonly lighting: SceneLighting;
  readonly rig: CameraRig;
  private post: PostPipeline | null = null;
  private width = 1;
  private height = 1;

  constructor(
    readonly renderer: THREE.WebGLRenderer,
    readonly quality: QualityPreset,
    light: LightPresetName,
    camera: Partial<CameraSettings> = {},
    distance?: number,
  ) {
    this.lighting = new SceneLighting(this.scene, quality, light);
    this.rig = new CameraRig(camera, distance);
  }

  /** Loads post-processing for tiers that use it. Safe to call more than once. */
  async initPost(): Promise<void> {
    if (!this.quality.ambientOcclusion) return;
    const { createPostPipeline } = await import('./post');
    this.post?.dispose();
    this.post = createPostPipeline(this.renderer, this.scene, this.rig.camera, this.width, this.height);
  }

  get hasPost(): boolean {
    return this.post !== null;
  }

  /** Applies camera settings; switching mode rebinds the AO pass (it's bound to a camera). */
  setCamera(o: { mode: 'perspective' | 'orthographic'; fov: number; distance: number }): void {
    const modeChanged = o.mode !== this.rig.mode;
    this.rig.configure(o);
    if (modeChanged && this.post) void this.initPost();
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height, false);
    this.rig.resize(this.width, this.height);
    this.post?.setSize(this.width, this.height);
  }

  /** Draws the frame instead of the usual path while set (B54: photo mode's looks, blur and capture). */
  override: (() => void) | null = null;

  render(): void {
    this.renderer.info.reset();
    this.lighting.update(this.rig.focusPoint, this.rig.distance * 1.5);
    if (this.override) this.override();
    else if (this.post) this.post.render();
    else this.renderer.render(this.scene, this.rig.camera);
  }

  dispose(): void {
    this.post?.dispose();
    disposeObject(this.scene);
  }
}
