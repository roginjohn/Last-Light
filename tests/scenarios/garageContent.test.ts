import { describe, expect, it } from 'vitest';
import { BuildKit } from '../../src/assets';
import { CONTENT } from '../../src/content';
import { tileColliders } from '../../src/render/world/tileBuilder';
import { CollisionWorld } from '../../src/sim/collision';
import { World } from '../../src/world';

const V = CONTENT.balance.vehicles;

describe('garage (B34): content', () => {
  it('every required slot has a part to fill it that can be crafted or found (B49: or the shipyard restores)', () => {
    const found = new Set([
      ...CONTENT.loot.all.flatMap((t) => t.entries.map((e) => e.item)),
      ...(CONTENT.balance.shipyard?.stages ?? []).flatMap((st) => Object.values(st.parts)),
    ]);
    const made = new Set(CONTENT.recipes.all.map((r) => r.output.item));
    for (const veh of V.vehicles) {
      if (veh.frame) expect(made.has(veh.frame) || found.has(veh.frame), veh.frame).toBe(true);
      for (const slot of veh.slots.filter((x) => x.required)) {
        const parts = CONTENT.items.all.filter((i) => i.part?.kind === slot.kind && i.part.fits.includes(veh.id));
        expect(
          parts.some((p) => made.has(p.id) || found.has(p.id)),
          `${veh.id}.${slot.id}`,
        ).toBe(true);
      }
    }
  });

  it('every donor stands on open, dry ground, clear of the map’s props', () => {
    const world = new World(CONTENT);
    const collision = new CollisionWorld();
    const kit = new BuildKit('donor-check');
    for (const d of V.donors) {
      const tile = world.map.tiles.find((t) => d.x >= t.minX && d.x < t.maxX && d.z >= t.minZ && d.z < t.maxZ)!;
      for (const t of world.map.tiles.filter((x) => Math.abs(x.col - tile.col) <= 1 && Math.abs(x.row - tile.row) <= 1))
        collision.addBoxes(tileColliders(kit, world.propsOf(t)).flat());
      expect(world.map.depthAt(d.x, d.z), d.id).toBe(0);
      for (const [dx, dz] of [
        [0, 0],
        [3, 0],
        [-3, 0],
        [0, 2],
        [0, -2],
      ] as const)
        expect(collision.resolve(d.x + dx, d.z + dz, 0.6, { x: 0, z: 0 }), `${d.id} ${dx},${dz}`).toBe(false);
    }
  });
});
