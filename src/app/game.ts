import * as THREE from 'three';
import { FeatureFlags } from '../core/flags';
import { FixedStepClock } from '../core/fixedStep';
import { clampDelta } from '../core/time';
import { attachKeyboard, InputState } from '../platform/input';
import { RenderBridge } from '../render/bridge';
import { FollowCamera, screenToWorldMove } from '../render/followCamera';
import { QUALITY_PRESETS, type QualityTier } from '../render/quality';
import { createRenderer } from '../render/renderer';
import { createStage, disposeScene } from '../render/stage';
import { Simulation } from '../sim/simulation';
import { createPauseOverlay } from '../ui/pauseScreen';
import type { FeatureModule, FrameInput } from './featureModule';
import { ScreenStack, type Screen } from './screens';

export interface GameOptions {
  seed: number | string;
  tier: QualityTier;
  flagOverrides?: string | null;
}

/** Live numbers for the debug overlay and the perf scenes. */
export interface GameStats {
  fps: number;
  frameMs: number;
  simMsPerTick: number;
  ticksLastFrame: number;
  tick: number;
  drawCalls: number;
  triangles: number;
  entities: number;
  tier: QualityTier;
  seed: string;
  paused: boolean;
  features: string[];
  /** World position of the camera's focus entity. */
  focus: { x: number; z: number };
}

/**
 * Composes the game: simulation, renderer, input, screens and feature modules, and runs the
 * fixed-step loop (BUILD_PLAN.md §3.2): input → sim ticks → bridge sync → camera → render.
 */
export class Game {
  readonly sim: Simulation;
  readonly flags: FeatureFlags;
  readonly screens: ScreenStack;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly bridge: RenderBridge;
  private readonly cam = new FollowCamera();
  private readonly clock = new FixedStepClock();
  private readonly timer = new THREE.Timer();
  private readonly input = new InputState();
  private readonly features: FeatureModule[];
  private readonly detach: (() => void)[] = [];
  private readonly pauseScreen: Screen;
  private focusEntity = -1;
  private readonly stats: GameStats;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    modules: readonly FeatureModule[],
    opts: GameOptions,
  ) {
    const preset = QUALITY_PRESETS[opts.tier];
    this.renderer = createRenderer(canvas, preset);
    this.scene = createStage(preset).scene;
    this.sim = new Simulation(opts.seed);
    this.bridge = new RenderBridge(this.scene, this.sim);

    this.flags = new FeatureFlags(Object.fromEntries(modules.map((m) => [m.id, m.defaultEnabled])));
    this.flags.applyOverrides(opts.flagOverrides);
    this.features = modules.filter((m) => this.flags.isEnabled(m.id));
    for (const m of this.features) m.install({ sim: this.sim, bridge: this.bridge, setCameraFocus: (eid) => (this.focusEntity = eid) });

    const overlay = createPauseOverlay();
    this.pauseScreen = { id: 'pause', pausesSim: true, onEnter: overlay.show, onExit: overlay.hide };
    this.screens = new ScreenStack(() => this.clock.reset());
    this.screens.push({ id: 'game', pausesSim: false });

    this.stats = {
      fps: 0,
      frameMs: 0,
      simMsPerTick: 0,
      ticksLastFrame: 0,
      tick: 0,
      drawCalls: 0,
      triangles: 0,
      entities: 0,
      tier: opts.tier,
      seed: String(opts.seed),
      paused: false,
      features: this.features.map((m) => m.id),
      focus: { x: 0, z: 0 },
    };
  }

  start(): void {
    const onResize = (): void => this.resize();
    window.addEventListener('resize', onResize);
    this.detach.push(() => window.removeEventListener('resize', onResize), attachKeyboard(this.input));
    const onHidden = (): void => {
      if (document.visibilityState === 'hidden' && !this.screens.has('pause')) this.screens.push(this.pauseScreen);
    };
    document.addEventListener('visibilitychange', onHidden);
    this.detach.push(() => document.removeEventListener('visibilitychange', onHidden));
    this.timer.connect(document);
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  getStats(): Readonly<GameStats> {
    return this.stats;
  }

  private frame(): void {
    const t0 = performance.now();
    this.timer.update();
    const dt = clampDelta(this.timer.getDelta());

    if (this.input.wasPressed('pause')) this.screens.toggle(this.pauseScreen);

    let ticks = 0;
    let simMs = 0;
    if (!this.screens.simPaused) {
      const axis = this.input.moveAxis();
      const frameInput: FrameInput = { move: screenToWorldMove(axis.x, axis.y) };
      for (const m of this.features) m.onInput?.(frameInput, this.sim);
      ticks = this.clock.advance(dt);
      const s0 = performance.now();
      for (let i = 0; i < ticks; i++) this.sim.step();
      simMs = performance.now() - s0;
    }

    this.bridge.sync(this.clock.alpha);
    if (this.focusEntity >= 0) {
      const T = this.sim.c.Transform;
      this.cam.follow(T.x[this.focusEntity] ?? 0, T.z[this.focusEntity] ?? 0, dt);
    }
    this.renderer.render(this.scene, this.cam.camera);
    this.input.endFrame();
    this.updateStats(dt, ticks, simMs, performance.now() - t0);
  }

  private updateStats(dt: number, ticks: number, simMs: number, frameMs: number): void {
    const s = this.stats;
    if (dt > 0) s.fps = s.fps ? s.fps * 0.9 + (1 / dt) * 0.1 : 1 / dt;
    s.frameMs = s.frameMs * 0.9 + frameMs * 0.1;
    if (ticks > 0) s.simMsPerTick = s.simMsPerTick * 0.8 + (simMs / ticks) * 0.2;
    s.ticksLastFrame = ticks;
    s.tick = this.sim.tick;
    s.drawCalls = this.renderer.info.render.calls;
    s.triangles = this.renderer.info.render.triangles;
    s.entities = this.sim.entityCount();
    s.paused = this.screens.simPaused;
    if (this.focusEntity >= 0) {
      s.focus.x = this.sim.c.Transform.x[this.focusEntity] ?? 0;
      s.focus.z = this.sim.c.Transform.z[this.focusEntity] ?? 0;
    }
  }

  private resize(): void {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    this.renderer.setSize(w, h, false);
    this.cam.resize(w, h);
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    for (const d of this.detach.splice(0)) d();
    this.timer.dispose();
    disposeScene(this.scene);
    this.renderer.dispose();
  }
}
