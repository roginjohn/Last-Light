import type { Content } from '../content';
import type { RenderBridge } from '../render/bridge';
import type { QualityPreset } from '../render/quality';
import type { Simulation } from '../sim/simulation';

/** Per-frame input as the game sees it (already mapped to world space). */
export interface FrameInput {
  /** World-space XZ move direction, length 0..1. */
  move: { x: number; z: number };
  /** Held this frame. */
  sprint: boolean;
  /** Pressed this frame (edges). */
  crouch: boolean;
  dodge: boolean;
}

interface FeatureContext {
  sim: Simulation;
  /** Validated game content (items, zombies, balance…). Features read numbers from here, never hard-code them. */
  content: Content;
  bridge: RenderBridge;
  /** Render quality, e.g. whether crowds cast shadows. Never changes gameplay. */
  quality: QualityPreset;
  /** Spawn groups to place (from `?spawns=`, default "street-demo"). */
  spawnGroups: readonly string[];
  /** Makes the camera follow this entity. */
  setCameraFocus(eid: number): void;
  /** World position of the camera's focus entity (the player), or null if none. */
  cameraFocus(): { x: number; z: number } | null;
  /** Adds a live value to the debug overlay and `__lastLight.stats().debug` (read when stats are read). */
  debugValue(key: string, read: () => number | string | boolean): void;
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
