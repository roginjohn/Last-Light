/**
 * Dynamic resolution (M1, MOBILE_PLAN §6.2): scales the render size between `min` and 1 so frames
 * arrive on time, e.g. on a phone that heats up over a long session. Pure and unit-tested; the game
 * applies `scale` to the renderer's pixel ratio.
 *
 * It watches **the time between frames**, not how long the script ran: a phone whose GPU can't keep
 * up spends almost no script time, it just presents frames late.
 * - **Down:** frames late for 0.75 s → one step (0.1) down.
 * - **Up:** frames on time for a while → one small step (0.05) up, as a probe. If that makes frames
 *   late again, it steps back and waits twice as long before the next probe (up to a minute), so
 *   the picture doesn't pump between two sizes.
 * - **A pace it can't beat:** if frames are still late at the smallest size, resolution isn't what's
 *   slow: the display is capped (iOS Low Power Mode shows pages at 30 frames a second), or the
 *   scene is too heavy for 60 at any size. It takes the pace it gets as the budget and climbs back
 *   to the biggest size that holds it, until frames get faster again.
 */
export class ResolutionGovernor {
  scale = 1;
  /** A slower pace the display or the device imposes whatever the resolution (ms between frames), or 0. */
  cap = 0;
  private avg = 0;
  private lateFor = 0;
  private onTimeFor = 0;
  private sinceUp = Infinity;
  private wait: number;

  constructor(
    /** The pace to hold, ms between frames (16.7 at 60 fps, 33.3 with the battery saver's 30). */
    public targetMs: number,
    readonly min = 0.6,
    readonly max = 1,
    /** Seconds on time before the first probe upward. */
    private readonly firstWait = 3,
  ) {
    this.wait = firstWait;
  }

  /** Feeds the time since the last frame (ms; the same span as `dt`, in seconds). Returns true when `scale` changed. */
  update(intervalMs: number, dt: number): boolean {
    if (intervalMs > STALL_MS) return false; // a stall (tab switch, a tile loading), not a trend
    this.avg = this.avg ? this.avg * 0.9 + intervalMs * 0.1 : intervalMs;
    if (this.cap && (this.avg < this.cap * 0.8 || this.cap <= this.targetMs)) {
      // Frames got faster: whatever held the pace back is gone. Probe upward promptly again.
      this.cap = 0;
      this.wait = this.firstWait;
    }
    const budget = Math.max(this.targetMs, this.cap);
    const late = this.avg > budget * 1.12;
    this.lateFor = late ? this.lateFor + dt : 0;
    this.onTimeFor = late ? 0 : this.onTimeFor + dt;
    this.sinceUp += dt;

    if (this.lateFor >= 0.75) return this.onLate();
    if (this.onTimeFor >= this.wait && this.scale < this.max) {
      if (this.sinceUp >= PROBE_WINDOW && this.sinceUp !== Infinity) this.wait = this.firstWait; // the last probe held
      this.onTimeFor = 0;
      this.sinceUp = 0;
      return this.set(this.scale + 0.05);
    }
    return false;
  }

  /** Frames have been late for a while: step down, or learn the pace if already at the smallest size. */
  private onLate(): boolean {
    this.lateFor = 0;
    if (this.scale > this.min) {
      // Late right after a probe: that size is too much for now. Step back to the size that held,
      // and wait twice as long before trying again.
      const failedProbe = this.sinceUp < PROBE_WINDOW;
      if (failedProbe) this.wait = Math.min(MAX_WAIT, this.wait * 2);
      this.sinceUp = Infinity;
      return this.set(this.scale - (failedProbe ? 0.05 : 0.1));
    }
    // Smallest size and still late: resolution isn't the limit. Hold this pace instead.
    this.cap = this.avg;
    this.wait = this.firstWait;
    return false;
  }

  private set(scale: number): boolean {
    const next = Math.min(this.max, Math.max(this.min, Math.round(scale * 100) / 100));
    const changed = next !== this.scale;
    this.scale = next;
    return changed;
  }
}

/** Frames further apart than this are stalls, not a pace. */
const STALL_MS = 250;
/** A probe upward that brings late frames within this many seconds has failed. */
const PROBE_WINDOW = 5;
const MAX_WAIT = 60;
