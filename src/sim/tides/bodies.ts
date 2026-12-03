import { entityExists } from 'bitecs';
import type { Content } from '../../content';
import type { Rng } from '../../core/rng';
import { getCombat } from '../combat';
import type { SimContext, Simulation } from '../simulation';
import type { Zombies } from '../zombies';
import type { Tide } from './tide';

declare module '../../core/events' {
  interface GameEventMap {
    /** A tide took bodies near Rook (B47): `size` is the whole tide. */
    'tides/near': { id: number; size: number };
    /** Every zombie in a tide is dead (B47): it forms again days later. */
    'tides/wiped': { id: number };
  }
}

type Rules = NonNullable<Content['balance']['tides']>;

/**
 * A tide near Rook (B47, mockup 29: "only simulated per zombie near the player"): within `near`
 * metres it takes up to `max` zombies around its middle (its walkers, with some runners and
 * Crawlers), topped up from its far side as they fall, while it has more. Each one killed is gone
 * from the tide. Past `far` the living melt back into it.
 */
export function tideBodies(sim: Simulation, content: Content, rules: Rules, zombies: Zombies, rng: Rng) {
  const combat = getCombat(sim, content);
  const { Transform: T } = sim.c;
  const out = { x: 0, z: 0 };
  const b = rules.bodies;
  const open = (x: number, z: number) =>
    !(sim.water && sim.water.depth(x, z) >= sim.water.wade) && !sim.collision.resolve(x, z, 0.6, out, true);
  const kind = () => {
    const r = rng.next();
    return r < b.runners ? 'runner' : r < b.runners + b.crawlers ? 'crawler' : 'walker';
  };
  /** One zombie of the tide, `r` metres out at a seeded angle (or on the side away from Rook). */
  const one = (t: Tide, away: { x: number; z: number } | null): boolean => {
    for (let i = 0; i < 12; i++) {
      const a = away ? Math.atan2(t.x - away.x, t.z - away.z) + rng.range(-0.6, 0.6) : rng.range(-Math.PI, Math.PI);
      const r = away ? b.spread : Math.sqrt(rng.next()) * b.spread;
      const x = t.x + Math.sin(a) * r,
        z = t.z + Math.cos(a) * r;
      if (!open(x, z)) continue;
      t.members.push(zombies.spawn(kind(), x, z, b.spread));
      return true;
    }
    return false;
  };
  const melt = (t: Tide) => {
    for (const e of t.members) if (entityExists(sim.world, e)) sim.despawn(e);
    t.members.length = 0;
  };
  return {
    melt,
    /** Called each step for a living tide: bodies come and go with Rook; returns true if the tide was wiped out. */
    step(ctx: SimContext, t: Tide, rook: number, dt: number, day: number): boolean {
      const rx = T.x[rook] ?? 0,
        rz = T.z[rook] ?? 0;
      const d = Math.hypot(t.x - rx, t.z - rz);
      if (!t.members.length) {
        if (d > b.near || combat.isDead(rook)) return false;
        const n = Math.min(b.max, t.size);
        for (let i = 0; i < n; i++) one(t, null);
        t.refill = b.refill;
        if (t.members.length) ctx.events.emit('tides/near', { id: t.id, size: t.size });
        return false;
      }
      const alive = t.members.filter((e) => entityExists(sim.world, e) && !combat.isDead(e));
      t.size = Math.max(0, t.size - (t.members.length - alive.length));
      t.members = alive;
      if (t.size <= 0) {
        melt(t);
        t.gone = day;
        ctx.events.emit('tides/wiped', { id: t.id });
        return true;
      }
      if (d > b.far) {
        melt(t);
        return false;
      }
      if ((t.refill -= dt) <= 0 && alive.length < Math.min(b.max, t.size)) {
        t.refill = b.refill;
        one(t, { x: rx, z: rz });
      }
      return false;
    },
  };
}
