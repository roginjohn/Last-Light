import { addComponent } from 'bitecs';
import type { Content } from '../../content';
import { registerZombieAI } from '../ai/brain';
import { getCombat } from '../combat';
import { f32, u16 } from '../components';
import type { Simulation } from '../simulation';

/**
 * Zombies spawned from content (B04), hunting with the AI from B09 (`sim/ai`): they wander near
 * where they spawned until they see or hear something. Every number comes from `content/zombies/`
 * and `content/balance/`.
 */

declare module '../../core/events' {
  interface GameEventMap {
    /** A zombie was spawned (B45: the roster hides day Crawlers). Reused object. */
    'zombie/spawned': { eid: number; zombie: string };
  }
}

/** Visual kind for a zombie type, e.g. "zombie/walker". */
export const zombieVisual = (zombieId: string): string => `zombie/${zombieId}`;

interface ZombieStores {
  /** Index into `content.zombies.all`. */
  type: Uint16Array;
  heading: Float32Array;
  homeX: Float32Array;
  homeZ: Float32Array;
  leash: Float32Array;
}

export interface Zombies {
  Zombie: ZombieStores;
  brain: ReturnType<typeof registerZombieAI>;
  /** Spawns one zombie of a content type; it wanders within `leash` of (x, z) until it notices something. */
  spawn(zombieId: string, x: number, z: number, leash: number): number;
}

const modules = new WeakMap<Simulation, Zombies>();

/** The zombie module if something created it (B15 stealth looks without creating one). */
export function peekZombies(sim: Simulation): Zombies | undefined {
  return modules.get(sim);
}

/** The simulation's zombie module (stores, AI and a spawner), created on first use. */
export function getZombies(sim: Simulation, content: Content): Zombies {
  const existing = modules.get(sim);
  if (existing) return existing;
  const { Transform, Velocity, Visual, Body } = sim.c;
  const types = content.zombies.all;
  const Zombie: ZombieStores = { type: u16(), heading: f32(), homeX: f32(), homeZ: f32(), leash: f32() };
  const combat = getCombat(sim, content);
  const brain = registerZombieAI(sim, content, Zombie);
  const spawned = { eid: 0, zombie: '' };
  const spawn = (zombieId: string, x: number, z: number, leash: number): number => {
    const def = content.zombies.get(zombieId);
    const eid = sim.spawn(x, 0, z, sim.rng.range(-Math.PI, Math.PI));
    addComponent(sim.world, eid, Velocity);
    addComponent(sim.world, eid, Visual);
    addComponent(sim.world, eid, Body);
    addComponent(sim.world, eid, Zombie);
    Body.radius[eid] = def.radius;
    Body.land[eid] = def.behavior === 'drowned' ? 0 : 1; // never into swim-depth water (B26), except the Drowned (B33)
    Visual.kind[eid] = zombieVisual(def.id);
    Zombie.type[eid] = types.indexOf(def);
    combat.makeHittable(eid, def.health, def.armor, def.knockbackResist);
    Zombie.heading[eid] = Transform.rot[eid]!;
    Zombie.homeX[eid] = x;
    Zombie.homeZ[eid] = z;
    Zombie.leash[eid] = leash;
    brain.reset(eid);
    spawned.eid = eid;
    spawned.zombie = def.id;
    sim.events.emit('zombie/spawned', spawned);
    return eid;
  };
  const zombies: Zombies = { Zombie, brain, spawn };
  modules.set(sim, zombies);
  return zombies;
}

/** Spawns content spawn groups (creating the zombie module if needed). Returns the spawned entity ids. */
export function registerZombies(sim: Simulation, content: Content, spawnGroups: readonly string[]): Zombies & { spawned: number[] } {
  const zombies = getZombies(sim, content);
  const spawned: number[] = [];
  for (const groupId of spawnGroups) {
    const group = content.spawns.get(groupId);
    for (const m of group.members) spawned.push(zombies.spawn(m.zombie, m.x, m.z, group.leash));
    for (const s of group.scatter) {
      for (let i = 0; i < s.count; i++) {
        spawned.push(
          zombies.spawn(
            s.zombie,
            s.x + sim.rng.range(-s.width / 2, s.width / 2),
            s.z + sim.rng.range(-s.depth / 2, s.depth / 2),
            group.leash,
          ),
        );
      }
    }
  }
  return { ...zombies, spawned };
}
