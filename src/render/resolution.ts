/**
 * Dynamic resolution (M1, MOBILE_PLAN §6.2): scales the render size between `min` and 1 so frames
 * stay inside the budget, e.g. on a phone that heats up over a long session. Pure and unit-tested;
 * the game applies `scale` to the renderer's pixel ratio. Steps are small and need a sustained
 * trend (hysteresis) so the image doesn't flicker.
 */
export class ResolutionGovernor {
  scale = 1;
  private avg = 0;
  private overFor = 0;
  private underFor = 0;

  constructor(
    /** Frame budget, ms (16.7 at 60 fps, 33.3 at 30). */
    public budgetMs: number,
    readonly min = 0.6,
    readonly max = 1,
  ) {}

  /** Feeds one frame's duration (ms) and the elapsed time (s). Returns true when `scale` changed. */
  update(frameMs: number, dt: number): boolean {
    this.avg = this.avg ? this.avg * 0.9 + frameMs * 0.1 : frameMs;
    const over = this.avg > this.budgetMs * 1.12,
      under = this.avg < this.budgetMs * 0.8;
    this.overFor = over ? this.overFor + dt : 0;
    this.underFor = under ? this.underFor + dt : 0;
    if (this.overFor >= 0.75 && this.scale > this.min) {
      this.scale = Math.max(this.min, Math.round((this.scale - 0.1) * 100) / 100);
      this.overFor = 0;
      return true;
    }
    if (this.underFor >= 3 && this.scale < this.max) {
      this.scale = Math.min(this.max, Math.round((this.scale + 0.05) * 100) / 100);
      this.underFor = 0;
      return true;
    }
    return false;
  }
}
