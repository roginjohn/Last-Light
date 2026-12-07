import type * as THREE from 'three';
import type { Content } from '../content';
import type { Settings } from '../core/settings';
import type { RenderBridge } from '../render/bridge';
import type { QualityPreset } from '../render/quality';
import type { Simulation } from '../sim/simulation';
import type { HudStore } from '../ui/store';

/** Where the clock starts: a phase, optionally with only `left` seconds of it remaining. */
export interface TimeStart {
  phase: 'day' | 'dusk' | 'night' | 'dawn';
  left?: number;
  /** Which day (and so which night) to start on, from `?day=` (B19: e.g. 7 for the first Big Night). */
  day?: number;
}

/** Per-frame input as the game sees it (already mapped to world space). */
export interface FrameInput {
  /** World-space XZ move direction, length 0..1. */
  move: { x: number; z: number };
  /** Held this frame. */
  sprint: boolean;
  /** Pressed this frame (edges). */
  crouch: boolean;
  dodge: boolean;
  attack: boolean;
  /** Held: interact / repair (B10). */
  interact: boolean;
  /** Quickbar key pressed this frame, 1–5, or 0 (B13). */
  quick: number;
  /** Swap to the next weapon (X key / touch Swap button, M1). */
  swap: boolean;
  /** Toggle the flashlight (L key, B15; the HUD button sends it directly). */
  light: boolean;
  /** Ring the bell (H key, B19; the wave card's button sends it directly). */
  bell: boolean;
  /** Scout (B24): G toggles his command menu; with it open, a number key 1–5 picks a command (0 = none). */
  scout: { toggle: boolean; pick: number };
  /**
   * Build mode only (B17): where the ghost is (cursor or dragging finger on the ground, or null)
   * and this frame's build keys. In build mode `attack` and `swap` are off (the click places, X demolishes).
   */
  build: {
    cursor: { x: number; z: number } | null;
    place: boolean;
    rotate: boolean;
    demolish: boolean;
    upgrade: boolean;
    chain: boolean;
  } | null;
  /** World-space direction from the focus entity toward the cursor on the ground, or 0,0. */
  aim: { x: number; z: number };
  /**
   * Driving only (B35): the brake (Dodge, held), the horn (Attack or H, pressed) and the headlights
   * (L, pressed). While driving the other actions are off; `move` steers.
   */
  drive: { brake: boolean; horn: boolean; lights: boolean; sail: boolean } | null;
}

export interface FeatureContext {
  sim: Simulation;
  /** Validated game content (items, zombies, balance…). Features read numbers from here, never hard-code them. */
  content: Content;
  bridge: RenderBridge;
  /** Render quality, e.g. whether crowds cast shadows. Never changes gameplay. */
  quality: QualityPreset;
  /** Spawn groups to place (from `?spawns=`, default "street-demo"; none with `?night=`). */
  spawnGroups: readonly string[];
  /** Night defended at the base (B10), or null in the sandbox. */
  night: string | null;
  /** Where the day/night clock starts (B12), or null in the sandbox (fixed lighting, no clock). */
  time: TimeStart | null;
  /** Sets the world's light for a clock hour (B12). */
  setHour(hour: number): void;
  /** Weather haze 0..1 (B25): the fog closes in (smoke: browner, B52). Applied with the next light change. `weather` grades the light (B66). */
  setHaze(haze: number, smoke?: boolean, weather?: string): void;
  /** Makes the camera follow this entity. */
  setCameraFocus(eid: number): void;
  /** World position of the camera's focus entity (the player), or null if none. */
  cameraFocus(): { x: number; z: number } | null;
  /** Player settings (gore level, damage numbers, shake), live: read them when used, don't copy. */
  settings: Readonly<Settings>;
  /** The HUD's state (B11): features write vitals, the night card, feed entries and prompts here. */
  hud: HudStore;
  /** The world scene, for feature visuals that aren't per-entity (particles, decals). */
  scene: THREE.Scene;
  /** Ground height at a point (decals sit on it). */
  groundHeight(x: number, z: number): number;
  /**
   * Runs every frame after the sim and bridge. `dt` is frame time, 0 during hit-stop (effects freeze
   * with the world); `camera` is ready for projection.
   */
  onFrame(update: (dt: number, camera: THREE.Camera) => void): void;
  /** Camera shake (0..1, scaled by the shake setting) and hit-stop (seconds). */
  feedback(trauma: number, hitStop: number): void;
  /** Adds a live value to the debug overlay and `__lastLight.stats().debug` (read when stats are read). */
  debugValue(key: string, read: () => number | string | boolean): void;
  /** Whether another feature is on (B48: a site's residents only where zombies are in play). */
  featureOn(id: string): boolean;
}

/**
 * A feature module (BUILD_PLAN.md §3.4): one entry point that installs a feature's sim systems
 * and visuals. Every feature sits behind a flag with the same id, listed in `src/features.ts`.
 */
export interface FeatureModule {
  id: string;
  description: string;
  defaultEnabled: boolean;
  install(ctx: FeatureContext): void;
  /** Optional: turn this frame's input into commands for the sim. */
  onInput?(input: FrameInput, sim: Simulation): void;
}
