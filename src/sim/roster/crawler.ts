import { addComponent, entityExists, hasComponent, removeComponent } from 'bitecs';
import type { Content } from '../../content';
import { getPerception } from '../ai/senses';
import { getCombat } from '../combat';
import { getScout } from '../scout';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import type { Zombies } from '../zombies';

declare module '../../core/events' {
  interface GameEventMap {
    /** A hiding Crawler came out (B45): it grabbed Rook's legs (`grab`), or light or Scout's nose found it first. */
    'roster/crawler': { eid: number; grab: boolean };
  }
}

export interface Crawlers {
  /** Whether a Crawler is still hiding (no model, waiting). */
  hidden(eid: number): boolean;
  hiddenCount(): number;
  /** Legs grabbed so far. */
  grabs(): number;
}

/**
 * Crawlers (B45, GAME_PLAN §7, mockup 10): one met by day hides under cars and in the grass (no
 * model, still) until Rook comes within `lunge` metres, then lunges and grabs his legs: a heavy blow
 * that holds him (a stagger). The counters: light on it (the flashlight, a floodlight) or Scout's nose
 * within `nose` metres reveals it first, and a revealed Crawler only crawls and claws. Night waves'
 * Crawlers hunt in the open.
 */
export function registerCrawlers(sim: Simulation, content: Content, zombies: Zombies, rook: number): Crawlers {
  const rules = content.balance.roster!.crawler;
  const combat = getCombat(sim, content);
  const { Transform: T, Velocity: V, Visual, Body } = sim.c;
  const { bb } = zombies.brain;
  const types = content.zombies.all;
  const crawler = new Set(types.flatMap((z, i) => (z.behavior === 'crawler' ? [i] : [])));
  const hidden = new Set<number>();
  let grabs = 0;

  // Every Crawler starts hidden; a night wave's (a hunter, alerted just after it spawns) comes out at once, quietly.
  sim.events.on('zombie/spawned', (e) => {
    if (!crawler.has(zombies.Zombie.type[e.eid] ?? -1)) return;
    hidden.add(e.eid);
    removeComponent(sim.world, e.eid, Visual);
  });

  const reveal = (ctx: SimContext, e: number, grab: boolean | null) => {
    hidden.delete(e);
    if (entityExists(sim.world, e)) addComponent(sim.world, e, Visual);
    if (grab !== null) ctx.events.emit('roster/crawler', { eid: e, grab });
  };
  /** The lunge: it drags itself to Rook's feet, the blow lands and holds him. */
  const grab = (ctx: SimContext, e: number, d: number) => {
    const dx = T.x[rook]! - T.x[e]!,
      dz = T.z[rook]! - T.z[e]!;
    const k = Math.max(0, d - Body.radius[e]! - Body.radius[rook]! - 0.15) / Math.max(d, 1e-6);
    T.x[e] = T.x[e]! + dx * k;
    T.z[e] = T.z[e]! + dz * k;
    T.rot[e] = Math.atan2(dx, dz);
    const def = types[zombies.Zombie.type[e]!]!;
    combat.hurt(ctx, rook, def.damage * rules.grab);
    combat.Stagger.time[rook] = Math.max(combat.Stagger.time[rook]!, rules.hold);
    grabs++;
    reveal(ctx, e, true);
  };

  sim.addSystem(
    'roster/crawlers',
    (ctx) => {
      if (!hidden.size) return;
      const scout = getScout(sim)?.eid() ?? -1;
      const rookUp = !combat.isDead(rook);
      for (const e of hidden) {
        if (!entityExists(sim.world, e) || !hasComponent(sim.world, e, zombies.Zombie) || combat.isDead(e)) {
          hidden.delete(e);
          continue;
        }
        if (bb.hunter[e] === 1) {
          reveal(ctx, e, null); // a night hunter (or one a Screamer called) crawls in the open
          continue;
        }
        const x = T.x[e]!,
          z = T.z[e]!;
        const lit = getPerception(sim).slowAt(x, z) < 1;
        const sniffed = scout >= 0 && Math.hypot(T.x[scout]! - x, T.z[scout]! - z) <= rules.nose;
        const hurt = combat.Health.hp[e]! < combat.Health.max[e]!;
        if (lit || sniffed || hurt) {
          reveal(ctx, e, false);
          continue;
        }
        // Still and unseen: no chase, and no "?" or "!" over it.
        V.x[e] = V.z[e] = 0;
        bb.target[e] = 0;
        bb.seeing[e] = 0;
        const d = Math.hypot(T.x[rook]! - x, T.z[rook]! - z);
        if (rookUp && d <= rules.lunge && sim.collision.segmentClear(x, z, T.x[rook]!, T.z[rook]!)) grab(ctx, e, d);
      }
    },
    MOVEMENT_ORDER - 5,
  );

  return { hidden: (e) => hidden.has(e), hiddenCount: () => hidden.size, grabs: () => grabs };
}
