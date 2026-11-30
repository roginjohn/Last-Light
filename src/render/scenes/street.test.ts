import { describe, expect, it } from 'vitest';
import { BuildKit } from '../../assets';
import { CONTENT } from '../../content';
import { wallBox } from '../../sim/base';
import { CollisionWorld } from '../../sim/collision';
import { buildStreet } from './street';
import { World } from '../../world';
import { worldColliders } from '../world/tileBuilder';

const site = CONTENT.sites.get(CONTENT.balance.scavenge.site);
const base = CONTENT.bases.get('pinewood-home');

describe('the street and its scavenging sites (B14)', () => {
  it('the content lists the street’s trees, brush and rocks in the same places and order', () => {
    const street = buildStreet(new BuildKit('pinewood-street'), 0);
    const group = street.getObjectByName('gather-nodes');
    const placed = (group?.children ?? []).map((o) => [Math.round(o.position.x * 10) / 10, Math.round(o.position.z * 10) / 10]);
    // Wet ground (B27) lies on the open map, away from the street: only the game's node visuals draw it.
    const nodes = site.lootables.filter((l) => l.model && l.model !== 'mud').map((l) => [l.x, l.z]);
    expect(placed).toEqual(nodes);
    expect(buildStreet(new BuildKit('pinewood-street'), 0, { nodes: false }).getObjectByName('gather-nodes')).toBeUndefined();
  });

  it('every lootable on the map can be reached on foot from home, out through the gate (B22: the whole map)', () => {
    const map = new World(CONTENT);
    const world = new CollisionWorld();
    world.addBoxes(worldColliders(map));
    const thick = CONTENT.balance.base.wallThickness;
    const seg = CONTENT.balance.build.segment;
    for (const w of base.walls)
      if (CONTENT.structures.get(w.structure).kind !== 'gate') world.addBox(wallBox(w.x, w.z, w.rot, seg, thick), 1);
    const r = CONTENT.balance.player.radius;
    // Flood-fill a 0.25 m grid of free spots for Rook's circle, starting at home.
    const STEP = 0.25,
      X0 = map.map.bounds.minX,
      Z0 = map.map.bounds.minZ,
      W = Math.round((map.map.bounds.maxX - X0) / STEP),
      H = Math.round((map.map.bounds.maxZ - Z0) / STEP);
    const free = (x: number, z: number) => !world.resolve(x, z, r, { x: 0, z: 0 });
    const seen = new Uint8Array(W * H);
    const queue = [Math.round((base.home.z - Z0) / STEP) * W + Math.round((base.home.x - X0) / STEP)];
    seen[queue[0] ?? 0] = 1;
    for (let c = queue.pop(); c !== undefined; c = queue.pop()) {
      const cx = c % W,
        cz = Math.floor(c / W);
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = cx + dx,
          nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= W || nz >= H || seen[nz * W + nx]) continue;
        if (!free(X0 + nx * STEP, Z0 + nz * STEP)) continue;
        seen[nz * W + nx] = 1;
        queue.push(nz * W + nx);
      }
    }
    const reach = CONTENT.balance.scavenge.reach - 0.1;
    const unreachable = site.lootables.filter((l) => {
      for (let x = l.x - reach; x <= l.x + reach; x += STEP)
        for (let z = l.z - reach; z <= l.z + reach; z += STEP) {
          const i = Math.round((z - Z0) / STEP) * W + Math.round((x - X0) / STEP);
          if (seen[i] && Math.hypot(X0 + (i % W) * STEP - l.x, Z0 + Math.floor(i / W) * STEP - l.z) <= reach) return false;
        }
      return true;
    });
    expect(unreachable.map((l) => `${l.kind} (${l.x}, ${l.z})`)).toEqual([]);
  });
});
