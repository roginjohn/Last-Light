import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import type { SensedPoint } from '../../src/sim/ai/senses';
import { getNoise } from '../../src/sim/ai/senses';
import { registerInventory } from '../../src/sim/inventory';
import { registerPlayer } from '../../src/sim/player';
import { registerScavenge } from '../../src/sim/scavenge';
import { SIM_STEP } from '../../src/core/fixedStep';
import { Simulation } from '../../src/sim/simulation';
import { worldSites } from '../../src/world';

const HOME = { x: 30, z: 0 };
const site = (kind: string, n = 0) => {
  const list = worldSites(CONTENT); // the street's sites, then the map's kit sites (B31)
  const i = list.map((l, j) => [l, j] as const).filter(([l]) => l.kind === kind)[n]![1];
  return { i, at: list[i]! };
};

/** Rook a metre from a lootable, with the starting kit (crowbar in hand, no axe, pickaxe or wrench). */
function scene(kind: string, n = 0, seed = 5) {
  const { i, at } = site(kind, n);
  const sim = new Simulation(seed);
  const p = registerPlayer(sim, CONTENT, { x: at.x + 1, z: at.z });
  p.home.x = HOME.x;
  p.home.z = HOME.z;
  const inv = registerInventory(sim, CONTENT, p, { stash: false });
  const sc = registerScavenge(sim, CONTENT, p, inv);
  const events: string[] = [];
  sim.events.on('scavenge/looted', (e) => events.push(`looted:${e.site}:${e.got.map((g) => `${g.item}×${g.count}`).join(',')}`));
  sim.events.on('scavenge/spent', (e) => events.push(`spent:${e.site}`));
  sim.events.on('scavenge/restocked', (e) => events.push(`restocked:${e.site}`));
  const hold = (seconds: number, interact = true) => {
    for (let t = 0; t < Math.round(seconds / SIM_STEP); t++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact });
      sim.step();
    }
  };
  return { sim, p, inv, sc, i, at, events, hold };
}

describe('scavenging (B14)', () => {
  it('targets the nearest lootable in reach; holding interact opens a crate and takes what it holds', () => {
    const { sc, inv, i, events, hold } = scene('crate');
    hold(0.1, false);
    expect(sc.target()).toBe(i);
    expect(sc.blocked()).toBeNull(); // the crowbar in hand counts
    const before = inv.backpack.used;
    hold(1);
    expect(sc.progress()).toBeGreaterThan(0.4);
    expect(inv.backpack.used).toBe(before); // not yet
    hold(1.2);
    expect(inv.backpack.count('fire-axe')).toBe(1); // the crate's fixed find
    expect(inv.backpack.used).toBeGreaterThan(before + 1);
    expect(events.filter((e) => e.startsWith('looted'))).toHaveLength(1);
    expect(events).toContain(`spent:${i}`);
    expect(sc.sites[i]!.state).toBe('spent');
  });

  it('letting go resets the hold', () => {
    const { sc, hold } = scene('crate');
    hold(1.5);
    hold(0.1, false);
    expect(sc.progress()).toBe(0);
    hold(1.5);
    expect(sc.sites[sc.target()]!.state).toBe('ready');
  });

  it('tool gating: no axe, no chopping; with one, a tree gives logs three times and is spent', () => {
    const { sc, inv, i, events, hold } = scene('tree');
    hold(3);
    expect(sc.blocked()).toBe('tool');
    expect(inv.backpack.count('logs')).toBe(0);
    inv.give('fire-axe', 1); // carried in the backpack is enough
    hold(0.1);
    expect(sc.blocked()).toBeNull();
    hold(3 * 2.5 + 0.5);
    expect(inv.backpack.count('logs')).toBeGreaterThanOrEqual(3);
    expect(events.filter((e) => e.startsWith(`looted:${i}`))).toHaveLength(3);
    expect(sc.sites[i]!.state).toBe('spent');
    expect(sc.target()).not.toBe(i); // spent nodes can't be targeted
  });

  it('every tool tier gates its lootables: crowbar, axe, pickaxe, wrench; fists need nothing', () => {
    for (const l of CONTENT.lootables.all) {
      const { sc, inv, hold } = scene(l.id);
      for (const id of ['crowbar']) inv.equipment.remove(id, 1); // empty-handed
      hold(0.1, false);
      expect(sc.blocked(), l.id).toBe(l.tool ? 'tool' : null);
      if (!l.tool) continue;
      const tool = CONTENT.items.all.find((it) => it.tool === l.tool)!;
      inv.give(tool.id, 1);
      hold(0.1, false);
      expect(sc.blocked(), `${l.id} with ${tool.id}`).toBeNull();
    }
  });

  it('a full backpack keeps the rest in the container; with room again a short hold takes it', () => {
    let kept = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { sc, inv, i, hold } = scene('house', 0, seed);
      // Every slot full and every stack topped up: nothing more fits.
      for (let s = 0; s < inv.backpack.size; s++)
        if (!inv.backpack.slots[s]) inv.backpack.slots[s] = { item: 'scrap-metal', count: 1, durability: 0 };
      for (const s of inv.backpack.slots) if (s) s.count = CONTENT.items.get(s.item).stack;
      hold(0.1, false);
      expect(sc.blocked()).toBe('full');
      inv.backpack.slots[0] = null; // one slot free
      hold(3.2);
      if (sc.sites[i]!.state === 'spent') continue; // this roll fitted in one slot
      expect(sc.sites[i]!.state).toBe('open'); // the rest waits inside
      kept++;
      for (let s = 1; s < 8; s++) inv.backpack.slots[s] = null;
      hold(0.5);
      expect(sc.sites[i]!.state).toBe('spent');
    }
    expect(kept).toBeGreaterThan(0);
  });

  it('working makes noise zombies can hear', () => {
    const { sim, at, hold } = scene('crate');
    hold(0.6);
    const heard: SensedPoint = { x: 0, z: 0, time: 0, dist: 0, range: 0 };
    expect(getNoise(sim).heard(at.x + 5, at.z, 30, sim.tick * SIM_STEP, 5, heard)).toBe(true);
    expect(heard.range).toBe(CONTENT.lootables.get('crate').noise);
  });

  it('emptied containers restock and spent nodes grow back after their time', () => {
    const { sc, i, events, hold, inv } = scene('bush');
    hold(3);
    expect(sc.sites[i]!.state).toBe('spent');
    expect(inv.backpack.count('fiber')).toBeGreaterThan(0);
    hold(CONTENT.lootables.get('bush').restock - 1, false);
    expect(sc.sites[i]!.state).toBe('spent');
    hold(1.2, false);
    expect(sc.sites[i]!.state).toBe('ready');
    expect(events).toContain(`restocked:${i}`);
  });

  it('is deterministic: the same seed and inputs find the same things', () => {
    const run = () => {
      const s = scene('house', 0, 77);
      s.hold(3.2);
      return s.inv.backpack.slots.map((x) => (x ? `${x.item}×${x.count}` : '-')).join(' ');
    };
    expect(run()).toBe(run());
  });
});
