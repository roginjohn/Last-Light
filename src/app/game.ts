import { registerWater } from '../sim/water';
import { waterOf } from '../world/water';
import * as THREE from 'three';
import { CONTENT } from '../content';
import { FeatureFlags } from '../core/flags';
import { lerp } from '../core/math';
import { clampDelta } from '../core/time';
import { measureLayout, watchLayout } from '../platform/device';
import { RenderBridge } from '../render/bridge';
import type { CameraMode } from '../render/cameraRig';
import { isGradeWeather } from '../render/grade';
import type { LightPresetName } from '../render/lighting';
import { QUALITY_PRESETS, resolutionPlan, type DeviceHints, type QualityTier } from '../render/quality';
import { createRenderer } from '../render/renderer';
import { WorldModels } from '../render/world';
import { boundaryWalls, World } from '../world';
import type { BoxCollider } from '../sim/collision';
import { DeferredSize } from './canvasSize';
import { FramePacer } from './framePacer';
import { WorldView } from '../render/worldView';
import { registerRun, type RunSettings } from '../sim/run';
import { Simulation } from '../sim/simulation';
import { getCombat } from '../sim/combat';
import { ResolutionGovernor } from '../render/resolution';
import { GameControls } from './controls';
import type { TouchControls } from '../platform/touch';
import type { FeatureModule, TimeStart } from './featureModule';
import { DEFAULT_SETTINGS, type Settings } from '../core/settings';
import { GameUi } from './gameUi';
import { syncBindings } from './rebinding';
import { SimDriver } from './simDriver';
import { ScreenStack } from './screens';
import { PhotoGate } from './photoGate';
import type { PhotoHost } from './photo/photoMode';

/** Render rate while the world is frozen behind a menu (B55 battery): the menu still animates. */
const IDLE_FPS = 10;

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
  /** What the device reported (cores, GPU, phone or not): decides the render size on phones. */
  device?: DeviceHints;
  /** Persists settings changes (B11); omitted in tests. */
  saveSettings?: (s: Settings) => void;
  /**
   * The world's colliders (B33): `worldColliders` from `render/world/tileBuilder`, which boot loads
   * beside the startup bundle (it builds props to measure them, so it carries every prop builder).
   */
  colliders?: (world: World) => BoxCollider[];
  /** The touch controls (B36): boot loads them beside the startup bundle, with the map. */
  touch?: typeof TouchControls;
  /** The run (B39): Campaign, Endless or Custom, chosen at New game; a loaded save's replaces it. */
  run?: RunSettings | undefined;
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
  /** Yaw in degrees (45 = the default view; M1 lets the player turn it). */
  /** `yaw` is where the camera points now (degrees, eased); `yawGoal` where it's turning to. */
  camera: { mode: CameraMode; distance: number; yaw: number; yawGoal: number };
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
  /** The world's scene graph, for dev tools that look inside it (the draw breakdown, B58). */
  readonly scene: THREE.Scene;
  private readonly bridge: RenderBridge;
  private readonly driver: SimDriver;
  private readonly frameHooks: ((dt: number, camera: THREE.Camera) => void)[] = [];
  /** The UI: HUD, quick settings, content warning (B11). */
  readonly ui: GameUi;
  /** The night setup in play (B10), or null in the sandbox: a save belongs to one (B21). */
  readonly night: string | null;
  private readonly timer = new THREE.Timer();
  private readonly controls: GameControls;
  private readonly governor: ResolutionGovernor | null;
  private readonly pixelRatioCap: number;
  private readonly pacer = new FramePacer();
  /** Size and scale changes wait for the next drawn frame (ADR 0066). */
  private readonly size = new DeferredSize();
  private readonly features: FeatureModule[];
  private readonly detach: (() => void)[] = [];
  private focusEntity = -1;
  private readonly debugReaders = new Map<string, () => number | string | boolean>();
  private readonly stats: GameStats;
  /** The open world (B22): the map's tiles, streamed around the camera. */
  readonly world: World;
  private readonly worldModels: WorldModels;
  /** Photo mode (B54): P or the pause menu's button; its code loads the first time. */
  private readonly photo: PhotoGate;
  private readonly restoreLight: () => void;
  private readonly ao: boolean;
  /** The opening (B65): while set, the title's diorama or the intro drives the camera, and the world streams around it. */
  director: { readonly focus: { x: number; z: number }; frame(dt: number): void } | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    modules: readonly FeatureModule[],
    opts: GameOptions,
  ) {
    const preset = QUALITY_PRESETS[opts.tier];
    this.renderer = createRenderer(canvas, preset);
    this.view = new WorldView(this.renderer, preset, opts.light);
    this.scene = this.view.scene;
    this.sim = new Simulation(opts.seed);
    registerRun(this.sim, opts.run);
    this.driver = new SimDriver(this.sim);
    this.screens = new ScreenStack(() => this.driver.clock.reset());
    this.screens.push({ id: 'game', pausesSim: false });
    this.ui = new GameUi(opts.settings ?? DEFAULT_SETTINGS, opts.saveSettings ?? (() => {}), this.screens, this.view, opts.tier);
    const settings = this.ui.live;
    // Melee reach only: a raised ranged weapon aims itself (B50), a rifle's 48 m would swamp touch aim.
    const reach = Math.max(...CONTENT.weapons.all.filter((w) => w.class === 'melee').map((w) => w.range)) + 1;
    this.controls = new GameControls({
      canvas,
      view: this.view,
      sim: this.sim,
      settings,
      reach,
      focus: () => this.focusEntity,
      combat: () => (this.focusEntity >= 0 ? getCombat(this.sim, CONTENT) : null),
      onTouchView: (v) => (this.ui.hud.touch.value = v),
      ...(opts.touch ? { touch: opts.touch } : {}),
    });
    const size = resolutionPlan(opts.tier, opts.device);
    this.pixelRatioCap = size.pixelRatioCap;
    this.governor = size.dynamic ? new ResolutionGovernor(1000 / 60, size.minScale) : null;
    this.flags = new FeatureFlags(Object.fromEntries(modules.map((m) => [m.id, m.defaultEnabled])));
    this.flags.applyOverrides(opts.flagOverrides);
    this.features = modules.filter((m) => this.flags.isEnabled(m.id));

    // The map (B22): every tile's colliders now, models streamed. Scavenging draws its own trees and rocks (B14).
    this.world = new World(CONTENT);
    registerWater(this.sim, CONTENT, waterOf(this.world.map)); // before the nav grid is built (B26)
    this.sim.collision.addBoxes(opts.colliders?.(this.world) ?? []);
    this.sim.collision.addBoxes(boundaryWalls(this.world));
    // Decks' edges and stair railings (B52): walls to walkers, low to a shot from up on the deck.
    for (const w of this.world.map.decks.walls()) this.sim.collision.addBox(w, 0, false, w.top);
    this.worldModels = new WorldModels(this.world, this.view.scene, preset.grassDensity, CONTENT.balance.world, opts.tier !== 'low');
    this.debugReaders.set('world.colliders', () => this.sim.collision.size);
    for (const k of ['tile', 'loaded', 'pending', 'loads', 'unloads', 'inline', 'roofsHidden'] as const)
      this.debugReaders.set(`world.${k}`, () => this.worldModels.stats[k]);
    this.debugReaders.set('render.scale', () => this.governor?.scale ?? 1);
    this.ao = preset.ambientOcclusion;
    this.restoreLight = () => (opts.time ? this.view.lighting.setHour(this.view.lighting.hour) : this.view.lighting.apply(opts.light));
    this.photo = new PhotoGate(
      this.screens,
      this.ui,
      () => this.stage(),
      () => this.resize(),
    );
    this.debugReaders.set('photo', () => this.photo.debug());
    this.debugReaders.set('render.cap', () => Math.round(this.governor?.cap ?? 0));
    // The flicker fix (ADR 0066): canvas reallocations so far, and whether frames draw at a reduced scale.
    this.debugReaders.set('render.canvasResizes', () => this.size.resizes);
    this.debugReaders.set('render.scaled', () => this.view.scaled);
    // Light and atmosphere (B66): the picture's hour and weather grade, and what the atmosphere shows.
    this.debugReaders.set('look.hour', () => Math.round(this.view.lighting.shownHour * 10) / 10);
    this.debugReaders.set('look.weather', () => this.view.lighting.weather);
    this.debugReaders.set('look.exposure', () => Math.round(this.view.lighting.exposure * 1000) / 1000);
    this.debugReaders.set('look.atmosphere', () => JSON.stringify(this.view.atmosphereState));
    // GPU memory (B31's full-map soak test watches these stay flat as tiles come and go).
    this.debugReaders.set('render.geometries', () => this.renderer.info.memory.geometries);
    this.debugReaders.set('render.textures', () => this.renderer.info.memory.textures);
    this.bridge = new RenderBridge(this.view.scene, this.sim);

    this.night = opts.night ?? (opts.time ? CONTENT.balance.world.night : null); // each map defends its own night setup (B52)
    for (const m of this.features)
      m.install({
        sim: this.sim,
        content: CONTENT,
        bridge: this.bridge,
        quality: preset,
        spawnGroups: opts.spawnGroups ?? (opts.night ? [] : ['street-demo']),
        night: this.night,
        time: opts.time ?? null,
        setHour: (h) => this.view.lighting.setHour(h),
        setHaze: (h, smoke = false, weather) =>
          void Object.assign(this.view.lighting, { haze: h, smoke, weather: isGradeWeather(weather) ? weather : 'clear' }),
        setCameraFocus: (eid) => (this.focusEntity = eid),
        cameraFocus: () => this.focusPosition(),
        debugValue: (key, read) => this.debugReaders.set(key, read),
        featureOn: (id) => this.flags.isEnabled(id),
        settings,
        hud: this.ui.hud,
        scene: this.view.scene,
        groundHeight: this.world.map.standAt, // what things stand on: piers and decks (B52) too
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
      camera: { mode: this.view.rig.mode, distance: this.view.rig.distance, yaw: 45, yawGoal: 45 },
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
    this.detach.push(() => window.removeEventListener('resize', onResize), this.controls.attach());
    this.detach.push(syncBindings(this.controls.input, this.ui.settings.settings, this.ui.hud));
    // Layout (M1): size class, orientation and safe areas follow the window and Safari's toolbars.
    const force = new URLSearchParams(location.search).get('device');
    const layout = measureLayout(force);
    this.ui.setLayout(layout);
    // A phone or tablet starts with the touch controls showing; a key press or mouse click switches back.
    if (layout.sizeClass !== 'desktop') this.controls.input.mode = 'touch';
    this.detach.push(
      watchLayout((l) => {
        this.ui.setLayout(l);
        this.resize();
      }, force),
    );
    const onHidden = (): void => {
      if (document.visibilityState === 'hidden') this.ui.openSettings();
    };
    document.addEventListener('visibilitychange', onHidden);
    this.detach.push(() => document.removeEventListener('visibilitychange', onHidden));
    this.timer.connect(document);
    this.ui.start(document.body);
    this.resize();
    const T = this.sim.c.Transform;
    if (this.focusEntity >= 0) {
      const x = T.x[this.focusEntity] ?? 0,
        z = T.z[this.focusEntity] ?? 0;
      this.view.rig.snapTo(x, z, this.world.map.standAt(x, z) + 0.6);
    }
    this.streamWorld();
    void this.view.initPost();
    void this.view.initAtmosphere(); // B66: mist, particles, shafts (lazy; not on Low)
    this.renderer.setAnimationLoop(() => this.frame());
  }

  /** What a camera director (photo mode, the opening) works with: the view, input and the light. */
  stage(): Omit<PhotoHost, 'close' | 'hud'> {
    const map = this.world.map;
    return {
      view: this.view,
      canvas: this.canvas,
      input: this.controls.input,
      ao: this.ao,
      rook: () => this.rookAt(),
      standAt: (x, z) => map.standAt(x, z),
      paused: () => this.screens.simPaused,
      day: () => this.ui.hud.clock.peek()?.day ?? null,
      place: map.def.name ?? map.def.id,
      restoreLight: this.restoreLight,
    };
  }

  /** Resolves once the tiles around the camera are in (boot shows the world whole, not tile by tile). */
  worldReady(): Promise<void> {
    return this.worldModels.ready();
  }

  /** Streams tiles around the camera's focus (Rook, or the map's middle with no one to follow). */
  private streamWorld(): void {
    const f = this.photo.focus ?? this.director?.focus ?? this.focusPosition();
    this.worldModels.update(f?.x ?? 0, f?.z ?? 0, this.world.map.standAt(f?.x ?? 0, f?.z ?? 0));
  }

  /** Debug (`?debug=1`, tests): puts the focus entity (Rook) at (x, z) and the camera with him. */
  teleport(x: number, z: number): void {
    const e = this.focusEntity;
    if (e < 0) return;
    const T = this.sim.c.Transform;
    T.x[e] = T.px[e] = x;
    T.z[e] = T.pz[e] = z;
    this.view.rig.snapTo(x, z, this.world.map.standAt(x, z) + 0.6);
    this.streamWorld();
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
    this.controls.pollPad(this.ui.menuOpen); // before the pacer: a quick tap behind a 10 fps menu still counts
    this.timer.update();
    const idle = this.screens.simPaused && !this.photo.active && !this.director;
    const paced = this.pace(t0, idle);
    if (paced === null) return;
    if (this.size.pending) this.applySize(); // before this frame's draw, which paints over the cleared canvas
    const dt = clampDelta(paced);
    const menu = this.uiInput();

    let ticks = 0;
    let simMs = 0;
    if (!this.screens.simPaused) {
      const hud = this.ui.hud;
      const frameInput = this.controls.read(menu, hud.build.peek() !== null, hud.scoutMenu.peek(), hud.vehicle.peek() !== null);
      for (const m of this.features) m.onInput?.(frameInput, this.sim);
      const s0 = performance.now();
      ticks = this.driver.advance(dt);
      simMs = performance.now() - s0;
    }

    if (this.photo.active) this.photo.frame(dt);
    else if (this.director) this.director.frame(dt);
    else this.followFocus(dt);
    this.streamWorld();
    const camera = this.view.rig.camera;
    camera.updateMatrixWorld();
    this.bridge.sync(this.driver.clock.alpha, camera);
    // Effects freeze with the world during hit-stop and pause.
    const fxDt = this.screens.simPaused || this.driver.frozen ? 0 : dt;
    for (const update of this.frameHooks) update(fxDt, camera);
    this.ui.frame(t0 / 1000);
    this.view.render();
    this.controls.endFrame();
    const frameMs = performance.now() - t0;
    if (this.governor && !idle) {
      this.governor.targetMs = this.ui.live.batterySaver ? 1000 / 30 : 1000 / 60;
      if (this.governor.update(paced * 1000, paced)) this.resize();
    }
    this.updateStats(dt, ticks, simMs, frameMs);
  }

  /** Menu keys, camera mode, zoom and turning; returns whether a menu is open (game input held back). */
  /**
   * Battery saver: at most 30 rendered frames a second, without slowing the game (FramePacer). A world
   * frozen behind a menu draws at 10 (B55): nothing in it moves. Photo mode keeps the full rate.
   */
  private pace(t0: number, idle: boolean): number | null {
    return this.pacer.frame(t0, this.timer.getDelta(), idle || this.ui.live.batterySaver, idle ? IDLE_FPS : 30);
  }

  private uiInput(): boolean {
    const input = this.controls.input;
    if (this.photo.input(input, this.controls.touch)) return true;
    const build = this.ui.hud.actions.build;
    const building = this.ui.hud.build.peek() !== null;
    // Esc leaves build mode before it opens the pause menu (B17).
    if (input.wasPressed('pause')) {
      if (building) build.toggle();
      else this.ui.toggleSettings();
    }
    if (input.wasPressed('inventory')) this.ui.toggleInventory();
    if (input.wasPressed('map')) this.ui.toggleMap();
    if (input.wasPressed('build') && !this.ui.menuOpen && build.available()) build.toggle();
    const menu = this.ui.menuOpen;
    // Build mode on touch: a finger on the game drags the ghost instead of the stick.
    const touch = this.controls.touch;
    if (touch) touch.placing = this.ui.hud.build.peek() !== null && !menu;
    if (menu) touch?.reset(); // fingers on the game lift when a menu opens
    this.ui.hud.inputMode.value = input.mode;
    if (!menu && input.wasPressed('toggleCamera')) this.ui.toggleCamera();
    const zoom = input.zoomSteps();
    if (zoom && !menu) this.ui.zoom(zoom);
    this.controls.updateCamera(menu, this.ui.hud.build.peek() !== null);
    return menu;
  }

  /** Rook where he's drawn this frame (interpolated), or null. */
  private rookAt(): { x: number; y: number; z: number } | null {
    const e = this.focusEntity;
    if (e < 0) return null;
    const T = this.sim.c.Transform,
      a = this.driver.clock.alpha;
    return { x: lerp(T.px[e] ?? 0, T.x[e] ?? 0, a), y: lerp(T.py[e] ?? 0, T.y[e] ?? 0, a), z: lerp(T.pz[e] ?? 0, T.z[e] ?? 0, a) };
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
    const y = lerp(T.py[e] ?? 0, T.y[e] ?? 0, a);
    this.view.rig.update(x, z, paused ? 0 : (V.x[e] ?? 0), paused ? 0 : (V.z[e] ?? 0), dt, y);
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
    s.camera.yaw = Math.round((this.view.rig.settings.yaw * 180) / Math.PI);
    s.camera.yawGoal = Math.round((this.view.rig.yawGoal * 180) / Math.PI);
    s.postProcessing = this.view.hasPost;
    if (this.focusEntity >= 0) {
      s.focus.x = this.sim.c.Transform.x[this.focusEntity] ?? 0;
      s.focus.z = this.sim.c.Transform.z[this.focusEntity] ?? 0;
    }
  }

  /** Asks for the canvas size and render scale to be applied before the next draw (DeferredSize, ADR 0066). */
  private resize(): void {
    this.size.request();
  }

  private applySize(): void {
    // Pixel ratio = the tier's cap (M1). Photo mode (B54) draws at full size, up to 2×: the shot is the canvas.
    const photo = this.photo.active;
    const ratio = Math.min(window.devicePixelRatio, photo ? Math.max(this.pixelRatioCap, 2) : this.pixelRatioCap);
    const scale = photo ? 1 : (this.size.pinned ?? this.governor?.scale ?? 1);
    this.size.apply(this.view, ratio, this.canvas.clientWidth, this.canvas.clientHeight, scale);
  }

  /**
   * Debug and tests (B66): pins the picture's hour (null gives it back to the clock) and, if given,
   * grades for that weather. Picture only: the clock, the stealth light field and the weather in the
   * simulation are unchanged.
   */
  holdLight(hour: number | null, weather?: string): void {
    const L = this.view.lighting;
    L.hold = hour;
    if (weather !== undefined) L.weather = isGradeWeather(weather) ? weather : 'clear';
    L.setHour(L.hour);
  }

  /** Debug and tests: pins the render scale (0.5..1), or gives it back to dynamic resolution with null. */
  setRenderScale(scale: number | null): void {
    this.size.pin(scale);
  }

  dispose(): void {
    this.photo.close();
    this.ui.dispose();
    this.renderer.setAnimationLoop(null);
    for (const d of this.detach.splice(0)) d();
    this.timer.dispose();
    this.bridge.dispose();
    this.worldModels.dispose();
    this.view.dispose();
    this.renderer.dispose();
  }
}
