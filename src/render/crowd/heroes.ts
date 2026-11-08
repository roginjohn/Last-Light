import type * as THREE from 'three';
import type { CharacterRig } from '../../assets';
import type { Clip } from '../../assets/clips/clip';
import { Animator, type LocomotionSet } from '../anim/animator';
import { captureRest, JOINT_COUNT, writeJointMatrices, type RestPose } from '../anim/pose';
import type { InstancedVisual } from '../bridge';
import type { CrowdBatch, CrowdParams } from './batch';

export interface HeroOptions {
  /** CPU-posed instances at most (the batch's heroCapacity). */
  maxHeroes: number;
  /** Instances closer than this to the focus become heroes (metres); they stay until 25% further. */
  radius: number;
  /** World position heroes cluster around (the player), or null for none. */
  focus(): { x: number; z: number } | null;
  /** Current ground speed of an entity (m/s). */
  speedOf(eid: number): number;
  locomotion: LocomotionSet;
  actions: readonly Clip[];
  /** Baked clip for a crowd instance moving at `speed` (idle / shamble / lurch), B09. */
  gait?(speed: number): number;
}

interface Hero {
  slot: number;
  animator: Animator;
}

/**
 * Hero posing for crowds (B07, BUILD_PLAN.md §5.3): the instances nearest the player are posed on
 * the CPU by an `Animator` (blending, look-at, actions) and drawn in the same instanced draw call
 * through reserved animation-texture rows. Everyone else plays the baked loops. Promotion and
 * demotion hand the walk-cycle phase across, so the swap doesn't pop.
 */
export class HeroCrowd implements InstancedVisual<CrowdParams> {
  readonly object: THREE.Object3D;
  private readonly rest: RestPose;
  private readonly matrices = new Float32Array(JOINT_COUNT * 12);
  private readonly eidOf = new Map<number, number>();
  private readonly pose = new Map<number, { x: number; z: number; rot: number }>();
  private readonly heroes = new Map<number, Hero>();
  private readonly freeSlots: number[] = [];
  private readonly spare: Animator[] = [];
  /** Instances that must be heroes (dying), with the action to play on promotion. */
  private readonly forced = new Map<number, string>();
  private readonly handleOf = new Map<number, number>();
  /** Crowd instances on a fixed clip (corpses): gait changes leave them alone. */
  private readonly locked = new Set<number>();
  private readonly gaitClip = new Map<number, number>();
  private readonly gaitRate = new Map<number, number>();
  private lastTime = -1;

  constructor(
    private readonly batch: CrowdBatch,
    private readonly rig: CharacterRig,
    private readonly o: HeroOptions,
  ) {
    this.object = batch.object;
    this.rest = captureRest(rig);
    for (let s = Math.min(o.maxHeroes, batch.heroCapacity) - 1; s >= 0; s--) this.freeSlots.push(s);
  }

  add(eid: number, p: CrowdParams): number {
    const h = this.batch.add(eid, p);
    this.eidOf.set(h, eid);
    this.handleOf.set(eid, h);
    return h;
  }

  remove(h: number): void {
    this.demote(h);
    const eid = this.eidOf.get(h);
    if (eid !== undefined && this.handleOf.get(eid) === h) this.handleOf.delete(eid);
    this.forced.delete(h);
    this.locked.delete(h);
    this.gaitClip.delete(h);
    this.gaitRate.delete(h);
    this.eidOf.delete(h);
    this.pose.delete(h);
    this.batch.remove(h);
  }

  setTransform(h: number, x: number, y: number, z: number, rot: number): void {
    this.batch.setTransform(h, x, y, z, rot);
    const p = this.pose.get(h);
    if (p) {
      p.x = x;
      p.z = z;
      p.rot = rot;
    } else this.pose.set(h, { x, z, rot });
  }

  /** Plays an action on an entity if it's currently a hero (hit reactions, claws). Returns whether it played. */
  playOn(eid: number, clipId: string): boolean {
    const h = this.handleOf.get(eid);
    const hero = h === undefined ? undefined : this.heroes.get(h);
    hero?.animator.play(clipId);
    return hero !== undefined;
  }

  /** Fades out an entity's action (a claw that ended). */
  stopOn(eid: number): void {
    const h = this.handleOf.get(eid);
    if (h !== undefined) this.heroes.get(h)?.animator.stop();
  }

  /**
   * An entity died (B08): it becomes a hero ahead of everyone else, so its death animation plays,
   * and its crowd instance switches to `fallbackClip` (lying still) in case no slot is free.
   */
  kill(eid: number, deathClip: string, fallbackClip: number): void {
    const h = this.handleOf.get(eid);
    if (h === undefined) return;
    this.batch.setClip(h, fallbackClip);
    this.locked.add(h);
    const hero = this.heroes.get(h);
    if (hero) hero.animator.play(deathClip, 0.05);
    else this.forced.set(h, deathClip);
  }

  get heroCount(): number {
    return this.heroes.size;
  }

  get stats(): { instances: number; visible: number } {
    return this.batch.stats;
  }

  flush(camera: THREE.Camera, time: number): void {
    const dt = this.lastTime < 0 ? 0 : Math.min(0.1, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    this.choose(time);
    const focus = this.o.focus();
    for (const [h, hero] of this.heroes) {
      const p = this.pose.get(h);
      const eid = this.eidOf.get(h);
      if (!p || eid === undefined) continue;
      hero.animator.setLocomotion(this.o.speedOf(eid), false);
      if (focus) {
        const yaw = Math.atan2(focus.x - p.x, focus.z - p.z) - p.rot;
        hero.animator.lookAt(Math.atan2(Math.sin(yaw), Math.cos(yaw)));
      }
      writeJointMatrices(this.rig, this.rest, hero.animator.update(dt), this.matrices);
      this.batch.setHeroPose(h, hero.slot, this.matrices);
    }
    this.updateGaits();
    this.batch.flush(camera, time);
  }

  /** Crowd instances follow their entity's speed: idle, shamble or lurch, at a matching rate. */
  private updateGaits(): void {
    const gait = this.o.gait;
    if (!gait) return;
    for (const [h, eid] of this.eidOf) {
      if (this.heroes.has(h) || this.locked.has(h)) continue;
      const speed = this.o.speedOf(eid);
      const clip = gait(speed);
      const clipSpeed = this.batch.clipSpeed(clip);
      const rate = clipSpeed > 0 ? Math.max(0.2, speed / clipSpeed) : 1;
      const oldRate = this.gaitRate.get(h) ?? -1;
      if (this.gaitClip.get(h) === clip && Math.abs(rate - oldRate) < oldRate * 0.1) continue;
      this.batch.retime(h, clip, rate);
      this.gaitClip.set(h, clip);
      this.gaitRate.set(h, rate);
    }
  }

  /** Keeps the nearest instances inside the radius as heroes, with hysteresis so they don't flicker. */
  private choose(time: number): void {
    const focus = this.o.focus();
    const r2 = this.o.radius ** 2,
      keep2 = (this.o.radius * 1.25) ** 2;
    const d2 = (h: number) => {
      const p = this.pose.get(h);
      return focus && p ? (p.x - focus.x) ** 2 + (p.z - focus.z) ** 2 : Infinity;
    };
    for (const h of [...this.heroes.keys()]) if (d2(h) > keep2 && !this.dying(h)) this.demote(h);
    // Dying instances first, evicting the farthest living hero if every slot is taken.
    for (const [h, clip] of this.forced) {
      if (this.freeSlots.length === 0) this.evictFarthest(d2);
      if (!this.promote(h, time)) break;
      this.heroes.get(h)?.animator.play(clip, 0.05);
      this.forced.delete(h);
    }
    if (!focus || this.freeSlots.length === 0) return;
    const candidates = [...this.pose.keys()].filter((h) => !this.heroes.has(h) && d2(h) <= r2).sort((a, b) => d2(a) - d2(b));
    for (const h of candidates) if (!this.promote(h, time)) break;
  }

  private dying(h: number): boolean {
    const hero = this.heroes.get(h);
    return hero?.animator.action === 'zombie-death';
  }

  private evictFarthest(d2: (h: number) => number): void {
    let worst = -1,
      worstD = -1;
    for (const h of this.heroes.keys()) {
      if (this.dying(h)) continue;
      const d = d2(h);
      if (d > worstD) {
        worst = h;
        worstD = d;
      }
    }
    if (worst >= 0) this.demote(worst);
  }

  private promote(h: number, time: number): boolean {
    if (this.heroes.has(h)) return true;
    const slot = this.freeSlots.pop();
    if (slot === undefined) return false;
    const animator = this.spare.pop() ?? new Animator(this.o.locomotion, this.o.actions);
    const eid = this.eidOf.get(h);
    animator.setLocomotion(eid === undefined ? 0 : this.o.speedOf(eid), false);
    animator.snap();
    animator.setPhase(this.batch.phaseOf(h, time));
    this.heroes.set(h, { slot, animator });
    return true;
  }

  private demote(h: number): void {
    const hero = this.heroes.get(h);
    if (!hero) return;
    this.batch.clearHero(h, hero.animator.locomotionPhase);
    this.heroes.delete(h);
    this.freeSlots.push(hero.slot);
    hero.animator.reset();
    this.spare.push(hero.animator);
  }

  dispose(): void {
    this.batch.dispose();
  }
}
