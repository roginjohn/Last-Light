import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { buildEdges } from '../../src/render/world/edges';
import { World } from '../../src/world';
import { edgePlan, roadExits, sideLength, SIDES } from '../../src/world/edges';

describe('the map edges (B64)', () => {
  for (const def of CONTENT.maps.all) {
    const map = new World(CONTENT, def.id).map;
    const plan = edgePlan(map);

    it(`${def.id}: every metre of every side has a barrier you can see`, () => {
      for (const side of SIDES) {
        const runs = plan.filter((r) => r.side === side);
        expect(runs[0]?.from).toBe(0);
        expect(runs.at(-1)?.to).toBe(sideLength(map, side));
        for (let i = 1; i < runs.length; i++) expect(runs[i]?.from).toBe(runs[i - 1]?.to);
        for (const r of runs) expect(r.to - r.from).toBeGreaterThanOrEqual(4);
      }
    });

    it(`${def.id}: a roadblock across every road that leaves the map`, () => {
      const exits = roadExits(map);
      expect(exits.length).toBeGreaterThan(0);
      for (const e of exits) {
        const at = e.side === 'n' || e.side === 's' ? e.x - map.bounds.minX : e.z - map.bounds.minZ;
        const block = plan.find(
          (r) => r.side === e.side && r.style === 'roadblock' && r.from <= at - e.width / 2 && r.to >= at + e.width / 2,
        );
        expect(block, `${e.side} ${e.x},${e.z}`).toBeDefined();
      }
      expect(plan.filter((r) => r.style === 'roadblock')).toHaveLength(exits.length);
    });

    it(`${def.id}: builds, a few batched meshes per tile length`, () => {
      const g = buildEdges(map, def.seed);
      let meshes = 0;
      g.traverse((o) => {
        if (o instanceof THREE.Mesh) meshes++;
      });
      const chunks = SIDES.reduce((n, s) => n + Math.ceil(sideLength(map, s) / def.tileSize), 0);
      expect(g.children.length).toBeLessThanOrEqual(chunks);
      expect(meshes).toBeGreaterThan(0);
      expect(meshes / g.children.length).toBeLessThan(25);
    });
  }

  it('Pinewood: woods, farms, town, sea and roads each get their own', () => {
    const map = new World(CONTENT, 'pinewood').map;
    const styles = new Set(edgePlan(map).map((r) => r.style));
    expect([...styles].sort()).toEqual(['buoys', 'fence', 'quarantine', 'roadblock', 'trees']);
    // Gull Bay runs the length of the east side.
    expect(edgePlan(map).filter((r) => r.side === 'e')).toEqual([{ side: 'e', style: 'buoys', from: 0, to: sideLength(map, 'e') }]);
  });
});
