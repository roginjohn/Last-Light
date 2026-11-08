import * as THREE from 'three';
import { BuildKit } from '../assets';
import { CONTENT } from '../content';
import { FeatureFlags } from '../core/flags';
import { FixedStepClock } from '../core/fixedStep';
import { lerp } from '../core/math';
import { clampDelta } from '../core/time';
import { attachInput, InputState } from '../platform/input';
import { RenderBridge } from '../render/bridge';
import { extractColliders } from '../render/colliders';
import type { CameraMode } from '../render/cameraRig';
import { screenToWorldMove } from '../render/cameraMath';
import type { LightPresetName } from '../render/lighting';
import { QUALITY_PRESETS, type QualityTier } from '../render/quality';
import { createRenderer } from '../render/renderer';
import { buildStreet } from '../render/scenes/street';
import { bakeStatic } from '../render/staticBatch';
import { WorldView } from '../render/worldView';
import { Simulation } from '../sim/simulation';
import { createPauseOverlay } from '../ui/pauseScreen';
import type { FeatureModule, FrameInput } from './featureModule';
import { ScreenStack, type Screen } from './screens';

export interface GameOptions {
  seed: number | string;
  tier: QualityTier;
  light: LightPresetName;
  flagOverrides?: string | null;
  /** Content spawn groups to place; default ["street-demo"]. */
  spawnGroups?: readonly string[];
}

/** Live numbers for the debug overlay and the perf scenes. */
export interface GameStats {
  fps: number;
  frameMs: number;
  simMsPerTick: number;
  ticksLastFrame: number;
  /** Frames rendered since start (tests wait on this, not on ticks: a slow GPU renders fewer frames). */
  frame: number;
  tick: number;
  drawCalls: number;
  triangles: number;
  entities: number;
  /** Visuals on screen, and pooled visuals built so far (BUILD_PLAN.md §3.5). */
  visuals: { live: number; created: number; free: number; instances: number; instancesVisible: number };
  tier: QualityTier;
  light: LightPresetName;
  camera: { mode: CameraMode; distance: number };
  postProcessing: boolean;
  seed: string;
  paused: boolean;
  features: string[];
  /** World position of the camera's focus entity. */
  focus: { x: number; z: number };
  /** Values features publish for debugging and tests (e.g. "player.stamina"). */
  debug: Record<string, number | string | boolean>;
}

/**
 * Composes the game: simulation, world view, input, screens and feature modules, and runs the
 * fixed-step loop (BUILD_PLAN.md §3.2): input → sim ticks → bridge sync → camera → render.
 */
export class Game {
  readonly sim: Simulation;
  readonly flags: FeatureFlags;
  readonly screens: ScreenStack;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly view: WorldView;
  private readonly bridge: RenderBridge;
  private readonly clock = new FixedStepClock();
  private readonly timer = new THREE.Timer();
  private readonly input = new InputState();
  private readonly features: FeatureModule[];
  private readonly detach: (() => void)[] = [];
  private readonly pauseScreen: Screen;
  private focusEntity = -1;
  private readonly debugReaders = new Map<string, () => number | string | boolean>();
  private readonly stats: GameStats;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    modules: readonly FeatureModule[],
    opts: GameOptions,
  ) {
    const preset = QUALITY_PRESETS[opts.tier];
    this.renderer = createRenderer(canvas, preset);
    this.view = new WorldView(this.renderer, preset, opts.light);
    const street = buildStreet(new BuildKit('pinewood-street'), preset.grassDensity);
    this.sim = new Simulation(opts.seed);
    this.sim.collision.addBoxes(extractColliders(street));
    this.debugReaders.set('world.colliders', () => this.sim.collision.size);
    this.view.scene.add(bakeStatic(street));
    this.bridge = new RenderBridge(this.view.scene, this.sim);

    this.flags = new FeatureFlags(Object.fromEntries(modules.map((m) => [m.id, m.defaultEnabled])));
    this.flags.applyOverrides(opts.flagOverrides);
    this.features = modules.filter((m) => this.flags.isEnabled(m.id));
    for (const m of this.features)
      m.install({
        sim: this.sim,
        content: CONTENT,
        bridge: this.bridge,
        quality: preset,
        spawnGroups: opts.spawnGroups ?? ['street-demo'],
        setCameraFocus: (eid) => (this.focusEntity = eid),
        cameraFocus: () => this.focusPosition(),
        debugValue: (key, read) => this.debugReaders.set(key, read),
      });

    const overlay = createPauseOverlay();
    this.pauseScreen = { id: 'pause', pausesSim: true, onEnter: overlay.show, onExit: overlay.hide };
    this.screens = new ScreenStack(() => this.clock.reset());
    this.screens.push({ id: 'game', pausesSim: false });

    this.stats = {
      fps: 0,
      frameMs: 0,
      simMsPerTick: 0,
      ticksLastFrame: 0,
      frame: 0,
      tick: 0,
      drawCalls: 0,
      triangles: 0,
      entities: 0,
      visuals: { live: 0, created: 0, free: 0, instances: 0, instancesVisible: 0 },
      tier: opts.tier,
      light: opts.light,
      camera: { mode: this.view.rig.mode, distance: this.view.rig.distance },
      postProcessing: false,
      seed: String(opts.seed),
      paused: false,
      features: this.features.map((m) => m.id),
      focus: { x: 0, z: 0 },
      debug: {},
    };
  }

  start(): void {
    const onResize = (): void => this.resize();
    window.addEventListener('resize', onResize);
    this.detach.push(() => window.removeEventListener('resize', onResize), attachInput(this.input));
    const onHidden = (): void => {
      if (document.visibilityState === 'hidden' && !this.screens.has('pause')) this.screens.push(this.pauseScreen);
    };
    document.addEventListener('visibilitychange', onHidden);
    this.detach.push(() => document.removeEventListener('visibilitychange', onHidden));
    this.timer.connect(document);
    this.resize();
    const T = this.sim.c.Transform;
    if (this.focusEntity >= 0) this.view.rig.snapTo(T.x[this.focusEntity] ?? 0, T.z[this.focusEntity] ?? 0);
    void this.view.initPost();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  getStats(): Readonly<GameStats> {
    for (const [key, read] of this.debugReaders) this.stats.debug[key] = read();
    return this.stats;
  }

  /** Adds camera shake (0..1). Combat uses this from B08; the debug overlay exposes it for testing. */
  addCameraTrauma(amount: number): void {
    this.view.rig.addTrauma(amount);
  }

  private frame(): void {
    const t0 = performance.now();
    this.timer.update();
    const dt = clampDelta(this.timer.getDelta());

    if (this.input.wasPressed('pause')) this.screens.toggle(this.pauseScreen);
    if (this.input.wasPressed('toggleCamera')) this.view.toggleCameraMode();
    const zoom = this.input.zoomSteps();
    if (zoom) this.view.rig.zoom(zoom);

    let ticks = 0;
    let simMs = 0;
    if (!this.screens.simPaused) {
      const axis = this.input.moveAxis();
      const frameInput: FrameInput = {
        move: screenToWorldMove(axis.x, axis.y, this.view.rig.settings.yaw),
        sprint: this.input.isHeld('sprint'),
        crouch: this.input.wasPressed('crouch'),
        dodge: this.input.wasPressed('dodge'),
      };
      for (const m of this.features) m.onInput?.(frameInput, this.sim);
      ticks = this.clock.advance(dt);
      const s0 = performance.now();
      for (let i = 0; i < ticks; i++) this.sim.step();
      simMs = performance.now() - s0;
    }

    this.followFocus(dt);
    this.view.rig.camera.updateMatrixWorld();
    this.bridge.sync(this.clock.alpha, this.view.rig.camera);
    this.view.render();
    this.input.endFrame();
    this.updateStats(dt, ticks, simMs, performance.now() - t0);
  }

  private readonly focusPos = { x: 0, z: 0 };
  private focusPosition(): { x: number; z: number } | null {
    const e = this.focusEntity;
    if (e < 0) return null;
    this.focusPos.x = this.sim.c.Transform.x[e] ?? 0;
    this.focusPos.z = this.sim.c.Transform.z[e] ?? 0;
    return this.focusPos;
  }

  private followFocus(dt: number): void {
    const e = this.focusEntity;
    if (e < 0) return this.view.rig.update(0, 0, 0, 0, dt);
    const { Transform: T, Velocity: V } = this.sim.c;
    const paused = this.screens.simPaused;
    // Follow the interpolated position (what's on screen), not the 20 Hz tick position: following
    // the tick position makes the camera step at 20 Hz, which reads as jitter on high-refresh screens.
    const a = this.clock.alpha;
    const x = lerp(T.px[e] ?? 0, T.x[e] ?? 0, a),
      z = lerp(T.pz[e] ?? 0, T.z[e] ?? 0, a);
    this.view.rig.update(x, z, paused ? 0 : (V.x[e] ?? 0), paused ? 0 : (V.z[e] ?? 0), dt);
  }

  private updateStats(dt: number, ticks: number, simMs: number, frameMs: number): void {
    const s = this.stats;
    if (dt > 0) s.fps = s.fps ? s.fps * 0.9 + (1 / dt) * 0.1 : 1 / dt;
    s.frameMs = s.frameMs * 0.9 + frameMs * 0.1;
    if (ticks > 0) s.simMsPerTick = s.simMsPerTick * 0.8 + (simMs / ticks) * 0.2;
    s.ticksLastFrame = ticks;
    s.frame++;
    s.tick = this.sim.tick;
    s.drawCalls = this.renderer.info.render.calls;
    s.triangles = this.renderer.info.render.triangles;
    s.entities = this.sim.entityCount();
    const pool = this.bridge.pool.stats;
    s.visuals.live = this.bridge.visualCount;
    s.visuals.created = pool.created;
    s.visuals.free = pool.free;
    const inst = this.bridge.instanceStats;
    s.visuals.instances = inst.instances;
    s.visuals.instancesVisible = inst.visible;
    s.paused = this.screens.simPaused;
    s.camera.mode = this.view.rig.mode;
    s.camera.distance = this.view.rig.distance;
    s.postProcessing = this.view.hasPost;
    if (this.focusEntity >= 0) {
      s.focus.x = this.sim.c.Transform.x[this.focusEntity] ?? 0;
      s.focus.z = this.sim.c.Transform.z[this.focusEntity] ?? 0;
    }
  }

  private resize(): void {
    this.view.resize(this.canvas.clientWidth, this.canvas.clientHeight);
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    for (const d of this.detach.splice(0)) d();
    this.timer.dispose();
    this.bridge.dispose();
    this.view.dispose();
    this.renderer.dispose();
  }
}
