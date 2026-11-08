import { FixedStepClock } from '../core/fixedStep';
import type { Simulation } from '../sim/simulation';

/**
 * Runs the fixed-step simulation from frame time, with hit-stop (B08): a brief freeze on impact.
 * While frozen the sim doesn't step, but commands keep queueing, so input during a hit-stop is
 * never lost: it plays out on the first tick after.
 */
export class SimDriver {
  private freeze = 0;

  constructor(
    readonly sim: Simulation,
    readonly clock = new FixedStepClock(),
  ) {}

  /** Freezes the sim for `seconds` (the longer of this and any freeze already running). */
  hitStop(seconds: number): void {
    this.freeze = Math.max(this.freeze, seconds);
  }

  get frozen(): boolean {
    return this.freeze > 0;
  }

  /** Advances by one frame's delta; returns the ticks run (0 while frozen). */
  advance(dt: number): number {
    if (this.freeze > 0) {
      this.freeze -= dt;
      if (this.freeze > 0) return 0;
      dt = -this.freeze; // the part of this frame after the freeze ended
      this.freeze = 0;
    }
    const ticks = this.clock.advance(dt);
    for (let i = 0; i < ticks; i++) this.sim.step();
    return ticks;
  }
}
