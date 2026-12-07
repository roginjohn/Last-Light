import type { Clip } from '../../assets/clips/clip';
import { UPPER_JOINTS } from '../../assets/clips/clip';
import { JOINT_NAMES } from '../../assets';
import { createPose, JOINT_COUNT, sampleClip, type Pose } from './pose';

/** The base layer: idle ↔ walk ↔ run by speed, with optional crouched versions. */
export interface LocomotionSet {
  idle: Clip;
  walk: Clip;
  run: Clip;
  crouchIdle?: Clip;
  crouchWalk?: Clip;
  /** Speeds (m/s) where the run starts blending in and is full. Default: the walk and run clips' paces. */
  runFrom?: number;
  runFull?: number;
}

interface ActiveAction {
  clip: Clip;
  time: number;
  /** Playback speed (1 = as authored). */
  rate: number;
  weight: number;
  /** Weight change per second (+ fading in, − fading out). */
  fade: number;
}

const J = (name: (typeof JOINT_NAMES)[number]) => JOINT_NAMES.indexOf(name) * 4;
const BODY = J('body'),
  TORSO = J('torso'),
  HEAD = J('head');
const UPPER = JOINT_NAMES.map((n) => UPPER_JOINTS.has(n));
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Frame-rate-independent approach toward a target (time constant `tau` seconds). */
const approach = (v: number, target: number, tau: number, dt: number) => v + (target - v) * (1 - Math.exp(-dt / tau));

/**
 * Hero-character animation (B07, BUILD_PLAN.md §5.3), pure maths on joint offsets:
 * - **Locomotion:** walk and run share one phase that advances with distance travelled, so feet
 *   don't slide and blending between them never makes the legs jump. Crouch blends in smoothly.
 * - **Actions:** one-shots and loops (dodge, swing, hit, pry, build, death) crossfade in and out over
 *   the base. Upper-body clips leave the legs to locomotion.
 * - **Procedural layers:** lean into acceleration and turns, breathing at rest, and head look-at.
 * Every input is smoothed, so nothing pops; the tests check the pose is continuous.
 */
export class Animator {
  /** The current pose (offsets on the rest pose). Read after `update`. */
  readonly pose: Pose = createPose();
  private readonly clips: Map<string, Clip>;
  private readonly actions: ActiveAction[] = [];
  private readonly a = createPose();
  private readonly b = createPose();
  private speed = 0;
  private targetSpeed = 0;
  private crouch = 0;
  private crouched = false;
  private phase = 0;
  private crouchPhase = 0;
  private idleTime = 0;
  private lookYaw = 0;
  private lookTarget = 0;
  private leanForward = 0;
  private leanSide = 0;
  private leanTargetF = 0;
  private leanTargetS = 0;

  constructor(
    private readonly loco: LocomotionSet,
    actions: readonly Clip[] = [],
  ) {
    this.clips = new Map(actions.map((c) => [c.id, c]));
  }

  /** Adds clips that load later (B63: the use clips come in a chunk after startup). */
  addClips(clips: readonly Clip[]): void {
    for (const c of clips) this.clips.set(c.id, c);
  }

  /** Whether a clip can be played. */
  has(id: string): boolean {
    return this.clips.has(id);
  }

  /** Ground speed (m/s) and whether crouched. */
  setLocomotion(speed: number, crouched: boolean): void {
    this.targetSpeed = Math.max(0, speed);
    this.crouched = crouched;
  }

  /** Jump the locomotion cycle to a phase (0..1), e.g. to match a crowd instance being promoted. */
  setPhase(u: number): void {
    this.phase = u - Math.floor(u);
  }

  /** Skip smoothing: jump straight to the current targets (for a character that just appeared). */
  snap(): void {
    this.speed = this.targetSpeed;
    this.crouch = this.crouched ? 1 : 0;
    this.lookYaw = this.lookTarget;
  }

  /** Clears actions and smoothing so a pooled animator can be reused for another character. */
  reset(): void {
    this.actions.length = 0;
    this.speed = this.targetSpeed = this.crouch = this.lookYaw = this.lookTarget = 0;
    this.leanForward = this.leanSide = this.leanTargetF = this.leanTargetS = 0;
    this.crouched = false;
    this.phase = this.crouchPhase = this.idleTime = 0;
  }

  get locomotionPhase(): number {
    return this.phase;
  }

  /** Head yaw relative to the body (radians, clamped to ±0.9). */
  lookAt(yaw: number): void {
    this.lookTarget = Math.max(-0.9, Math.min(0.9, yaw));
  }

  /** Lean: forward from acceleration (m/s²), sideways from turn rate (rad/s). */
  lean(acceleration: number, turnRate: number): void {
    this.leanTargetF = Math.max(-0.25, Math.min(0.25, acceleration * 0.02));
    this.leanTargetS = Math.max(-0.2, Math.min(0.2, -turnRate * 0.05));
  }

  /**
   * Starts an action, crossfading from whatever is playing. `rate` speeds it up or slows it down
   * (e.g. a swing timed to the weapon's wind-up). Unknown ids throw.
   */
  play(id: string, fadeIn = 0.1, rate = 1): void {
    const clip = this.clips.get(id);
    if (!clip) throw new Error(`Unknown clip "${id}"`);
    for (const a of this.actions) a.fade = -1 / Math.max(0.05, fadeIn);
    this.actions.push({ clip, time: 0, rate: Math.max(0.05, rate), weight: 0, fade: 1 / Math.max(0.01, fadeIn) });
  }

  /** Fades every action out (e.g. stop prying), back to locomotion. */
  stop(fadeOut = 0.15): void {
    for (const a of this.actions) a.fade = -1 / Math.max(0.01, fadeOut);
  }

  /** The action currently fading in or playing at full weight, if any. */
  get action(): string | null {
    const live = this.actions.filter((a) => a.fade >= 0);
    return live.at(-1)?.clip.id ?? null;
  }

  update(dt: number): Pose {
    this.speed = approach(this.speed, this.targetSpeed, 0.08, dt);
    this.crouch = approach(this.crouch, this.crouched ? 1 : 0, 0.1, dt);
    this.lookYaw = approach(this.lookYaw, this.lookTarget, 0.15, dt);
    this.leanForward = approach(this.leanForward, this.leanTargetF, 0.15, dt);
    this.leanSide = approach(this.leanSide, this.leanTargetS, 0.15, dt);
    this.idleTime += dt;
    this.updateLocomotion(dt);
    this.updateActions(dt);
    this.addProcedural();
    return this.pose;
  }

  private updateLocomotion(dt: number): void {
    const { idle, walk, run } = this.loco;
    const walkStride = walk.speed * walk.duration,
      runStride = run.speed * run.duration;
    // Walk → run as speed goes from the walk clip's pace to the run clip's pace.
    const from = this.loco.runFrom ?? walk.speed,
      full = this.loco.runFull ?? run.speed;
    const wRun = clamp01((this.speed - from) / Math.max(0.01, full - from));
    const wMove = clamp01(this.speed / Math.max(0.01, walk.speed * 0.6));
    this.phase = (this.phase + (this.speed * dt) / (walkStride + (runStride - walkStride) * wRun)) % 1;

    sampleClip(walk, this.phase, this.a);
    sampleClip(run, this.phase, this.b);
    mix(this.a, this.b, wRun);
    sampleClip(idle, this.idleTime / idle.duration, this.b);
    mix(this.b, this.a, wMove);
    this.pose.set(this.b);

    const { crouchIdle, crouchWalk } = this.loco;
    // Its own phase: deriving it from the walk phase would jump whenever that wraps.
    if (crouchWalk) this.crouchPhase = (this.crouchPhase + (this.speed * dt) / (crouchWalk.speed * crouchWalk.duration)) % 1;
    if (crouchIdle && crouchWalk && this.crouch > 1e-4) {
      sampleClip(crouchIdle, this.idleTime / crouchIdle.duration, this.a);
      sampleClip(crouchWalk, this.crouchPhase, this.b);
      mix(this.a, this.b, wMove);
      mix(this.pose, this.a, this.crouch);
    }
  }

  private updateActions(dt: number): void {
    for (const act of this.actions) {
      act.time += dt * act.rate;
      const { clip } = act;
      // One-shots fade themselves out over their last 20% (unless they hold their final pose).
      if (clip.loop === false && !clip.hold && act.fade >= 0 && act.time >= clip.duration * 0.8)
        act.fade = -act.rate / (clip.duration * 0.2);
      act.weight = clamp01(act.weight + act.fade * dt);
      const t = clip.loop === false ? act.time / clip.duration : (act.time / clip.duration) % 1;
      sampleClip(clip, t, this.a);
      const upperOnly = clip.mask === 'upper';
      for (let j = 0; j < JOINT_COUNT; j++) {
        if (upperOnly && !UPPER[j]) continue;
        for (let c = 0; c < 4; c++) {
          const i = j * 4 + c;
          this.pose[i] = this.pose[i]! + (this.a[i]! - this.pose[i]!) * act.weight;
        }
      }
    }
    for (let i = this.actions.length - 1; i >= 0; i--) {
      const act = this.actions[i]!;
      if (act.fade < 0 && act.weight <= 0) this.actions.splice(i, 1);
    }
  }

  private addProcedural(): void {
    const still = 1 - clamp01(this.speed / 0.5);
    this.pose[TORSO] = this.pose[TORSO]! + this.leanForward + Math.sin(this.idleTime * Math.PI * 0.5) * 0.012 * still;
    this.pose[BODY + 2] = this.pose[BODY + 2]! + this.leanSide;
    this.pose[HEAD + 1] = this.pose[HEAD + 1]! + this.lookYaw;
  }
}

/** a = a + (b − a)·w, per value. */
function mix(a: Pose, b: Pose, w: number): void {
  if (w <= 0) return;
  for (let i = 0; i < a.length; i++) a[i] = a[i]! + (b[i]! - a[i]!) * w;
}
