import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BuildKit } from '../../src/assets';
import { CONTENT } from '../../src/content';
import { tileColliders } from '../../src/render/world/tileBuilder';
import { buildTile } from '../../src/render/world/tileBuilder';
import { packTile, unpackTile } from '../../src/render/world/packTile';
import { TileStreamer, type TileSource } from '../../src/render/world/streaming';
import { World, type Tile } from '../../src/world';
import { lotOf } from '../../src/world/roadLogic';
import { validateWorld, type WorldPoints } from '../../src/world/validate';

const world = new World(CONTENT);
const map = world.map;
const kit = new BuildKit('test-colliders');
const boxesByTile = new Map(map.tiles.map((t) => [t.id, tileColliders(kit, world.propsOf(t))]));
const boxes = (t: Tile) => boxesByTile.get(t.id) ?? [];
const base = CONTENT.bases.get('pinewood-home');
const points: WorldPoints = {
  home: base.home,
  targets: [
    ...[CONTENT.sites.get(CONTENT.balance.scavenge.site)].flatMap((s) =>
      s.lootables.map((l, i) => ({ x: l.x, z: l.z, r: 0, label: `${s.id} site ${i} (${l.kind})` })),
    ),
    ...base.spawnPoints.map((p) => ({ x: p.x, z: p.z, r: p.radius, label: `spawn point ${p.id}` })),
    ...CONTENT.balance.radio.drop.sites.map((d) => ({ x: d.x, z: d.z, r: 1, label: `supply drop at ${d.name}` })),
  ],
  lots: [lotOf(base.id, base.walls)],
};
const checks = CONTENT.balance.world.checks;

describe('the map (B22)', () => {
  it('is a 12×12 grid of 48 m tiles (B31) with the base in the home tile', () => {
    expect(map.tiles).toHaveLength(144);
    expect(new Set(map.tiles.map((t) => t.id)).size).toBe(144);
    expect(map.tileAt(base.home.x, base.home.z)).toBe(map.home);
    expect(map.tileAt(-270, 0)).toBeUndefined();
    expect(map.tileAt(-80, 0)?.def.kit).toBe('town'); // Millbrook, west along the main road
    expect(map.ring(5, 5, 1)).toHaveLength(9);
    expect(map.ring(0, 0, 1).map((t) => t.id)).toEqual(['forest-0-0', 'forest-1-0', 'forest-0-1', 'forest-1-1']);
    // The hand-made street keeps its tiles, ids and place (cols and rows 4–6).
    expect(map.byId('street')).toMatchObject({ col: 5, row: 5, minX: -24, minZ: -24 });
  });

  it('shares heightmap edges between neighbours, so terrain meets without seams', () => {
    const n = map.def.heightmap;
    for (const t of map.tiles) {
      const east = map.at(t.col + 1, t.row);
      const south = map.at(t.col, t.row + 1);
      const a = map.heightmap(t);
      for (let j = 0; j < n && east; j++) expect(map.heightmap(east)[j * n]).toBeCloseTo(a[j * n + n - 1]!, 5);
      for (let i = 0; i < n && south; i++) expect(map.heightmap(south)[i]).toBeCloseTo(a[(n - 1) * n + i]!, 5);
    }
    // heightAt is continuous across an edge and matches the samples.
    expect(map.heightAt(-24.001, 13.3)).toBeCloseTo(map.heightAt(-23.999, 13.3), 2);
    expect(map.heightAt(-24, -20)).toBeCloseTo(map.height(-24, -20), 5);
  });

  it('is flat on roads, in flat areas and at the map edge, and rolling elsewhere', () => {
    expect(map.heightAt(-50, 0)).toBe(0);
    expect(map.heightAt(16, 50)).toBe(0); // the side road
    expect(map.heightAt(30, 0)).toBe(0); // the base
    expect(map.heightAt(-263.9, -120)).toBeCloseTo(0, 2);
    const rolling = map.tiles.flatMap((t) => [...map.heightmap(t)]).filter((h) => Math.abs(h) > 0.05);
    expect(rolling.length).toBeGreaterThan(1000);
  });

  it('assembles each tile the same way every time (seeded scatter)', () => {
    for (const t of map.tiles) expect(new World(CONTENT).propsOf(t)).toEqual(world.propsOf(t));
    const forest = world.propsOf(map.byId('forest'));
    expect(forest.filter((p) => p.scattered).length).toBeGreaterThan(30);
    // Different tiles with the same kit vary.
    const a = world.propsOf(map.byId('forest-west')).map((p) => p.x - map.byId('forest-west').minX);
    const b = forest.map((p) => p.x - map.byId('forest').minX);
    expect(a.slice(0, 5)).not.toEqual(b.slice(0, 5));
  });

  it('keeps scatter off roads, clearings and the tile edge', () => {
    for (const t of map.tiles)
      for (const p of world.propsOf(t).filter((x) => x.scattered)) {
        expect(map.roadDistance(p.x, p.z)).toBeGreaterThan(1.9);
        expect(world.clearings.every((c) => Math.hypot(p.x - c.x, p.z - c.z) >= c.r)).toBe(true);
        expect(map.tileAt(p.x, p.z)).toBe(t);
      }
  });
});

describe('the world checks (B22)', () => {
  it('pass on Pinewood: footprints, road lanes, home, crossings, every site and spawn point reachable', () => {
    expect(validateWorld(world, boxes, points, checks)).toEqual([]);
  });

  it('catch a road that ends at the compound, and one that ends with nowhere to go (B64)', () => {
    const def = map.def;
    const stub = { x: 21.5, z: 0, len: 3, width: 7, axis: 'x' as const }; // 1.0's street, up to x 23
    const lonely = { x: 0, z: -190, len: 10, width: 7, axis: 'x' as const }; // in the forest, trees all round
    const w = new World({
      ...CONTENT,
      maps: { ...CONTENT.maps, get: () => ({ ...def, roads: [...def.roads, stub, lonely] }) },
    } as unknown as typeof CONTENT);
    const issues = validateWorld(w, boxes, points, checks).filter((i) => i.check === 'ends');
    expect(issues.some((i) => i.message.includes('pinewood-home lot'))).toBe(true);
    expect(issues.some((i) => i.message.includes('(5.0, -190.0) with nowhere to go'))).toBe(true);
    expect(issues).toHaveLength(4); // the stub: against the lot and boxed in; both ends of the lonely road
  });

  it('catch a car parked across the road', () => {
    const blocked = (t: Tile) => (t.id === 'street-west' ? [...boxes(t), [{ x: -60, z: 0, hw: 0.9, hd: 3.6, rot: 0 }]] : boxes(t));
    const issues = validateWorld(world, blocked, points, checks);
    expect(issues.some((i) => i.check === 'road' && i.tile === 'street-west')).toBe(true);
  });

  it('catch a prop that reaches far past its tile', () => {
    const wide = (t: Tile) => (t.id === 'field' ? [...boxes(t), [{ x: 20, z: 60, hw: 12, hd: 1, rot: 0 }]] : boxes(t));
    expect(validateWorld(world, wide, points, checks).some((i) => i.check === 'overhang' && i.tile === 'field')).toBe(true);
  });

  it('catch a tile walled off, an unreachable site and a blocked home', () => {
    // Walls along the north-west corner tile's east and south edges cut it off from home.
    const fence = [
      { x: -216, z: -240, hw: 0.5, hd: 25, rot: 0 },
      { x: -240, z: -216, hw: 25, hd: 0.5, rot: 0 },
    ];
    const walled = (t: Tile) => (t.id === 'street' ? [...boxes(t), fence] : boxes(t));
    const issues = validateWorld(world, walled, points, checks);
    const cut = issues.filter((i) => i.check === 'crossing');
    expect(cut.map((i) => i.tile)).toEqual(['forest-0-0', 'forest-0-0']); // its edges east and south
    const boxed = validateWorld(world, boxes, { home: base.home, targets: [{ x: 0, z: -12, r: 0, label: 'inside a house' }] }, checks);
    expect(boxed.map((i) => i.message)).toEqual(["inside a house can't be reached"]);
    const home = (t: Tile) => (t === map.home ? [...boxes(t), [{ x: 30, z: 0, hw: 1, hd: 1, rot: 0 }]] : boxes(t));
    expect(validateWorld(world, home, points, checks).some((i) => i.check === 'home')).toBe(true);
  });
});

describe('tile models (B22)', () => {
  const job = { map: map.def, clearings: world.clearings, tile: 'street', grass: 0.3 };

  it('build the same through the worker format (pack → unpack)', () => {
    const built = buildTile(job);
    const tris = (o: THREE.Object3D) => {
      let n = 0;
      o.traverse((m) => {
        if (m instanceof THREE.Mesh) n += (m.geometry as THREE.BufferGeometry).attributes.position!.count;
      });
      return n;
    };
    const before = tris(built);
    const copy = unpackTile(packTile(built).packed, null);
    expect(tris(copy)).toBe(before);
    expect(copy.children.some((c) => c instanceof THREE.InstancedMesh && c.count > 100)).toBe(true); // grass
    expect(copy.children.length).toBeLessThan(30); // batched by surface
  });

  it("put props on the ground and colliders where the sim's are", () => {
    const k = new BuildKit('a');
    const a = tileColliders(k, world.propsOf(map.byId('forest')));
    const b = tileColliders(new BuildKit('b'), world.propsOf(map.byId('forest')));
    expect(a).toEqual(b); // each prop is seeded by itself, not by the kit or build order
  });
});

describe('streaming (B22)', () => {
  /** A fake tile source: one small mesh per tile, counting live geometries. */
  function fakeSource(): TileSource & { live: () => number } {
    let live = 0;
    return {
      live: () => live,
      build: async () => {
        const g = new THREE.Group();
        for (let i = 0; i < 3; i++) {
          const geo = new THREE.BoxGeometry();
          live++;
          geo.addEventListener('dispose', () => live--);
          g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial()));
        }
        return g;
      },
      dispose: () => {},
    };
  }
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it('loads the ring around the camera, nearest first, and unloads tiles two steps away', async () => {
    const scene = new THREE.Scene();
    const s = new TileStreamer(map, fakeSource(), scene, { load: 1, unload: 2 });
    s.update(-250, -250); // the north-west corner
    await s.ready();
    expect(s.stats.loaded).toBe(4);
    s.update(300, 300); // the opposite corner
    await s.ready();
    expect(['forest-0-0', 'forest-1-0', 'forest-0-1'].some((id) => s.has(id))).toBe(false);
    expect(s.has('sea-11-11')).toBe(true); // Gull Bay (B33)
    expect(s.stats.loaded).toBe(4);
    expect(scene.children).toHaveLength(4);
  });

  it('leaks nothing across 50 load/unload cycles', async () => {
    const scene = new THREE.Scene();
    const src = fakeSource();
    const s = new TileStreamer(map, src, scene, { load: 1, unload: 2 });
    s.update(-60, 0);
    await s.ready();
    const baseline = src.live();
    for (let i = 0; i < 50; i++) {
      s.update(60, 0); // the far side: the west column unloads, the east loads
      await s.ready();
      s.update(-60, 0);
      // Turn back before some builds land: those are disposed when they arrive.
      if (i % 5 === 0) await settle();
      await s.ready();
    }
    expect(src.live()).toBe(baseline);
    expect(scene.children).toHaveLength(s.stats.loaded);
    expect(s.stats.unloads).toBeGreaterThanOrEqual(50 * 6);
    s.dispose();
    expect(src.live()).toBe(0);
  });
});
