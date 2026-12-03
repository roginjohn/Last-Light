import { hasComponent, query } from 'bitecs';
import * as v from 'valibot';
import type { Content } from '../../content';
import { getCombat } from '../combat';
import type { Inventory } from '../inventory';
import { persist, S } from '../persist';
import type { PlayerHandle } from '../player';
import type { Simulation } from '../simulation';
import { getZombies } from '../zombies';
import { registerBloaters, type Cloud } from './bloater';
import { registerCrawlers, type Crawlers } from './crawler';
import { setRosterHook } from './hook';
import { registerHordes, type Hordes } from './hordes';
import { registerScreamers, type Screamers } from './screamer';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Debug only (`?debug=1`, tests): a zombie of that type `dx`, `dz` metres from Rook, facing him (B45). */
    'roster/debugSpawn': { zombie: string; dx: number; dz: number };
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    /** Rook met a zombie type for the first time (B45): it's in the field guide now. */
    'roster/met': { zombie: string };
  }
}

/** Seconds between looks for zombies Rook hasn't met yet. */
const LOOK = 0.5;

export interface Roster {
  crawlers: Crawlers;
  screamers: Screamers;
  clouds(): readonly Cloud[];
  hordes: Hordes;
  /** Zombie types Rook has met (the field guide). */
  met(): ReadonlySet<string>;
  /** Bumps when the field guide changes. */
  version(): number;
}

/**
 * The full zombie roster (B45, GAME_PLAN §7, mockup 10): the Crawler's ambush, the Screamer's shriek,
 * the Bloater's cloud, roaming hordes on the map, and the field guide of types Rook has met. Loads
 * after startup with its feature; the zombies themselves (bodies, AI, the director's waves) are
 * startup's, so a type's special behaviour starts once this is in.
 */
export function registerRoster(sim: Simulation, content: Content, player: PlayerHandle, inventory: Inventory): Roster | null {
  const rules = content.balance.roster;
  if (!rules) return null;
  const rook = player.eid;
  const zombies = getZombies(sim, content);
  const combat = getCombat(sim, content);
  const crawlers = registerCrawlers(sim, content, zombies, rook);
  const screamers = registerScreamers(sim, content, zombies, rook);
  const bloaters = registerBloaters(sim, content, zombies, rook, () => inventory.equipment.count(rules.bloater.mask) > 0);
  const hordes = registerHordes(sim, content, zombies, rook, player.home);
  const types = content.zombies.all;
  const { Transform: T, Visual } = sim.c;
  const met = new Set<string>();
  let version = 0,
    wait = 0;

  const meet = (id: string) => {
    if (met.has(id)) return;
    met.add(id);
    version++;
    sim.events.emit('roster/met', { zombie: id });
  };
  // Field guide: a type is met once one comes within `see` metres, in sight (not hiding).
  sim.addSystem('roster/guide', (ctx) => {
    for (const c of ctx.commands) {
      if (c.type !== 'roster/debugSpawn' || !content.zombies.has(c.payload.zombie)) continue;
      const x = T.x[rook]! + c.payload.dx,
        z = T.z[rook]! + c.payload.dz;
      const e = zombies.spawn(c.payload.zombie, x, z, 2);
      T.rot[e] = Math.atan2(-c.payload.dx, -c.payload.dz);
    }
    if ((wait -= ctx.dt) > 0) return;
    wait = LOOK;
    const rx = T.x[rook]!,
      rz = T.z[rook]!;
    for (const e of query(ctx.world, [zombies.Zombie])) {
      const id = types[zombies.Zombie.type[e]!]?.id;
      if (!id || met.has(id) || combat.isDead(e) || !hasComponent(ctx.world, e, Visual)) continue;
      if (Math.hypot(T.x[e]! - rx, T.z[e]! - rz) <= rules.guide.see) meet(id);
    }
  });
  // Killing one counts too (a trap at night, a takedown in the dark).
  sim.events.on('combat/death', (e) => {
    if (hasComponent(sim.world, e.target, zombies.Zombie)) meet(types[zombies.Zombie.type[e.target]!]?.id ?? '');
  });

  persist(sim, {
    key: 'roster',
    schema: v.object({ met: v.array(v.string()), hordes: v.array(v.tuple([S.num, S.num, S.num, v.boolean(), S.num])) }),
    save: () => ({ met: [...met], hordes: hordes.save() }),
    load: (d) => {
      met.clear();
      for (const id of d.met) if (types.some((z) => z.id === id)) met.add(id);
      hordes.load(d.hordes);
      version++;
    },
  });

  setRosterHook(sim, {
    spottedHordes: () => hordes.list().filter((h) => h.spotted && h.size > 0),
  });

  return { crawlers, screamers, clouds: bloaters.clouds, hordes, met: () => met, version: () => version };
}
