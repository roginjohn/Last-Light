import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { EQUIP_SLOTS } from '../../src/content/schemas';
import { Rng } from '../../src/core/rng';
import { getCombat } from '../../src/sim/combat';
import { registerInventory, type ContainerId, type Inventory, type InventoryOp } from '../../src/sim/inventory';
import { registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';

const HOME = { x: 30, z: 0 };
const idle = { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false };
const PRIMARY = EQUIP_SLOTS.indexOf('primary');
const weaponIndex = (id: string) => CONTENT.weapons.all.findIndex((w) => w.id === id);

function scene(opts: { stash?: boolean; at?: { x: number; z: number } } = {}) {
  const sim = new Simulation(5);
  const p = registerPlayer(sim, CONTENT, opts.at ?? HOME);
  p.home.x = HOME.x;
  p.home.z = HOME.z;
  const inv = registerInventory(sim, CONTENT, p, { stash: opts.stash ?? true });
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', idle);
      sim.step();
    }
  };
  return { sim, p, inv, step };
}

/** Every item Rook owns, wherever it is (backpack, worn, stash, dropped bags). */
function totals(inv: Inventory): Record<string, number> {
  const out: Record<string, number> = {};
  const add = (id: string, n: number) => (out[id] = (out[id] ?? 0) + n);
  for (const c of [inv.backpack, inv.equipment, inv.stash, ...inv.bags.map((b) => b.items)])
    for (const s of c?.slots ?? []) if (s) add(s.item, s.count);
  return out;
}

describe('inventory (B13)', () => {
  it('starts with the kit from content: backpack, worn clothes and tool, the crowbar in hand, the stash', () => {
    const { p, inv } = scene();
    const cfg = CONTENT.balance.inventory;
    expect(inv.backpack.size).toBe(cfg.backpackSlots);
    for (const s of cfg.backpack) expect(inv.backpack.count(s.item)).toBe(s.count);
    for (const id of cfg.worn) expect(inv.equipment.count(id)).toBe(1);
    expect(inv.equipment.slots[PRIMARY]).toMatchObject({ item: 'crowbar', count: 1 });
    expect(p.Attack.weapon[p.eid]).toBe(weaponIndex('crowbar'));
    expect(inv.stash?.size).toBe(cfg.stashSlots);
    expect(inv.quickbar).toEqual(cfg.quickbar);
  });

  it('quickbar keys wield weapons from the backpack, and each weapon keeps its own wear', () => {
    const { sim, p, inv, step } = scene();
    p.Attack.durability[p.eid] = 33; // the crowbar has seen some use
    sim.commands.push('inventory/op', { kind: 'select', key: 2 }); // baseball bat
    step();
    expect(p.Attack.weapon[p.eid]).toBe(weaponIndex('baseball-bat'));
    expect(p.Attack.durability[p.eid]).toBe(CONTENT.weapons.get('baseball-bat').durability);
    const crowbar = inv.backpack.slots.find((s) => s?.item === 'crowbar');
    expect(crowbar?.durability).toBe(33);
    expect(inv.apply({ kind: 'select', key: 1 })).toBe(true);
    expect(p.Attack.weapon[p.eid]).toBe(weaponIndex('crowbar'));
    expect(p.Attack.durability[p.eid]).toBe(33);
    expect(inv.apply({ kind: 'select', key: 1 })).toBe(false); // already in hand
  });

  it('swap cycles through the weapons: bound ones in key order, then the backpack (M1)', () => {
    const { p, inv } = scene();
    expect(inv.apply({ kind: 'cycle' })).toBe(true);
    expect(p.Attack.weapon[p.eid]).toBe(weaponIndex('baseball-bat'));
    expect(inv.apply({ kind: 'cycle' })).toBe(true);
    expect(p.Attack.weapon[p.eid]).toBe(weaponIndex('crowbar'));
    const stash = inv.stash!;
    const machete = stash.slots.findIndex((s) => s?.item === 'machete');
    expect(inv.apply({ kind: 'quick', from: 'stash', slot: machete })).toBe(true); // into the backpack, unbound
    inv.apply({ kind: 'cycle' }); // bat
    inv.apply({ kind: 'cycle' }); // machete (backpack, after the bound ones)
    expect(p.Attack.weapon[p.eid]).toBe(weaponIndex('machete'));
  });

  it('a weapon that breaks is gone from the hands and the inventory', () => {
    const { sim, p, inv } = scene();
    sim.events.emit('combat/weaponBroke', { eid: p.eid, weapon: 'crowbar' });
    expect(inv.equipment.slots[PRIMARY]).toBeNull();
    expect(totals(inv).crowbar).toBeUndefined();
  });

  it('wearing and taking off: gear goes to its own slot; a full backpack refuses to take more off', () => {
    const { inv } = scene({ stash: false });
    const head = EQUIP_SLOTS.indexOf('head');
    expect(inv.apply({ kind: 'use', from: 'equipment', slot: head })).toBe(true); // cap off, into the backpack
    expect(inv.equipment.slots[head]).toBeNull();
    const at = inv.backpack.slots.findIndex((s) => s?.item === 'lineman-cap');
    expect(inv.apply({ kind: 'move', from: 'backpack', fromSlot: at, to: 'equipment', toSlot: PRIMARY })).toBe(false); // a cap isn't a weapon
    expect(inv.apply({ kind: 'use', from: 'backpack', slot: at })).toBe(true); // back on
    expect(inv.equipment.slots[head]?.item).toBe('lineman-cap');
    while (inv.backpack.add('nails', 200, inv.rules) === 0); // fill every slot
    expect(inv.apply({ kind: 'use', from: 'equipment', slot: head })).toBe(false);
    expect(inv.equipment.slots[head]?.item).toBe('lineman-cap');
  });

  it('the stash is only reachable near home', () => {
    const { sim, p, inv } = scene();
    const nails = inv.backpack.slots.findIndex((s) => s?.item === 'nails');
    expect(inv.stashReachable()).toBe(true);
    expect(inv.apply({ kind: 'quick', from: 'backpack', slot: nails })).toBe(true); // into the stash
    expect(inv.backpack.count('nails')).toBe(0);
    sim.c.Transform.x[p.eid] = HOME.x + CONTENT.balance.inventory.stashReach + 1;
    expect(inv.stashReachable()).toBe(false);
    const inStash = inv.stash!.slots.findIndex((s) => s?.item === 'nails');
    expect(inv.apply({ kind: 'quick', from: 'stash', slot: inStash })).toBe(false);
    expect(inv.apply({ kind: 'move', from: 'stash', fromSlot: inStash, to: 'backpack', toSlot: 11 })).toBe(false);
  });

  it('fuzz: thousands of random operations, swaps, downs and recoveries never duplicate or lose an item', () => {
    const { sim, p, inv, step } = scene();
    const rng = new Rng('inventory-sim-fuzz');
    const combat = getCombat(sim, CONTENT);
    const expected = totals(inv);
    const containers: ContainerId[] = ['backpack', 'stash', 'equipment'];
    const sizes = { backpack: inv.backpack.size, stash: inv.stash!.size, equipment: inv.equipment.size };
    const T = sim.c.Transform;
    for (let i = 0; i < 4000; i++) {
      const c = rng.pick(containers),
        d = rng.pick(containers);
      const ops: InventoryOp[] = [
        {
          kind: 'move',
          from: c,
          fromSlot: rng.int(0, sizes[c]),
          to: d,
          toSlot: rng.int(0, sizes[d]),
          ...(rng.next() < 0.3 ? { count: rng.int(0, 30) } : {}),
        },
        { kind: 'quick', from: c, slot: rng.int(0, sizes[c]) },
        { kind: 'use', from: c, slot: rng.int(0, sizes[c]) },
        { kind: 'select', key: rng.int(0, 6) },
        { kind: 'cycle' },
        { kind: 'bind', key: rng.int(0, 6), item: rng.pick(['', 'nails', 'crowbar', 'machete', 'nope']) },
      ];
      sim.commands.push('inventory/op', rng.pick(ops));
      // Now and then: wander from home (no stash), or go down and come back for the bag.
      if (rng.next() < 0.05) T.x[p.eid] = T.px[p.eid] = HOME.x + rng.range(-8, 8);
      if (rng.next() < 0.004) {
        combat.Health.hp[p.eid] = 0;
        sim.events.emit('player/down', { eid: p.eid, x: T.x[p.eid]!, z: T.z[p.eid]! });
        expect(inv.backpack.used).toBe(0);
        expect(inv.equipment.slots[PRIMARY]).toBeNull();
        combat.Health.hp[p.eid] = CONTENT.balance.player.maxHealth;
      }
      step();
      expect(totals(inv)).toEqual(expected);
    }
    // Walk over every bag: everything comes back to the backpack or hands (what fits; the rest stays in the bag).
    for (const bag of [...inv.bags]) {
      T.x[p.eid] = T.px[p.eid] = bag.x;
      T.z[p.eid] = T.pz[p.eid] = bag.z;
      step(2);
    }
    expect(totals(inv)).toEqual(expected);
  }, 30_000);

  it('commands arriving in one tick all apply, in order', () => {
    const { sim, p, step } = scene();
    sim.commands.push('inventory/op', { kind: 'select', key: 2 });
    sim.commands.push('inventory/op', { kind: 'select', key: 1 });
    step();
    expect(p.Attack.weapon[p.eid]).toBe(weaponIndex('crowbar'));
  });
});
