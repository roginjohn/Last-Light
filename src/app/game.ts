import * as THREE from 'three';
import { BuildKit } from '../assets';
import { CONTENT } from '../content';
import { FeatureFlags } from '../core/flags';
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
import { buildStreet, streetHeight } from '../render/scenes/street';
import { bakeStatic } from '../render/staticBatch';
import { WorldView } from '../render/worldView';
import { Simulation } from '../sim/simulation';
import type { FeatureModule, FrameInput, TimeStart } from './featureModule';
import { DEFAULT_SETTINGS, type Settings } from '../core/settings';
import { GameUi } from './gameUi';
import { SimDriver } from './simDriver';
import { ScreenStack } from './screens';

export interface GameOptions {
  seed: number | string;
  tier: QualityTier;
  light: LightPresetName;
  flagOverrides?: string | null;
  /** Content spawn groups to place; default ["street-demo"]. */
  spawnGroups?: readonly string[];
  /** Night to play (content id) from the base; null = free roam on the street. */
  night?: string | null;
  /** Clock start for the day/night loop (B12); null or omitted = sandbox with fixed lighting. */
  time?: TimeStart | null;
  settings?: Readonly<Settings>;
  /** Persists settings changes (B11); omitted in tests. */
  saveSettings?: (s: Settings) => void;
}

const QUICK_KEYS = ['quick1', 'quick2', 'quick3', 'quick4', 'quick5'] as const;

/** The night defended in the day/night loop until more nights exist (B19). */
const DEFAULT_NIGHT = 'first-night';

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
  private readonly driver: SimDriver;
  private readonly frameHooks: ((dt: number, camera: THREE.Camera) => void)[] = [];
  /** The UI: HUD, quick settings, content warning (B11). */
  readonly ui: GameUi;
  private readonly timer = new THREE.Timer();
  private readonly input = new InputState();
  private readonly features: FeatureModule[];
  private readonly detach: (() => void)[] = [];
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
    this.driver = new SimDriver(this.sim);
    this.screens = new ScreenStack(() => this.driver.clock.reset());
    this.screens.push({ id: 'game', pausesSim: false });
    this.ui = new GameUi(opts.settings ?? DEFAULT_SETTINGS, opts.saveSettings ?? (() => {}), this.screens, this.view, opts.tier);
    const settings = this.ui.live;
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
        spawnGroups: opts.spawnGroups ?? (opts.night ? [] : ['street-demo']),
        night: opts.night ?? (opts.time ? DEFAULT_NIGHT : null),
        time: opts.time ?? null,
        setHour: (h) => this.view.lighting.setHour(h),
        setCameraFocus: (eid) => (this.focusEntity = eid),
        cameraFocus: () => this.focusPosition(),
        debugValue: (key, read) => this.debugReaders.set(key, read),
        settings,
        hud: this.ui.hud,
        scene: this.view.scene,
        groundHeight: streetHeight,
        onFrame: (update) => this.frameHooks.push(update),
        feedback: (trauma, hitStop) => {
          this.view.rig.addTrauma(trauma * settings.screenShake);
          this.driver.hitStop(hitStop);
        },
      });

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
      if (document.visibilityState === 'hidden') this.ui.openSettings();
    };
    document.addEventListener('visibilitychange', onHidden);
    this.detach.push(() => document.removeEventListener('visibilitychange', onHidden));
    this.timer.connect(document);
    this.ui.start(document.body);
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

    if (this.input.wasPressed('pause')) this.ui.toggleSettings();
    if (this.input.wasPressed('inventory')) this.ui.toggleInventory();
    const menu = this.ui.menuOpen;
    if (!menu && this.input.wasPressed('toggleCamera')) this.ui.toggleCamera();
    const zoom = this.input.zoomSteps();
    if (zoom && !menu) this.ui.zoom(zoom);

    let ticks = 0;
    let simMs = 0;
    if (!this.screens.simPaused) {
      const frameInput = this.readInput(menu);
      for (const m of this.features) m.onInput?.(frameInput, this.sim);
      const s0 = performance.now();
      ticks = this.driver.advance(dt);
      simMs = performance.now() - s0;
    }

    this.followFocus(dt);
    const camera = this.view.rig.camera;
    camera.updateMatrixWorld();
    this.bridge.sync(this.driver.clock.alpha, camera);
    // Effects freeze with the world during hit-stop and pause.
    const fxDt = this.screens.simPaused || this.driver.frozen ? 0 : dt;
    for (const update of this.frameHooks) update(fxDt, camera);
    this.ui.frame(t0 / 1000);
    this.view.render();
    this.input.endFrame();
    this.updateStats(dt, ticks, simMs, performance.now() - t0);
  }

  /** This frame's game input. With a menu open (a night that doesn't pause), Rook stands still. */
  private readInput(menu: boolean): FrameInput {
    const i = this.input;
    const axis = menu ? { x: 0, y: 0 } : i.moveAxis();
    return {
      move: screenToWorldMove(axis.x, axis.y, this.view.rig.settings.yaw),
      sprint: !menu && i.isHeld('sprint'),
      crouch: !menu && i.wasPressed('crouch'),
      dodge: !menu && i.wasPressed('dodge'),
      attack: !menu && i.wasPressed('attack'),
      interact: !menu && i.isHeld('interact'),
      quick: menu ? 0 : QUICK_KEYS.findIndex((k) => i.wasPressed(k)) + 1,
      aim: this.aimDirection(),
    };
  }

  private readonly aim = { x: 0, z: 0 };
  private readonly ray = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly hit = new THREE.Vector3();

  /** Direction from the focus entity to the cursor on the ground (0,0 until the mouse moves). */
  private aimDirection(): { x: number; z: number } {
    const p = this.input.pointer,
      focus = this.focusPosition();
    this.aim.x = this.aim.z = 0;
    if (!p || !focus) return this.aim;
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((p.x - r.left) / r.width) * 2 - 1, -((p.y - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.view.rig.camera);
    if (!this.ray.ray.intersectPlane(this.ground, this.hit)) return this.aim;
    this.aim.x = this.hit.x - focus.x;
    this.aim.z = this.hit.z - focus.z;
    return this.aim;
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
    const a = this.driver.clock.alpha;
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
    this.ui.dispose();
    this.renderer.setAnimationLoop(null);
    for (const d of this.detach.splice(0)) d();
    this.timer.dispose();
    this.bridge.dispose();
    this.view.dispose();
    this.renderer.dispose();
  }
}
