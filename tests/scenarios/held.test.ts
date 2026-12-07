import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { registerFishing } from '../../src/sim/fishing';
import { registerInventory } from '../../src/sim/inventory';
import { registerPlayer } from '../../src/sim/player';
import { heldItem, wieldables } from '../../src/sim/player/held';
import { Simulation } from '../../src/sim/simulation';
import { registerStealth } from '../../src/sim/stealth';
import { registerClock } from '../../src/sim/time';
import { registerWater } from '../../src/sim/water';
import { WorldMap } from '../../src/world/map';
import { waterOf } from '../../src/world/water';

/** Rook with the starting kit, the stealth module (the flashlight) and fishing by Mirror Lake (B63). */
function scene() {
  const map = new WorldMap(CONTENT.maps.get('pinewood'));
  const pier = map.def.water.piers[0]!;
  const sim = new Simulation(4);
  registerWater(sim, CONTENT, waterOf(map));
  const p = registerPlayer(sim, CONTENT, { x: pier.x + pier.len / 2 - 0.6, z: pier.z });
  registerClock(sim, CONTENT).jumpTo('day', 300, 1);
  const inv = registerInventory(sim, CONTENT, p, { stash: false });
  registerStealth(sim, CONTENT, p, inv);
  const fishing = registerFishing(sim, CONTENT, p, inv);
  const step = (o: { attack?: boolean; interact?: boolean } = {}, n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', {
        move: { x: 0, z: 0 },
        sprint: false,
        crouch: false,
        dodge: false,
        attack: !!o.attack,
        interact: !!o.interact,
      });
      sim.step();
    }
  };
  const held = () => heldItem(sim, p.eid);
  /** Puts the item in the backpack, binds it to key 2 and presses 2. */
  const pick = (id: string) => {
    if (inv.backpack.count(id) + inv.equipment.count(id) === 0) {
      const free = inv.backpack.slots.findIndex((x) => !x);
      if (free < 0) inv.backpack.slots[inv.backpack.size - 1] = null; // room for it (and for a swap)
      inv.give(id, 1);
    }
    if (!inv.backpack.slots.some((x) => !x)) inv.backpack.slots[inv.backpack.slots.findIndex((x) => x?.item !== id)] = null;
    inv.apply({ kind: 'bind', key: 2, item: id });
    inv.apply({ kind: 'select', key: 2 });
  };
  return { sim, p, inv, fishing, step, held, pick };
}

describe('held items (B63): one answer to "what is he holding?"', () => {
  it('the starting crowbar, then every weapon the quickbar picks, with its grip', () => {
    const s = scene();
    expect(s.held()).toEqual({ kind: 'melee', item: 'crowbar', grip: 'blunt', off: '' });
    const grips: Record<string, string> = {};
    for (const w of CONTENT.weapons.all) {
      s.pick(w.id);
      const h = s.held();
      expect(h.item, w.id).toBe(w.id);
      expect(h.kind).toBe(w.class === 'ranged' ? 'ranged' : 'melee');
      grips[w.id] = h.grip ?? '';
    }
    expect(grips).toEqual({
      crowbar: 'blunt',
      'baseball-bat': 'blunt',
      'spiked-bat': 'blade',
      machete: 'blade',
      'fire-axe': 'heavy',
      slingshot: 'pistol',
      bow: 'bow',
      crossbow: 'long',
      pistol: 'pistol',
      shotgun: 'long',
      rifle: 'long',
    });
  });

  it('every holdable tool goes into his hand when picked, and picking it again puts it away', () => {
    const s = scene();
    const tools = wieldables(CONTENT).filter((id) => !CONTENT.weapons.has(id) && CONTENT.items.get(id).grip !== 'light');
    expect(tools.sort()).toEqual(
      ['carbon-rod', 'fiberglass-rod', 'fish-spear', 'improvised-rod', 'pickaxe', 'watering-can', 'watering-can-full', 'wrench'].sort(),
    );
    for (const id of tools) {
      s.pick(id);
      expect(s.held().item, id).toBe(id);
      expect(s.held().kind).toBe(CONTENT.items.get(id).grip === 'rod' ? 'rod' : 'tool');
      expect(s.inv.inHand()).toBe(id); // the quickbar lights the same slot
      s.inv.apply({ kind: 'select', key: 2 });
      expect(s.held().item).not.toBe(id);
    }
  });

  it('a weapon key, the swap key or a swing puts the tool away; the swing shows the weapon swung', () => {
    const s = scene();
    s.pick('wrench');
    s.inv.apply({ kind: 'select', key: 1 }); // the crowbar
    expect(s.held().item).toBe('crowbar');
    s.pick('wrench');
    s.inv.apply({ kind: 'cycle' });
    expect(s.held().item).toBe('crowbar');
    s.pick('wrench');
    s.step({ attack: true });
    expect(s.held()).toMatchObject({ kind: 'melee', item: 'crowbar' });
    s.step({}, Math.round(2 / SIM_STEP));
    expect(s.held().item).toBe('crowbar'); // and stays after the swing
  });

  it('empty hands with nothing wieldable; nothing in hand in a vehicle; a lost tool leaves his hand', () => {
    const s = scene();
    s.inv.apply({ kind: 'use', from: 'equipment', slot: s.inv.equipment.slots.findIndex((x) => x?.item === 'crowbar') });
    expect(s.held()).toMatchObject({ kind: 'empty', item: '', grip: null });
    s.pick('watering-can');
    expect(s.held().item).toBe('watering-can');
    const slot = s.inv.backpack.slots.findIndex((x) => x?.item === 'watering-can');
    s.inv.backpack.slots[slot] = null; // used up or moved away
    expect(s.held().kind).toBe('empty');
    s.p.Player.seated[s.p.eid] = 2;
    expect(s.held()).toEqual({ kind: 'vehicle', item: '', grip: null, off: '' });
  });

  it('fishing puts his best rod in his hand; the lit flashlight is in the other', () => {
    const s = scene();
    s.inv.give('fiberglass-rod', 1);
    s.inv.give('worms', 5);
    s.step({ interact: true }, 2);
    expect(s.fishing.state()).not.toBe('idle');
    expect(s.held()).toMatchObject({ kind: 'rod', item: 'fiberglass-rod', grip: 'rod' });
    s.sim.commands.push('stealth/flashlight', { on: true });
    s.step();
    expect(s.held().off).toBe('flashlight');
  });

  it('is pure: reading it changes nothing in the simulation', () => {
    const a = scene(),
      b = scene();
    a.pick('pickaxe');
    b.pick('pickaxe');
    for (let i = 0; i < 120; i++) {
      a.held();
      a.step();
      b.step();
    }
    const T = (x: ReturnType<typeof scene>) => [x.sim.tick, x.sim.rng.next(), x.inv.version(), x.inv.inHand()];
    expect(T(a)).toEqual(T(b));
  });
});
