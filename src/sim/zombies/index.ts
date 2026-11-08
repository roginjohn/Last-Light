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

/** Visual kind for a zombie type, e.g. "zombie/walker". */
export const zombieVisual = (zombieId: string): string => `zombie/${zombieId}`;

export interface ZombieStores {
  /** Index into `content.zombies.all`. */
  type: Uint16Array;
  heading: Float32Array;
  homeX: Float32Array;
  homeZ: Float32Array;
  leash: Float32Array;
}

/** Installs the zombie systems and spawns the given spawn groups. Returns the spawned entity ids. */
export function registerZombies(
  sim: Simulation,
  content: Content,
  spawnGroups: readonly string[],
): { Zombie: ZombieStores; spawned: number[]; brain: ReturnType<typeof registerZombieAI> } {
  const { Transform, Velocity, Visual, Body } = sim.c;
  const types = content.zombies.all;
  const Zombie: ZombieStores = { type: u16(), heading: f32(), homeX: f32(), homeZ: f32(), leash: f32() };
  const combat = getCombat(sim, content);

  const spawned: number[] = [];
  const spawnOne = (zombieId: string, x: number, z: number, leash: number): void => {
    const def = content.zombies.get(zombieId);
    const eid = sim.spawn(x, 0, z, sim.rng.range(-Math.PI, Math.PI));
    addComponent(sim.world, eid, Velocity);
    addComponent(sim.world, eid, Visual);
    addComponent(sim.world, eid, Body);
    addComponent(sim.world, eid, Zombie);
    Body.radius[eid] = def.radius;
    Visual.kind[eid] = zombieVisual(def.id);
    Zombie.type[eid] = types.indexOf(def);
    combat.makeHittable(eid, def.health, def.armor, def.knockbackResist);
    Zombie.heading[eid] = Transform.rot[eid]!;
    Zombie.homeX[eid] = x;
    Zombie.homeZ[eid] = z;
    Zombie.leash[eid] = leash;
    spawned.push(eid);
  };
  for (const groupId of spawnGroups) {
    const group = content.spawns.get(groupId);
    for (const m of group.members) spawnOne(m.zombie, m.x, m.z, group.leash);
    for (const s of group.scatter) {
      for (let i = 0; i < s.count; i++) {
        spawnOne(s.zombie, s.x + sim.rng.range(-s.width / 2, s.width / 2), s.z + sim.rng.range(-s.depth / 2, s.depth / 2), group.leash);
      }
    }
  }

  const brain = registerZombieAI(sim, content, Zombie);
  return { Zombie, spawned, brain };
}
