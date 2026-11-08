import type { JointName } from '../builders/characters';

/** Offsets for one joint, one value per key. Rotations in radians (added to the rest pose); `py` in metres. */
interface JointTrack {
  x?: readonly number[];
  y?: readonly number[];
  z?: readonly number[];
  py?: readonly number[];
}

/**
 * An animation clip as data (BUILD_PLAN.md §5.3): keyframed joint offsets on top of the rig's rest
 * pose. Every track shares the clip's key times (0..1 of the duration), so clips stay easy to read
 * and diff. Looping clips end where they start; one-shots (dodge, swing, death) don't have to.
 */
export interface Clip {
  id: string;
  /** Seconds for one cycle (or the whole one-shot) at rate 1. */
  duration: number;
  /** Default true. One-shots play once; see `hold`. */
  loop?: boolean;
  /** One-shots only: stay on the last pose instead of fading out (death). */
  hold?: boolean;
  /** "upper": only torso, head and arms (legs keep walking underneath). Default "full". */
  mask?: 'full' | 'upper';
  /** Ground speed (m/s) the cycle matches at rate 1, so feet don't slide. 0 for in-place clips. */
  speed: number;
  /** Normalised key times: start at 0, strictly increasing, end at 1. */
  keys: readonly number[];
  tracks: Partial<Record<JointName, JointTrack>>;
}

export type JointOffsets = { x: number; y: number; z: number; py: number };
const CHANNELS = ['x', 'y', 'z', 'py'] as const;

/** Problems with a clip, or an empty list. */
export function validateClip(c: Clip): string[] {
  const out = checkHeader(c);
  for (const [joint, track] of Object.entries(c.tracks)) {
    if (c.mask === 'upper' && !UPPER_JOINTS.has(joint as JointName)) out.push(`${c.id}.${joint}: an upper-body clip can't move ${joint}`);
    for (const ch of CHANNELS) {
      const v = track[ch];
      if (v) out.push(...checkChannel(`${c.id}.${joint}.${ch}`, v, c.keys.length, c.loop !== false));
    }
  }
  return out;
}

function checkHeader(c: Clip): string[] {
  const out: string[] = [];
  if (!(c.duration > 0) || !Number.isFinite(c.duration)) out.push(`${c.id}: duration must be > 0`);
  if (!(c.speed >= 0) || !Number.isFinite(c.speed)) out.push(`${c.id}: speed must be ≥ 0`);
  if (c.keys[0] !== 0 || c.keys[c.keys.length - 1] !== 1) out.push(`${c.id}: keys must start at 0 and end at 1`);
  for (let i = 1; i < c.keys.length; i++) if (!((c.keys[i] ?? 0) > (c.keys[i - 1] ?? 0))) out.push(`${c.id}: keys must increase`);
  if (c.hold && c.loop !== false) out.push(`${c.id}: only one-shot clips can hold`);
  return out;
}

/** Joints an upper-body ("upper" mask) clip may move. */
export const UPPER_JOINTS: ReadonlySet<JointName> = new Set(['torso', 'head', 'armR', 'foreR', 'armL', 'foreL']);

function checkChannel(name: string, v: readonly number[], keys: number, loop: boolean): string[] {
  const out: string[] = [];
  if (v.length !== keys) out.push(`${name}: ${v.length} values for ${keys} keys`);
  if (v.some((n) => !Number.isFinite(n))) out.push(`${name}: values must be finite`);
  if (loop && Math.abs((v[0] ?? 0) - (v[v.length - 1] ?? 0)) > 1e-6) out.push(`${name}: a looping clip must end where it starts`);
  return out;
}

/** Offsets of one joint at normalised time `t` (wraps for loops, clamps for one-shots), linearly interpolated. */
export function sampleJoint(c: Clip, joint: JointName, t: number, out: JointOffsets): JointOffsets {
  const u = c.loop === false ? Math.min(1, Math.max(0, t)) : t - Math.floor(t);
  let i = 0;
  while (i < c.keys.length - 2 && u >= (c.keys[i + 1] ?? 1)) i++;
  const k0 = c.keys[i] ?? 0,
    k1 = c.keys[i + 1] ?? 1;
  const a = k1 > k0 ? (u - k0) / (k1 - k0) : 0;
  const track = c.tracks[joint];
  for (const ch of CHANNELS) {
    const v = track?.[ch];
    out[ch] = v ? (v[i] ?? 0) + ((v[i + 1] ?? 0) - (v[i] ?? 0)) * a : 0;
  }
  return out;
}
