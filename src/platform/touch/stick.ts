/**
 * The floating stick (M1, MOBILE_PLAN §4.1): it appears where the thumb lands. Pure state, CSS px,
 * no DOM, so it's unit-tested. Push past the rim to sprint; hold it there to lock sprint.
 */
export interface StickOptions {
  /** Base radius, CSS px (60 = the 120 pt stick). */
  radius: number;
  /** Fraction of the radius that counts as no input. */
  deadzone: number;
  /** Past this fraction of the radius the stick sprints. */
  sprintAt: number;
  /** Seconds held past the rim before sprint locks (0 = never). */
  lockAfter: number;
}

export const DEFAULT_STICK: StickOptions = { radius: 60, deadzone: 0.15, sprintAt: 1.12, lockAfter: 0.6 };

export class FloatingStick {
  /** Base centre (where the thumb landed), CSS px. */
  ox = 0;
  oy = 0;
  /** Thumb position, CSS px. */
  x = 0;
  y = 0;
  active = false;
  /** Sprint locked (until the thumb lifts). */
  locked = false;
  private rimSince = -1;

  constructor(readonly opts: StickOptions = DEFAULT_STICK) {}

  start(x: number, y: number): void {
    this.ox = this.x = x;
    this.oy = this.y = y;
    this.active = true;
    this.locked = false;
    this.rimSince = -1;
  }

  /** Moves the thumb; `t` is seconds (for the sprint lock). Far past the rim the base follows the thumb. */
  move(x: number, y: number, t: number): void {
    this.x = x;
    this.y = y;
    const dx = x - this.ox,
      dy = y - this.oy,
      d = Math.hypot(dx, dy),
      far = this.opts.radius * 1.6;
    if (d > far) {
      this.ox = x - (dx / d) * far;
      this.oy = y - (dy / d) * far;
    }
    if (this.sprinting) {
      if (this.rimSince < 0) this.rimSince = t;
      if (this.opts.lockAfter > 0 && t - this.rimSince >= this.opts.lockAfter) this.locked = true;
    } else this.rimSince = -1;
  }

  end(): void {
    this.active = false;
    this.locked = false;
    this.rimSince = -1;
  }

  /** Raw thumb distance from the base, in radii. */
  get reach(): number {
    return Math.hypot(this.x - this.ox, this.y - this.oy) / this.opts.radius;
  }

  get sprinting(): boolean {
    return this.active && (this.locked || this.reach >= this.opts.sprintAt);
  }

  /** Move axis: x = right, y = up (screen), length 0..1, with the dead zone removed and rescaled. */
  axis(): { x: number; y: number } {
    if (!this.active) return { x: 0, y: 0 };
    const r = this.reach;
    if (r <= this.opts.deadzone) return { x: 0, y: 0 };
    const k = Math.min(1, (r - this.opts.deadzone) / (1 - this.opts.deadzone)) / r / this.opts.radius;
    return { x: (this.x - this.ox) * k, y: -(this.y - this.oy) * k };
  }

  /** Knob offset from the base, clamped to the rim (what the overlay draws). */
  knob(): { x: number; y: number } {
    const dx = this.x - this.ox,
      dy = this.y - this.oy,
      d = Math.hypot(dx, dy),
      max = this.opts.radius;
    return d <= max ? { x: dx, y: dy } : { x: (dx / d) * max, y: (dy / d) * max };
  }
}
