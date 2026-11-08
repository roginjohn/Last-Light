/**
 * Fixed-timestep clock (BUILD_PLAN.md §3.2).
 * The simulation always advances in equal steps (default 20 Hz); rendering interpolates
 * between the last two simulation states using `alpha`, so motion is smooth at any frame rate.
 */
const SIM_HZ = 20;
export const SIM_STEP = 1 / SIM_HZ;
/** Never run more than this many ticks in one frame (prevents a "spiral of death" after a stall). */
const MAX_TICKS_PER_FRAME = 5;

export class FixedStepClock {
  private accumulator = 0;
  private _alpha = 0;
  private _tick = 0;

  constructor(
    readonly step: number = SIM_STEP,
    readonly maxTicks: number = MAX_TICKS_PER_FRAME,
  ) {}

  /** Adds frame time and returns how many simulation ticks to run now. */
  advance(frameDelta: number): number {
    this.accumulator += Math.max(0, frameDelta);
    let ticks = Math.floor(this.accumulator / this.step);
    if (ticks > this.maxTicks) {
      ticks = this.maxTicks;
      this.accumulator = 0; // drop the backlog instead of catching up forever
    } else {
      this.accumulator -= ticks * this.step;
    }
    this._tick += ticks;
    this._alpha = this.accumulator / this.step;
    return ticks;
  }

  /** 0..1: how far rendering is between the previous and the current simulation state. */
  get alpha(): number {
    return this._alpha;
  }

  /** Total simulation ticks so far. */
  get tick(): number {
    return this._tick;
  }

  reset(): void {
    this.accumulator = 0;
    this._alpha = 0;
  }
}
