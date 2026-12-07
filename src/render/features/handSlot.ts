import type * as THREE from 'three';
import type { Grip } from '../../sim/player/held';

/** Builds the model of an item for the hand (null when there's none for it). */
export type HeldSource = (id: string, grip: Grip) => THREE.Object3D | null;

/** Seconds to lower the hand before a swap, and to raise it after (B63). */
export const LOWER_S = 0.12;
export const RAISE_S = 0.18;

/**
 * One hand (B63): shows the model of whatever the simulation says Rook holds. Each model is built
 * once, the first time it's needed, and kept; a change lowers the hand over 0.12 s, swaps at the
 * bottom and raises it over 0.18 s. Until the models' chunk has loaded the hand waits at the bottom
 * (the startup models, the crowbar, swap at once). No allocation per frame.
 */
export class HandSlot {
  /** The item whose model is showing ("" for empty hands). */
  shown = '';
  /** How far the hand is lowered: 0 up, 1 at the bottom of a swap. */
  lowered = 0;
  private readonly cache = new Map<string, THREE.Object3D | null>();
  private target = '';
  private grip: Grip | null = null;
  private settled = '';

  constructor(
    /** The group in the hand the models hang from. */
    readonly parent: THREE.Object3D,
    preset: Readonly<Record<string, THREE.Object3D>> = {},
  ) {
    for (const [id, o] of Object.entries(preset)) {
      o.visible = false;
      this.cache.set(id, o);
    }
  }

  /** The model showing, if any. */
  get model(): THREE.Object3D | null {
    return this.shown ? (this.cache.get(this.shown) ?? null) : null;
  }

  /** Takes the item the simulation says is in the hand and moves the swap along. */
  update(dt: number, id: string, grip: Grip | null, source: HeldSource | null): void {
    this.target = id;
    this.grip = grip;
    if (this.target === this.settled) {
      this.lowered = Math.max(0, this.lowered - dt / RAISE_S);
      return;
    }
    this.lowered = Math.min(1, this.lowered + dt / LOWER_S);
    if (this.lowered >= 1) this.swap(source);
  }

  /** Empties the hand at once (a weapon that just broke). */
  clear(): void {
    const m = this.model;
    if (m) m.visible = false;
    this.shown = this.settled = '';
  }

  private swap(source: HeldSource | null): void {
    const id = this.target;
    let next: THREE.Object3D | null = null;
    if (id) {
      if (!this.cache.has(id)) {
        if (!source) return; // wait at the bottom for the models' chunk
        const built = source(id, this.grip ?? 'blunt');
        if (built) this.parent.add(built);
        this.cache.set(id, built);
      }
      next = this.cache.get(id) ?? null;
    }
    const m = this.model;
    if (m) m.visible = false;
    if (next) next.visible = true;
    this.shown = next ? id : '';
    this.settled = id;
  }
}
