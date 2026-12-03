import type { Content } from '../../content';
import type { Rng } from '../../core/rng';
import type { BaseHandle } from '../base';
import type { SimContext } from '../simulation';

declare module '../../core/events' {
  interface GameEventMap {
    /** A piece caught fire (lightning, a spark, the fire next to it), burned out, or was put out (B44). */
    'hazards/fire': { wall: number; what: 'lit' | 'spread' | 'out' | 'doused' };
  }
}

type Rules = NonNullable<Content['balance']['hazards']>['fire'];

/**
 * Fire at the base (B44, GAME_PLAN §7): a burning piece takes `dps` for `burn` seconds (or until it
 * falls); each second it may catch one flammable piece within `reach` (`spread`), but never more than
 * `max` burn at once and never in wet weather. So a fire is bounded: in time (every fire burns out),
 * in number (`max`), and by the weather. A piece burns once per fire: a fire ends when nothing unburned
 * is left within reach.
 */
export class Fires {
  /** Wall → seconds left burning. */
  readonly burning = new Map<number, number>();
  /** Pieces this fire already burned: they don't catch again until every fire is out (so a fire always ends). */
  private readonly charred = new Set<number>();
  private tick = 0;

  constructor(
    private readonly rules: Rules,
    private readonly base: BaseHandle,
    private readonly rng: Rng,
  ) {}

  /** Whether that piece is one that burns, standing. */
  flammable(i: number): boolean {
    const W = this.base.walls;
    return W.exists[i] === 1 && W.active[i] === 1 && this.rules.burns.includes(W.structure[i] ?? '');
  }

  ignite(ctx: SimContext | null, i: number, how: 'lit' | 'spread', events: SimContext['events']): boolean {
    if (!this.flammable(i) || this.burning.has(i) || this.charred.has(i) || this.burning.size >= this.rules.max) return false;
    this.burning.set(i, this.rules.burn);
    (ctx?.events ?? events).emit('hazards/fire', { wall: i, what: how });
    return true;
  }

  douse(ctx: SimContext, i: number): void {
    if (!this.burning.delete(i)) return;
    ctx.events.emit('hazards/fire', { wall: i, what: 'doused' });
  }

  /** The burning piece within `r` of (x, z), nearest, or −1. */
  near(x: number, z: number, r: number): number {
    let best = -1,
      bestD = r;
    for (const i of this.burning.keys()) {
      const b = this.base.walls.box[i]!;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d <= bestD) [best, bestD] = [i, d];
    }
    return best;
  }

  /** One step: once a second, damage, burning out, and (dry weather only) spreading. */
  step(ctx: SimContext, wet: boolean): void {
    if (!this.burning.size) return void this.charred.clear();
    this.tick += ctx.dt;
    if (this.tick < 1) return;
    const dt = this.tick;
    this.tick = 0;
    const W = this.base.walls;
    for (const [i, left] of [...this.burning]) {
      if (W.exists[i] !== 1 || W.active[i] !== 1 || left - dt <= 0) {
        this.burning.delete(i);
        this.charred.add(i);
        ctx.events.emit('hazards/fire', { wall: i, what: 'out' });
        continue;
      }
      this.burning.set(i, left - dt);
      this.base.damage(i, this.rules.dps * dt);
      if (!wet && this.rng.next() < this.rules.spread * dt) this.catchNext(ctx, i);
    }
  }

  private catchNext(ctx: SimContext, from: number): void {
    const W = this.base.walls;
    const b = W.box[from]!;
    const next: number[] = [];
    for (let j = 0; j < W.box.length; j++)
      if (j !== from && !this.burning.has(j) && this.flammable(j) && Math.hypot(W.box[j]!.x - b.x, W.box[j]!.z - b.z) <= this.rules.reach)
        next.push(j);
    if (next.length) this.ignite(ctx, this.rng.pick(next), 'spread', ctx.events);
  }
}
