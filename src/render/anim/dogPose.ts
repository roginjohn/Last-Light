import type * as THREE from 'three';
import type { DogJoint, DogRig } from '../../assets/builders/dog';
import { DOG_CLIPS, type DogClip, type Wave } from '../../assets/clips/dog';

const at = (w: Wave | undefined, t: number, period: number): number => (w ? w[0] + w[1] * Math.sin(2 * Math.PI * (t / period + w[2])) : 0);

interface Rest {
  y: number;
  rot: Record<DogJoint, THREE.Euler>;
}

/**
 * Plays Scout's clips on his rig (B24): samples the current clip and crossfades from the last
 * (0.25 s), on top of the rest pose. `speed` scales a gait's period, so his legs keep up with his feet.
 */
export class DogPoser {
  private clip: DogClip;
  private from: DogClip | null = null;
  private fade = 1;
  private t = 0;
  private readonly rest: Rest;
  private readonly joints: DogJoint[];

  constructor(private readonly rig: DogRig) {
    // The joints come from the rig itself (no value import from the builder: this module loads lazily).
    this.joints = Object.keys(rig.joints) as DogJoint[];
    const rot = {} as Record<DogJoint, THREE.Euler>;
    for (const j of this.joints) rot[j] = rig.joints[j].rotation.clone();
    this.rest = { y: rig.joints.body.position.y, rot };
    this.clip = DOG_CLIPS.stand!;
  }

  play(id: string): void {
    const next = DOG_CLIPS[id];
    if (!next || next === this.clip) return;
    this.from = this.clip;
    this.clip = next;
    this.fade = 0;
  }

  update(dt: number, gaitScale = 1): void {
    this.t += dt * gaitScale;
    this.fade = Math.min(1, this.fade + dt / 0.25);
    const w = this.fade,
      v = 1 - w;
    for (const j of this.joints) {
      const o = this.rig.joints[j],
        r = this.rest.rot[j];
      const a = this.clip.joints[j],
        b = this.from?.joints[j];
      const P = this.clip.period,
        Q = this.from?.period ?? 1;
      o.rotation.set(
        r.x + w * at(a?.rx, this.t, P) + v * at(b?.rx, this.t, Q),
        r.y + w * at(a?.ry, this.t, P) + v * at(b?.ry, this.t, Q),
        r.z + w * at(a?.rz, this.t, P) + v * at(b?.rz, this.t, Q),
      );
      if (j === 'body') o.position.y = this.rest.y + w * at(a?.y, this.t, P) + v * at(b?.y, this.t, Q);
    }
  }
}
