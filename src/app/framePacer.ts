/**
 * Frame pacing for the battery saver (M1; fixed in B17): renders at most `maxFps` frames a second.
 * A skipped frame's time is carried into the next rendered one, so the game keeps its real speed.
 */
export class FramePacer {
  private last = -Infinity;
  private pending = 0;

  /** Called every animation frame. Returns the seconds to simulate and render now, or null to skip this frame. */
  frame(now: number, delta: number, cap: boolean, maxFps = 30): number | null {
    this.pending += delta;
    // A few ms of slack so a 60 Hz display alternates draw / skip instead of drifting.
    if (cap && now - this.last < 1000 / maxFps - 4) return null;
    this.last = now;
    const dt = this.pending;
    this.pending = 0;
    return dt;
  }
}
