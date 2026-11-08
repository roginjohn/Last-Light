import { addComponent, query } from 'bitecs';
import type { Content } from '../../content';
import { f32, u16 } from '../components';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';

/**
 * Zombies spawned from content (B04). Every number comes from `content/zombies/` and
 * `content/balance/zombies.json`. For now they only shamble around where they spawned; senses,
 * chasing and attacks arrive with the AI in B09, and B05 swaps the visuals for the instanced crowd.
 */

/** Visual kind for a zombie type, e.g. "zombie/walker". */
export const zombieVisual = (zombieId: string): string => `zombie/${zombieId}`;

export interface ZombieStores {
  /** Index into `content.zombies.all`. */
  type: Uint16Array;
  health: Float32Array;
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
): { Zombie: ZombieStores; spawned: number[] } {
  const { Transform, Velocity, Visual } = sim.c;
  const types = content.zombies.all;
  const tuning = content.balance.zombies;
  const Zombie: ZombieStores = { type: u16(), health: f32(), heading: f32(), homeX: f32(), homeZ: f32(), leash: f32() };

  const spawned: number[] = [];
  for (const groupId of spawnGroups) {
    const group = content.spawns.get(groupId);
    for (const m of group.members) {
      const def = content.zombies.get(m.zombie);
      const eid = sim.spawn(m.x, 0, m.z, sim.rng.range(-Math.PI, Math.PI));
      addComponent(sim.world, eid, Velocity);
      addComponent(sim.world, eid, Visual);
      addComponent(sim.world, eid, Zombie);
      Visual.kind[eid] = zombieVisual(def.id);
      Zombie.type[eid] = types.indexOf(def);
      Zombie.health[eid] = def.health;
      Zombie.heading[eid] = Transform.rot[eid]!;
      Zombie.homeX[eid] = m.x;
      Zombie.homeZ[eid] = m.z;
      Zombie.leash[eid] = group.leash;
      spawned.push(eid);
    }
  }

  sim.addSystem(
    'zombies/shamble',
    (ctx: SimContext) => {
      for (const e of query(ctx.world, [Zombie, Velocity, Transform])) {
        const def = types[Zombie.type[e]!]!;
        const dx = Zombie.homeX[e]! - Transform.x[e]!,
          dz = Zombie.homeZ[e]! - Transform.z[e]!;
        let heading = Zombie.heading[e]! + ctx.rng.range(-tuning.wanderTurn, tuning.wanderTurn);
        if (Math.hypot(dx, dz) > Zombie.leash[e]!) heading = Math.atan2(dx, dz);
        Zombie.heading[e] = heading;
        const speed = def.speed * tuning.wanderSpeedScale;
        Velocity.x[e] = Math.sin(heading) * speed;
        Velocity.z[e] = Math.cos(heading) * speed;
      }
    },
    MOVEMENT_ORDER - 10,
  );
  return { Zombie, spawned };
}
