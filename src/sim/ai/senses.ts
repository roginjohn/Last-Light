import type { Balance } from '../../content';
import type { CollisionWorld } from '../collision';
import type { Simulation } from '../simulation';

/** Recent noises (B09): swings that connect, sprinting footsteps, looting (B14); later gunshots, generators, bells. */
export class NoiseBoard {
  private readonly x: Float32Array;
  private readonly z: Float32Array;
  private readonly radius: Float32Array;
  private readonly time: Float32Array;
  /** 1 for noises Rook made (footsteps, swings, looting): the HUD's noise ring shows how loud he is (B15). */
  private readonly player: Uint8Array;
  private next = 0;

  constructor(readonly capacity = 32) {
    this.x = new Float32Array(capacity);
    this.z = new Float32Array(capacity);
    this.radius = new Float32Array(capacity);
    this.time = new Float32Array(capacity).fill(-Infinity);
    this.player = new Uint8Array(capacity);
  }

  /** Forgets every noise (e.g. when the player gets back up somewhere else). */
  clear(): void {
    this.time.fill(-Infinity);
  }

  /** Every noise's reach × this (B44: the day's weather; rain covers your steps). */
  scale = 1;

  emit(x: number, z: number, radius: number, time: number, byPlayer = false): void {
    radius *= this.scale;
    if (radius <= 0) return;
    const i = this.next;
    this.next = (this.next + 1) % this.capacity;
    this.x[i] = x;
    this.z[i] = z;
    this.radius[i] = radius;
    this.time[i] = time;
    this.player[i] = byPlayer ? 1 : 0;
  }

  /** How loud Rook has been lately: the biggest radius he made in the last `window` seconds (0 = silent). */
  loudness(now: number, window: number): number {
    let r = 0;
    for (let i = 0; i < this.capacity; i++) {
      const age = now - this.time[i]!;
      if (this.player[i] && age >= 0 && age <= window) r = Math.max(r, this.radius[i]!);
    }
    return r;
  }

  /**
   * The newest noise a listener at (lx, lz) can hear: within the noise's radius and its own
   * hearing range, and younger than `memory` seconds. Writes it to `out`; returns false if none.
   */
  heard(lx: number, lz: number, hearing: number, now: number, memory: number, out: SensedPoint): boolean {
    let best = -1;
    for (let i = 0; i < this.capacity; i++) {
      const age = now - this.time[i]!;
      if (age < 0 || age > memory) continue;
      const d = Math.hypot(this.x[i]! - lx, this.z[i]! - lz);
      if (d > Math.min(this.radius[i]!, hearing)) continue;
      if (best < 0 || this.time[i]! > this.time[best]!) best = i;
    }
    if (best < 0) return false;
    out.x = this.x[best]!;
    out.z = this.z[best]!;
    out.time = this.time[best]!;
    out.dist = Math.hypot(this.x[best]! - lx, this.z[best]! - lz);
    out.range = Math.min(this.radius[best]!, hearing);
    return true;
  }
}

const boards = new WeakMap<Simulation, NoiseBoard>();

/** The simulation's noise board, shared by everything that makes noise and the zombies that hear it. */
export function getNoise(sim: Simulation): NoiseBoard {
  let b = boards.get(sim);
  if (!b) boards.set(sim, (b = new NoiseBoard()));
  return b;
}

/**
 * How light and darkness change the senses (B15). The stealth module sets it; without one, sight is
 * unchanged and nothing is slowed.
 */
export interface Perception {
  /** Multiplier on a zombie's sight range for seeing the prey at (x, z): darkness lowers it, light raises it. */
  visibility(x: number, z: number): number;
  /** Speed multiplier for a zombie at (x, z): artificial light (the flashlight) slows them. */
  slowAt(x: number, z: number): number;
}
const NO_PERCEPTION: Perception = { visibility: () => 1, slowAt: () => 1 };

/**
 * Light and slowing on the ground from the base (B23): floodlights light areas (Rook in one is seen
 * at full range; a zombie in one is slowed) and barbed wire slows zombies in it. Several modules
 * add fields; the perception the AI reads combines them with the stealth module's.
 */
export interface GroundField {
  /** Whether (x, z) is lit by this field. */
  lit(x: number, z: number): boolean;
  /** Speed multiplier for a zombie at (x, z) (1 = no effect). */
  slow(x: number, z: number): number;
}

const perceptions = new WeakMap<Simulation, Perception>();
const fields = new WeakMap<Simulation, GroundField[]>();
const combined = new WeakMap<Simulation, Perception>();
/** Weather (B25): zombie sight × this everywhere (fog shortens it). */
const sightScale = new WeakMap<Simulation, number>();

function combine(sim: Simulation): void {
  const base = perceptions.get(sim) ?? NO_PERCEPTION;
  const list = fields.get(sim);
  const k = sightScale.get(sim) ?? 1;
  if (!list?.length && k === 1) {
    combined.set(sim, base);
    return;
  }
  const fieldsHere = list ?? [];
  combined.set(sim, {
    visibility: (x, z) => (fieldsHere.some((f) => f.lit(x, z)) ? 1 : base.visibility(x, z)) * k,
    slowAt: (x, z) => fieldsHere.reduce((m, f) => m * f.slow(x, z), base.slowAt(x, z)),
  });
}

/** Weather (B25): scales every zombie's sight (1 = clear; fog lowers it). */
export function setSightScale(sim: Simulation, k: number): void {
  if ((sightScale.get(sim) ?? 1) === k) return;
  sightScale.set(sim, k);
  combine(sim);
}

export function setPerception(sim: Simulation, p: Perception): void {
  perceptions.set(sim, p);
  combine(sim);
}

/** Adds a field of light or slowing on the ground (B23). */
export function addGroundField(sim: Simulation, f: GroundField): void {
  const list = fields.get(sim) ?? [];
  list.push(f);
  fields.set(sim, list);
  combine(sim);
}

export function getPerception(sim: Simulation): Perception {
  return combined.get(sim) ?? NO_PERCEPTION;
}

export interface SensedPoint {
  x: number;
  z: number;
  time: number;
  dist: number;
  range: number;
}

/**
 * Sight (B09): within range (shorter when the prey crouches, and scaled by `visibility`: darkness and
 * light, B15), inside the cone (or close enough to notice from any side: much closer for a crouching
 * prey, so Rook can sneak up behind), and not behind a wall.
 */
export function canSee(
  collision: CollisionWorld,
  ai: Balance['ai'],
  x: number,
  z: number,
  facing: number,
  sightRange: number,
  sightAngleRad: number,
  px: number,
  pz: number,
  crouched: boolean,
  visibility = 1,
  crouchAware = 1,
): boolean {
  const dx = px - x,
    dz = pz - z;
  const d = Math.hypot(dx, dz);
  const range = sightRange * (crouched ? ai.crouchSightScale : 1) * visibility;
  if (d > range) return false;
  if (d > ai.awareRadius * (crouched ? crouchAware : 1)) {
    const cos = (dx * Math.sin(facing) + dz * Math.cos(facing)) / Math.max(d, 1e-6);
    if (cos < Math.cos(sightAngleRad / 2)) return false;
  }
  return collision.segmentClear(x, z, px, pz);
}

/**
 * Utility scoring for target choice (B09, BUILD_PLAN.md §5.8): the player (seen now, or
 * remembered) against the newest heard noise, each from a response curve, with a bonus for the
 * current target so choices don't flicker. Returns 0 = nothing, 1 = player, 2 = noise.
 */
export function chooseTarget(
  ai: Balance['ai'],
  now: number,
  seenNow: boolean,
  seenAt: number,
  playerDist: number,
  sightRange: number,
  noise: SensedPoint | null,
  current: number,
): 0 | 1 | 2 {
  const age = now - seenAt;
  let player = 0;
  if (seenNow) player = 1 + 0.5 * Math.max(0, 1 - playerDist / sightRange);
  else if (age <= ai.memory) player = 0.6 * (1 - age / ai.memory);
  let heard = 0;
  if (noise) heard = 0.5 * Math.max(0, 1 - (now - noise.time) / ai.memory) * Math.max(0.2, 1 - noise.dist / Math.max(noise.range, 1e-6));
  if (current === 1) player += player > 0 ? ai.hysteresis : 0;
  if (current === 2) heard += heard > 0 ? ai.hysteresis : 0;
  if (player <= 0.02 && heard <= 0.02) return 0;
  return player >= heard ? 1 : 2;
}
