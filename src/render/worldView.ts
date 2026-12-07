import * as THREE from 'three';
import { CameraRig, type CameraSettings } from './cameraRig';
import { disposeObject } from './dispose';
import { SceneLighting, type LightPresetName } from './lighting';
import type { PostPipeline } from './post';
import type { QualityPreset } from './quality';
import type { Atmosphere } from './atmosphere';
import { comfort } from './comfort';
import { LOOK } from './looks';
import { BASE_EXPOSURE } from './renderer';

const FALLBACK_FOG = new THREE.Color('#1C2440');

/**
 * Everything needed to draw the world for one quality tier: scene, lighting with fitted shadows,
 * the camera rig and (High tier) lazily loaded post-processing. Shared by the game and look-dev.
 */
export class WorldView {
  readonly scene = new THREE.Scene();
  readonly lighting: SceneLighting;
  readonly rig: CameraRig;
  private post: PostPipeline | null = null;
  /**
   * Dynamic resolution without post-processing (audit fix): the scene drawn at `renderScale` into an
   * offscreen buffer and stretched over the canvas (tone mapping and colour output as usual), loaded
   * the first time the scale drops below 1. See `setRenderScale`.
   */
  private scaler: PostPipeline | null = null;
  /** Bumped when the scaler is dropped, so a load already under way doesn't install a stale one. */
  private scalerGen = 0;
  private scalerLoading = false;
  private renderScale = 1;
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
    this.post = createPostPipeline(this.renderer, this.scene, this.rig.camera, this.width, this.height, { scale: this.renderScale });
    this.dropScaler(); // post-processing scales itself
  }

  /**
   * Render scale for dynamic resolution (0.6..1; the canvas stays at its full size). The canvas is
   * never resized for it: resizing a WebGL canvas clears it, and the cleared picture can reach the
   * screen as a black frame (every time on iOS Safari, ADR 0066). Instead the scene is drawn smaller
   * offscreen and stretched over the canvas, which changes only offscreen buffers.
   */
  setRenderScale(scale: number): void {
    this.renderScale = scale;
    this.post?.setScale(scale);
    this.scaler?.setScale(scale);
    if (scale < 1 && !this.post && !this.scaler && !this.scalerLoading) void this.loadScaler();
  }

  /** Whether the last frame was drawn at a reduced scale (debug, tests). */
  get scaled(): boolean {
    return this.renderScale < 1 && (this.post !== null || this.scaler !== null);
  }

  private async loadScaler(): Promise<void> {
    const gen = this.scalerGen;
    this.scalerLoading = true;
    const mod = await import('./post').catch(() => null); // offline before it was cached: stay at full size
    if (gen !== this.scalerGen) return; // dropped meanwhile (camera change, dispose): that call started its own load
    this.scalerLoading = false;
    if (!mod || this.post || this.scaler) return; // failed (a later scale change retries), or post-processing took over
    this.scaler = mod.createPostPipeline(this.renderer, this.scene, this.rig.camera, this.width, this.height, {
      ao: false,
      samples: this.quality.antialias ? 4 : 0,
      scale: this.renderScale,
    });
  }

  private dropScaler(): void {
    this.scalerGen++;
    this.scalerLoading = false;
    this.scaler?.dispose();
    this.scaler = null;
  }

  get hasPost(): boolean {
    return this.post !== null;
  }

  /** Applies camera settings; switching mode rebinds the AO pass (it's bound to a camera). */
  setCamera(o: { mode: 'perspective' | 'orthographic'; fov: number; distance: number }): void {
    const modeChanged = o.mode !== this.rig.mode;
    this.rig.configure(o);
    if (modeChanged && this.post) void this.initPost();
    if (modeChanged && (this.scaler || this.scalerLoading)) {
      // Its render pass is bound to the old camera.
      this.dropScaler();
      if (this.renderScale < 1 && !this.post) void this.loadScaler();
    }
  }

  setPixelRatio(ratio: number): void {
    this.renderer.setPixelRatio(ratio);
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height, false);
    this.rig.resize(this.width, this.height);
    this.post?.setSize(this.width, this.height);
    this.scaler?.setSize(this.width, this.height);
  }

  /** Mist, particles and light shafts (B66), loaded lazily on tiers that have any of them. */
  private atmosphere: Atmosphere | null = null;
  private readonly bufferSize = new THREE.Vector2();

  /** Loads the atmosphere for tiers that use it. Safe to call more than once. */
  async initAtmosphere(): Promise<void> {
    const look = this.quality.look;
    if (this.atmosphere || !(look.mist > 0 || look.motes > 0 || look.shafts)) return;
    const mod = await import('./atmosphere').catch(() => null); // offline before it was cached: no atmosphere
    if (!mod || this.atmosphere) return;
    this.atmosphere = mod.createAtmosphere(this.scene, look);
  }

  /** What the atmosphere shows (debug, tests). */
  get atmosphereState(): Atmosphere['state'] | null {
    return this.atmosphere?.state ?? null;
  }

  /** Holds the wind sway at this time (look-dev goldens); null runs it on the wall clock (B66). */
  lookTime: number | null = null;
  private lastFrame = 0;

  /** Draws the frame instead of the usual path while set (B54: photo mode's looks, blur and capture). */
  override: (() => void) | null = null;

  render(): void {
    this.renderer.info.reset();
    this.lighting.update(this.rig.focusPoint, this.rig.distance * 1.5);
    this.renderer.toneMappingExposure = BASE_EXPOSURE * this.lighting.exposure; // the grade (B66)
    const now = performance.now() / 1000;
    LOOK.llTime.value = this.lookTime ?? LOOK.llTime.value + Math.min(0.1, Math.max(0, now - (this.lastFrame || now)));
    this.lastFrame = now;
    if (this.atmosphere) {
      const L = this.lighting;
      this.renderer.getDrawingBufferSize(this.bufferSize);
      this.atmosphere.update({
        hour: L.shownHour,
        weather: L.weather,
        smoke: L.smoke,
        focus: this.rig.focusPoint,
        sunDir: L.sunDir,
        fog: this.scene.fog instanceof THREE.Fog ? this.scene.fog.color : FALLBACK_FOG,
        flash: comfort.flash,
        viewHeight: this.bufferSize.y,
        fov: this.rig.camera instanceof THREE.PerspectiveCamera ? this.rig.camera.fov : 38,
      });
    }
    if (this.override) this.override();
    else if (this.post) this.post.render();
    else if (this.scaler && this.renderScale < 1) this.scaler.render();
    else this.renderer.render(this.scene, this.rig.camera);
  }

  dispose(): void {
    this.atmosphere?.dispose();
    this.post?.dispose();
    this.dropScaler();
    disposeObject(this.scene);
  }
}
