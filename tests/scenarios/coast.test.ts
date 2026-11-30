import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { BuildKit } from '../../src/assets';
import { tileColliders } from '../../src/render/world/tileBuilder';
import { CollisionWorld } from '../../src/sim/collision';
import { registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';
import { registerWater } from '../../src/sim/water';
import { getZombies } from '../../src/sim/zombies';
import { getNoise } from '../../src/sim/ai/senses';
import { registerRoamers } from '../../src/sim/zombies/roamers';
import { World, worldSites } from '../../src/world';
import { waterOf } from '../../src/world/water';

const W = CONTENT.balance.water;
const world = new World(CONTENT);
const map = world.map;
const def = map.def;
const HOME = CONTENT.bases.get('pinewood-home').home;
const regions = def.water.regions;
const region = (id: string) => regions.find((r) => r.id === id)!;

/** Every prop's colliders on the map, once. */
const collision = new CollisionWorld();
{
  const kit = new BuildKit('coast-colliders');
  for (const t of map.tiles) collision.addBoxes(tileColliders(kit, world.propsOf(t)).flat());
}
const out = { x: 0, z: 0 };

/** Open ground (and water) reached from home on a 1 m grid; `swim` allows swim-depth water. */
function reach(swim: boolean): (x: number, z: number) => boolean {
  const { minX, minZ, maxX, maxZ } = map.bounds;
  const w = Math.round(maxX - minX),
    h = Math.round(maxZ - minZ);
  const seen = new Uint8Array(w * h);
  const open = (i: number, j: number) => {
    const x = minX + i + 0.5,
      z = minZ + j + 0.5;
    if (collision.resolve(x, z, 0.35, out)) return false;
    return swim || map.depthAt(x, z) < W.swim;
  };
  const start = Math.floor(HOME.x - minX) + Math.floor(HOME.z - minZ) * w;
  seen[start] = 1;
  const queue = [start];
  for (let c = queue.pop(); c !== undefined; c = queue.pop()) {
    const i = c % w,
      j = (c - i) / w;
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const ni = i + di,
        nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= w || nj >= h) continue;
      const n = nj * w + ni;
      if (seen[n] || !open(ni, nj)) continue;
      seen[n] = 1;
      queue.push(n);
    }
  }
  return (x, z) => {
    const i = Math.floor(x - minX),
      j = Math.floor(z - minZ);
    return i >= 0 && j >= 0 && i < w && j < h && seen[j * w + i] === 1;
  };
}
const onFoot = reach(false);
const swimming = reach(true);

/** Points inside a region's outline (and on the map), on a coarse grid. */
function inside(id: string, step = 4): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  const { minX, minZ, maxX, maxZ } = map.bounds;
  for (let x = minX + 2; x < maxX; x += step)
    for (let z = minZ + 2; z < maxZ; z += step) if (map.water.bodyAt(x, z)?.id === id) out.push({ x, z });
  return out;
}

describe('the coast, the marsh, Lowtown and the islands (B33): the depth map', () => {
  it('carves each water area to its depth: the marsh wades, Lowtown and the bay need swimming (a boat, B36)', () => {
    const marsh = inside('reed-marsh').map((p) => map.depthAt(p.x, p.z));
    expect(marsh.length).toBeGreaterThan(50);
    expect(Math.max(...marsh)).toBeLessThan(W.swim); // wading all through
    expect(marsh.filter((d) => d >= W.wade).length / marsh.length).toBeGreaterThan(0.5);
    for (const id of ['flooded-lowtown', 'gull-bay']) {
      const depths = inside(id).map((p) => map.depthAt(p.x, p.z));
      expect(Math.max(...depths), id).toBeGreaterThan(W.swim + 0.4);
    }
    // The bay deepens away from its shore, and its islands are dry.
    const bay = region('gull-bay');
    const isle = bay.islands[0]!;
    const cx = isle.points.reduce((s, p) => s + p.x, 0) / isle.points.length,
      cz = isle.points.reduce((s, p) => s + p.z, 0) / isle.points.length;
    expect(map.depthAt(cx, cz)).toBe(0);
    expect(map.water.bodyAt(cx, cz)).toBeNull();
    expect(map.depthAt(240, 30)).toBeLessThan(map.depthAt(275, 30));
  });

  it('every water area is reached by its intended means', () => {
    for (const r of regions) {
      const pts = inside(r.id);
      if (r.access === 'wade')
        expect(
          pts.some((p) => onFoot(p.x, p.z)),
          `${r.id} on foot`,
        ).toBe(true);
      else {
        // Its deep heart needs swimming (or, from B36, a boat): not on foot, but reached swimming.
        const deep = pts.filter((p) => map.depthAt(p.x, p.z) >= W.swim + 0.3);
        expect(deep.length, r.id).toBeGreaterThan(0);
        expect(
          deep.some((p) => onFoot(p.x, p.z)),
          `${r.id} deep part on foot`,
        ).toBe(false);
        expect(
          deep.some((p) => swimming(p.x, p.z)),
          `${r.id} reached swimming`,
        ).toBe(true);
      }
    }
  });

  it('islands are reached only across the water: the lighthouse isle (Relay Mast 4) and Mirror Lake’s cache', () => {
    const mast = def.landmarks.find((l) => l.id === 'relay-mast-4')!;
    const lake = def.water.lakes[0]!.islands[0]!;
    for (const [label, x, z] of [
      ['lighthouse isle', mast.x + 2, mast.z + 2],
      ['Mirror Lake island', lake.x, lake.z - 2],
    ] as const) {
      expect(onFoot(x, z), `${label} on foot`).toBe(false);
      expect(swimming(x, z), `${label} swimming`).toBe(true);
    }
  });

  it('every place to search is reachable, the wet ones by swimming: wrecks, Lowtown, the island caches', () => {
    const missing = worldSites(CONTENT).filter((s) => {
      for (let dx = -1.8; dx <= 1.8; dx += 0.6)
        for (let dz = -1.8; dz <= 1.8; dz += 0.6) if (Math.hypot(dx, dz) <= 1.8 && swimming(s.x + dx, s.z + dz)) return false;
      return true;
    });
    expect(missing.map((s) => `${s.kind} at ${s.x.toFixed(1)},${s.z.toFixed(1)}`)).toEqual([]);
    const wet = worldSites(CONTENT).filter((s) => map.depthAt(s.x, s.z) >= W.swim);
    expect(wet.length).toBeGreaterThan(3);
  });
});

describe('the Drowned (B33)', () => {
  function scene(x: number, z: number) {
    const sim = new Simulation(4);
    registerWater(sim, CONTENT, waterOf(map));
    const p = registerPlayer(sim, CONTENT, { x, z });
    const zs = getZombies(sim, CONTENT);
    const step = (s: number) => {
      for (let i = 0; i < Math.round(s / SIM_STEP); i++) {
        sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false });
        sim.step();
      }
    };
    return { sim, p, zs, step };
  }
  const marshSpot = () =>
    inside('reed-marsh', 2).find((q) => {
      const d = map.depthAt(q.x, q.z);
      return d > 0.45 && d < 0.8;
    })!;

  it('lurk in the shallows of the marsh, Lowtown and the bay when Rook comes near', () => {
    const at = marshSpot();
    const g = scene(at.x + 30, at.z - 30 > 250 ? at.z - 30 : at.z);
    const T = g.sim.c.Transform;
    registerRoamers(g.sim, CONTENT, g.zs, g.p.eid, HOME);
    g.step(2);
    const drowned = [] as number[];
    for (let e = 0; e < 4096; e++) if (g.sim.c.Visual.kind[e] === 'zombie/drowned') drowned.push(e);
    expect(drowned.length).toBeGreaterThan(0);
    for (const e of drowned) {
      const d = map.depthAt(T.x[e]!, T.z[e]!);
      expect(d).toBeGreaterThan(0.3);
      expect(['sea', 'marsh', 'flood']).toContain(map.water.bodyAt(T.x[e]!, T.z[e]!)?.kind);
    }
  });

  it('are quick in the water and slow out of it, and can follow into deep water', () => {
    const at = marshSpot();
    const g = scene(at.x, at.z);
    const T = g.sim.c.Transform,
      V = g.sim.c.Velocity;
    const def = CONTENT.zombies.get('drowned');
    const Z = CONTENT.balance.zombies;
    // In the marsh, chasing Rook 4 m away (a splash tells it he's there).
    const wet = g.zs.spawn('drowned', at.x + 4, at.z, 20);
    getNoise(g.sim).emit(at.x, at.z, 12, 0, true);
    g.step(1.5);
    const wetSpeed = Math.hypot(V.x[wet]!, V.z[wet]!);
    expect(wetSpeed).toBeGreaterThan(def.speed * 1.2);
    expect(wetSpeed).toBeLessThanOrEqual(def.speed * Z.drownedWater + 1e-6);
    // On dry land, by home.
    const h = scene(HOME.x, HOME.z + 2);
    const dry = h.zs.spawn('drowned', HOME.x + 4, HOME.z + 2, 20);
    getNoise(h.sim).emit(HOME.x, HOME.z + 2, 12, 0, true);
    h.step(1.5);
    const drySpeed = Math.hypot(h.sim.c.Velocity.x[dry]!, h.sim.c.Velocity.z[dry]!);
    expect(drySpeed).toBeGreaterThan(def.speed * 0.4); // chasing, not wandering
    expect(drySpeed).toBeLessThan(def.speed * 0.7);
    // Unlike other zombies, they go into swim-depth water.
    expect(g.sim.c.Body.land[wet]).toBe(0);
    const walker = g.zs.spawn('walker', at.x, at.z, 4);
    expect(g.sim.c.Body.land[walker]).toBe(1);
    void T;
  });
});
