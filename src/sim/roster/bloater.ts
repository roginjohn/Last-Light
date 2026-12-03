import { query } from 'bitecs';
import type { Content } from '../../content';
import { getCombat } from '../combat';
import { MOVEMENT_ORDER, type Simulation } from '../simulation';
import type { Zombies } from '../zombies';

declare module '../../core/events' {
  interface GameEventMap {
    /** A Bloater burst (B45): a toxic cloud at (x, z), `radius` metres, for `seconds`. */
    'roster/cloud': { x: number; z: number; radius: number; seconds: number };
    /** Rook walked into a Bloater's cloud (once per cloud); `masked` if his gas mask keeps it out. */
    'roster/gassed': { masked: boolean };
  }
}

export interface Cloud {
  x: number;
  z: number;
  left: number;
  /** Rook has been told about this one. */
  told: boolean;
}

/**
 * Bloaters (B45, GAME_PLAN §7, mockup 10): one bursts when it dies, however it dies, into a toxic
 * cloud that hurts Rook inside it (unless he wears the gas mask) and the zombies around it. The
 * counter is to kill it away from you: a trap, fire, or a long reach and a step back (B50 adds bottles
 * and arrows); a Bloater that bursts in the middle of the horde at your wall thins it for you.
 */
export function registerBloaters(
  sim: Simulation,
  content: Content,
  zombies: Zombies,
  rook: number,
  masked: () => boolean,
): { clouds(): readonly Cloud[] } {
  const rules = content.balance.roster!.bloater;
  const combat = getCombat(sim, content);
  const { Transform: T } = sim.c;
  const { Zombie } = zombies;
  const bloater = new Set(content.zombies.all.flatMap((z, i) => (z.behavior === 'bloater' ? [i] : [])));
  const clouds: Cloud[] = [];

  sim.events.on('combat/death', (e) => {
    if (!bloater.has(Zombie.type[e.target] ?? -1)) return;
    clouds.push({ x: e.x, z: e.z, left: rules.seconds, told: false });
    sim.events.emit('roster/cloud', { x: e.x, z: e.z, radius: rules.radius, seconds: rules.seconds });
  });

  sim.addSystem(
    'roster/clouds',
    (ctx) => {
      for (let i = clouds.length - 1; i >= 0; i--) {
        const c = clouds[i]!;
        c.left -= ctx.dt;
        if (c.left <= 0) {
          clouds.splice(i, 1);
          continue;
        }
        if (!combat.isDead(rook) && Math.hypot(T.x[rook]! - c.x, T.z[rook]! - c.z) <= rules.radius) {
          const safe = masked();
          if (!c.told) {
            c.told = true;
            ctx.events.emit('roster/gassed', { masked: safe });
          }
          if (!safe) combat.hurt(ctx, rook, rules.dps * ctx.dt);
        }
        for (const e of query(ctx.world, [Zombie])) {
          if (bloater.has(Zombie.type[e]!) || combat.isDead(e)) continue;
          if (Math.hypot(T.x[e]! - c.x, T.z[e]! - c.z) <= rules.radius) combat.hurt(ctx, e, rules.zombieDps * ctx.dt);
        }
      }
    },
    MOVEMENT_ORDER - 4,
  );

  return { clouds: () => clouds };
}
