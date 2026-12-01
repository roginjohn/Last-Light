import type { Content } from '../../content';
import type { BaseHandle } from '../base';
import type { PlannedWave } from '../director/plan';
import type { SimContext, Simulation } from '../simulation';
import type { Zombies } from '../zombies';
import { setSiege } from './hook';
import { simulateWave, type SiegeGroup, type SiegeResult, type SiegeWall } from './simulate';

/** The home's defences as the siege sees them: walls and gates that still exist (by base wall id). */
export function homeWalls(base: BaseHandle, home: (i: number) => boolean = () => true): { ids: number[]; walls: SiegeWall[] } {
  const W = base.walls;
  const ids = W.box.map((_, i) => i).filter((i) => W.exists[i] === 1 && W.station[i] !== 1 && home(i));
  return {
    ids,
    walls: ids.map((i) => ({ x: W.box[i]!.x, z: W.box[i]!.z, hp: W.active[i] ? W.hp[i]! : 0, gate: W.gate[i] === 1 })),
  };
}

/**
 * One planned wave against the home's walls (B38): its groups from their spawn points, the zombies'
 * own numbers. The result is by base wall id.
 */
function siegeWave(
  content: Content,
  base: BaseHandle,
  wave: PlannedWave,
  slow: (x: number, z: number) => number = () => 1,
  home: (i: number) => boolean = () => true,
): SiegeResult {
  const def = content.bases.get(base.id);
  const { ids, walls } = homeWalls(base, home);
  const groups: SiegeGroup[] = wave.spawns.flatMap((s) => {
    const p = def.spawnPoints.find((x) => x.id === s.point);
    if (!p || !content.zombies.has(s.zombie)) return [];
    const z = content.zombies.get(s.zombie);
    return [
      {
        zombie: { ...z, brute: z.behavior === 'brute' },
        count: s.count,
        from: { x: p.x, z: p.z },
      },
    ];
  });
  const r = simulateWave(walls, groups, base.home, wave.timeout, content.balance.director.siege, slow);
  const damage = base.walls.box.map(() => 0);
  r.damage.forEach((d, k) => (damage[ids[k]!] = d));
  return { damage, broken: r.broken.map((k) => ids[k]!) };
}

/** The siege's blows land as zombies' would (`ai/wallHit`, no zombie): walls break and breaches cost as usual. */
function applySiege(ctx: SimContext, r: SiegeResult): { damage: number; broken: number } {
  let damage = 0;
  r.damage.forEach((d, wall) => {
    if (d <= 0) return;
    damage += d;
    ctx.events.emit('ai/wallHit', { wall, damage: d, eid: -1 });
  });
  return { damage, broken: r.broken.length };
}

/**
 * The hunters (B38): while the home's siege is simulated, a share of each group comes for Rook where
 * he is, from `ring` metres off, on dry, open ground. Returns their entities.
 */
function huntersNear(
  sim: Simulation,
  zombies: Zombies,
  wave: PlannedWave,
  share: number,
  at: { x: number; z: number },
  ring: number,
): number[] {
  const out: number[] = [];
  const free = { x: 0, z: 0 };
  for (const s of wave.spawns) {
    const n = Math.floor(s.count * share + sim.rng.next());
    for (let i = 0; i < n; i++) {
      for (let tries = 0; tries < 12; tries++) {
        const a = sim.rng.range(-Math.PI, Math.PI);
        const x = at.x + Math.sin(a) * ring,
          z = at.z + Math.cos(a) * ring;
        if ((sim.water?.depth(x, z) ?? 0) >= (sim.water?.wade ?? Infinity) || sim.collision.resolve(x, z, 0.5, free, true)) continue;
        const e = zombies.spawn(s.zombie, x, z, ring);
        zombies.brain.alert(e);
        out.push(e);
        break;
      }
    }
  }
  return out;
}

/** The night director simulates the home's siege from now on while Rook is away (B38). */
export function enableSiege(sim: Simulation): void {
  setSiege(sim, { wave: siegeWave, land: applySiege, hunters: huntersNear });
}
