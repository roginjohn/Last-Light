import { entityExists, query } from 'bitecs';
import type { Content } from '../../content';
import { getNoise } from '../ai/senses';
import { getCombat } from '../combat';
import { MOVEMENT_ORDER, type Simulation, type SimContext } from '../simulation';
import type { Zombies } from '../zombies';

declare module '../../core/events' {
  interface GameEventMap {
    /** A Screamer started drawing breath (`draw`) or was cut off (`cut`) before it could shriek (B45). */
    'roster/screamer': { eid: number; what: 'draw' | 'cut' };
    /** A Screamer shrieked (B45): `called` zombies within reach now hunt Rook. */
    'roster/shriek': { eid: number; x: number; z: number; called: number };
  }
}

export interface Screamers {
  /** Whether a Screamer is drawing breath to shriek. */
  drawing(eid: number): boolean;
  shrieks(): number;
}

/**
 * Screamers (B45, GAME_PLAN §7, mockup 10): one that sees Rook stops and draws breath for `windup`
 * seconds, then shrieks: every zombie within `radius` metres hunts him, and the noise carries as far
 * (roaming hordes turn toward it). The counter is to kill it quietly and fast: a takedown before it
 * sees you, or a blow that staggers or kills it while it draws breath, and there's no shriek.
 */
export function registerScreamers(sim: Simulation, content: Content, zombies: Zombies, rook: number): Screamers {
  const rules = content.balance.roster!.screamer;
  const combat = getCombat(sim, content);
  const noise = getNoise(sim);
  const { Transform: T, Velocity: V } = sim.c;
  const { Zombie, brain } = zombies;
  const screamer = new Set(content.zombies.all.flatMap((z, i) => (z.behavior === 'screamer' ? [i] : [])));
  const drawn = new Map<number, number>();
  const ready = new Map<number, number>();
  let shrieks = 0;

  const shriek = (ctx: SimContext, e: number, now: number) => {
    const x = T.x[e]!,
      z = T.z[e]!;
    let called = 0;
    for (const o of query(ctx.world, [Zombie])) {
      if (o === e || combat.isDead(o) || brain.bb.hunter[o] === 1) continue;
      if (Math.hypot(T.x[o]! - x, T.z[o]! - z) > rules.radius) continue;
      brain.alert(o);
      called++;
    }
    noise.emit(x, z, rules.radius, now);
    drawn.delete(e);
    ready.set(e, now + rules.cooldown);
    shrieks++;
    ctx.events.emit('roster/shriek', { eid: e, x, z, called });
  };

  sim.addSystem(
    'roster/screamers',
    (ctx) => {
      const now = ctx.tick * ctx.dt;
      for (const [e] of drawn) if (!entityExists(ctx.world, e) || combat.isDead(e)) drawn.delete(e);
      for (const e of query(ctx.world, [Zombie])) {
        if (!screamer.has(Zombie.type[e]!) || combat.isDead(e)) continue;
        const t = drawn.get(e);
        if (t !== undefined) {
          if (combat.isDisabled(e)) {
            drawn.delete(e); // staggered mid-breath: no shriek
            ready.set(e, now + rules.cooldown / 4);
            ctx.events.emit('roster/screamer', { eid: e, what: 'cut' });
            continue;
          }
          V.x[e] = V.z[e] = 0;
          T.rot[e] = Math.atan2(T.x[rook]! - T.x[e]!, T.z[rook]! - T.z[e]!);
          if (t + ctx.dt >= rules.windup) shriek(ctx, e, now);
          else drawn.set(e, t + ctx.dt);
        } else if (brain.bb.seeing[e] === 1 && now >= (ready.get(e) ?? 0) && !combat.isDead(rook)) {
          drawn.set(e, 0);
          V.x[e] = V.z[e] = 0;
          ctx.events.emit('roster/screamer', { eid: e, what: 'draw' });
        }
      }
    },
    MOVEMENT_ORDER - 5,
  );

  return { drawing: (e) => drawn.has(e), shrieks: () => shrieks };
}
