import { describe, expect, it } from 'vitest';
import { BuildKit } from '../../src/assets';
import { CONTENT } from '../../src/content';
import type { Balance } from '../../src/content/schemas';
import { checkSitesBalance, siteRoute } from '../../src/content/validateSites';
import { SIM_STEP } from '../../src/core/fixedStep';
import { planToWorld, roomAt } from '../../src/core/siteLayout';
import { tileColliders } from '../../src/render/world/tileBuilder';
import { registerBase } from '../../src/sim/base';
import { getCombat } from '../../src/sim/combat';
import { registerInventory } from '../../src/sim/inventory';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';
import { registerSites } from '../../src/sim/sites';
import { siteLayouts, type SiteLayout } from '../../src/sim/sites/layout';
import { registerClock } from '../../src/sim/time';
import { World } from '../../src/world';

const R = CONTENT.balance.sites!;
const HOME = { x: 30, z: 0 };
const map = CONTENT.maps.get(CONTENT.balance.world.map);
const items = CONTENT.items.all;
const zombies = CONTENT.zombies.all;

/** Rook with the clock, home, an empty pack and the sites; residents only if asked. */
function game(opts: { residents?: boolean; colliders?: boolean } = {}) {
  const sim = new Simulation(7);
  const p = registerPlayer(sim, CONTENT, HOME);
  const clock = registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  inv.backpack.slots.fill(null);
  if (opts.colliders) {
    const world = new World(CONTENT);
    const kit = new BuildKit('sites-test');
    for (const t of world.map.tiles)
      if (t.def.kit === 'police' || t.def.kit === 'water-plant') sim.collision.addBoxes(tileColliders(kit, world.propsOf(t)).flat());
  }
  const sites = registerSites(sim, CONTENT, inv, p, base, { residents: !!opts.residents })!;
  clock.jumpTo('day', undefined, 3);
  let interact = false;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact });
      sim.step();
    }
  };
  const seconds = (s: number) => step(Math.round(s / SIM_STEP));
  const T = sim.c.Transform;
  const at = (x: number, z: number) => {
    T.x[p.eid] = T.px[p.eid] = x;
    T.z[p.eid] = T.pz[p.eid] = z;
  };
  const hold = (s: number) => {
    interact = true;
    seconds(s);
    interact = false;
    step();
  };
  const site = (id: string) => {
    const i = sites.list().findIndex((s) => s.def.id === id);
    return { i, s: sites.list()[i]! };
  };
  /** Rook beside a point (as the debug teleport puts him), then holds E for its time. */
  const work = (id: string, point: string, s = 7) => {
    sim.commands.push('sites/debugGo', { site: id, point });
    step();
    hold(s);
  };
  /** Rook beside a door, on the side of room `room`, then holds E. */
  const door = (l: SiteLayout, i: number, room: number, s = 2) => {
    const d = l.plan.doors[i]!;
    const r = l.plan.rooms[room]!;
    const off = 0.6 * (d.axis === 0 ? Math.sign((r.z0 + r.z1) / 2 - d.z) : Math.sign((r.x0 + r.x1) / 2 - d.x));
    const w = planToWorld(l.plan, l.at, d.axis === 0 ? d.x : d.x + off, d.axis === 0 ? d.z + off : d.z);
    at(w.x, w.z);
    step();
    hold(s);
  };
  const events: { type: string; data: unknown }[] = [];
  for (const k of [
    'sites/searched',
    'sites/unlocked',
    'sites/cleared',
    'sites/barred',
    'sites/hint',
    'sites/entered',
    'sites/water',
  ] as const)
    sim.events.on(k, (data) => events.push({ type: k, data }));
  return { sim, p, clock, base, inv, sites, step, seconds, at, hold, work, door, site, events };
}

describe('signature sites content (B48): the key-before-lock validator', () => {
  it('both sites are on the map, and each one can be finished: every room reached, every lock opened, the goal reached', () => {
    const ls = siteLayouts(CONTENT);
    expect(ls.map((l) => l.def.id)).toEqual(['police-station', 'water-plant']);
    for (const l of ls) {
      const r = siteRoute(l.plan, l.def);
      expect(r.goal, l.def.id).toBe(true);
      expect(r.rooms.size).toBe(l.plan.rooms.length);
      expect(r.opened.size).toBe(l.def.doors.filter((d) => d.lock).length);
    }
    const issues: { file: string; where: string; message: string }[] = [];
    checkSitesBalance(R, items, zombies, map, issues);
    expect(issues).toEqual([]);
  });

  it('teach before test: each teach room (and the safe room) is reached before walking into a test room', () => {
    for (const l of siteLayouts(CONTENT)) {
      const tests = new Set(l.def.rooms.flatMap((r, i) => (r.kind === 'test' ? [i] : [])));
      const early = siteRoute(l.plan, l.def, tests);
      l.def.rooms.forEach((r, i) => {
        if (r.kind === 'teach' || r.kind === 'safe') expect(early.rooms.has(i), `${l.def.id} ${r.name}`).toBe(true);
      });
      // The full route reaches the teach room before its test.
      const order = siteRoute(l.plan, l.def).order;
      const teach = l.def.rooms.findIndex((r) => r.kind === 'teach');
      const test = l.def.rooms.findIndex((r) => r.kind === 'test');
      expect(order.indexOf(teach)).toBeLessThan(order.indexOf(test));
    }
  });

  it('flags a key behind its own lock, a switch with no part, and a test room before its lesson', () => {
    const broken = structuredClone(R) as NonNullable<Balance['sites']>;
    const police = broken.sites[0]!;
    // The cell keys moved into the cells: the cells never open, nor does the armory, nor the goal.
    const cabinet = police.points.find((p) => p.id === 'records-cabinet')!;
    cabinet.x = 4;
    cabinet.z = 8;
    const plant = broken.sites[1]!;
    plant.points.find((p) => p.id === 'breaker')!.needs = undefined;
    const issues: { file: string; where: string; message: string }[] = [];
    checkSitesBalance(broken, items, zombies, map, issues);
    const text = issues.map((i) => `${i.where} ${i.message}`).join('\n');
    expect(text).toMatch(/\.sites\[0\]\.doors\[4\] the cells door never opens/);
    expect(text).toMatch(/\.sites\[0\]\.rooms\[5\] the armory can't be reached/);
    expect(text).toMatch(/\.sites\[0\] the goal can't be reached/);
    expect(text).toMatch(/\.sites\[1\]\.points\[4\] a switch needs a part/);

    // Records and the cells swap kinds: the test comes before its lesson.
    const swapped = structuredClone(R) as NonNullable<Balance['sites']>;
    const rooms = swapped.sites[0]!.rooms;
    [rooms[3], rooms[4]] = [
      { ...rooms[3]!, kind: 'test' },
      { ...rooms[4]!, kind: 'teach', hint: 'x' },
    ];
    const more: typeof issues = [];
    checkSitesBalance(swapped, items, zombies, map, more);
    expect(more.map((i) => i.message).join('\n')).toMatch(/holds its lesson alone|comes after it/);
  });
});

describe('signature sites in play (B48)', () => {
  it('the police station: records → cell keys → the cells → the armory key → the armory and its riot vest', () => {
    const g = game();
    const { i, s } = g.site('police-station');
    expect(g.sites.shut(i, 4)).toBe(true);
    expect(g.sites.shut(i, 5)).toBe(true);
    // Without the key the cells door doesn't give.
    g.door(s, 4, 2);
    expect(g.sites.shut(i, 4)).toBe(true);
    g.work('police-station', 'records-cabinet');
    expect(g.inv.backpack.count('cell-keys')).toBe(1);
    g.door(s, 4, 2);
    expect(g.sites.shut(i, 4)).toBe(false);
    expect(g.inv.backpack.count('cell-keys')).toBe(0); // the key stays in the lock
    g.work('police-station', 'sergeant-desk');
    expect(g.inv.backpack.count('armory-key')).toBe(1);
    g.door(s, 5, 2);
    expect(g.sites.shut(i, 5)).toBe(false);
    g.work('police-station', 'armory-lockers', 8);
    expect(s.done).toBe(true);
    expect(g.inv.backpack.count('riot-vest')).toBe(1);
    expect(g.events.some((e) => e.type === 'sites/cleared')).toBe(true);

    // The vest, worn, armors Rook.
    const combat = getCombat(g.sim, CONTENT);
    expect(combat.Defense.armor[g.p.eid]).toBe(0);
    const slot = g.inv.backpack.slots.findIndex((x) => x?.item === 'riot-vest');
    g.inv.apply({ kind: 'use', from: 'backpack', slot });
    g.step(12);
    expect(combat.Defense.armor[g.p.eid]).toBeCloseTo(R.armor[0]!.value, 5);
  });

  it('the water plant: the fuse from the filtration hall fits the breaker, the shutter opens, and the plant fills the stash each dawn', () => {
    const g = game();
    const { i, s } = g.site('water-plant');
    expect(g.sites.shut(i, 4)).toBe(true);
    g.work('water-plant', 'breaker');
    expect(g.sites.shut(i, 4)).toBe(true); // no fuse yet
    g.work('water-plant', 'maintenance-cabinet');
    expect(g.inv.backpack.count('fuse')).toBe(1);
    g.work('water-plant', 'breaker');
    expect(g.sites.shut(i, 4)).toBe(false);
    expect(g.inv.backpack.count('fuse')).toBe(0);
    g.work('water-plant', 'plant-controls', 8);
    expect(s.done).toBe(true);
    const before = g.inv.stash!.count('water-bottle');
    g.clock.jumpTo('dawn');
    g.step(2);
    expect(g.inv.stash!.count('water-bottle') - before).toBe(R.water[0]!.count);
  });

  it('the safe room: barred from inside (a collider in the doorway), and its cot sleeps through to dawn', () => {
    const g = game();
    const { i, s } = g.site('police-station');
    g.door(s, 1, 1, 1);
    expect(g.sites.shut(i, 1)).toBe(true);
    expect(g.events.some((e) => e.type === 'sites/barred')).toBe(true);
    // From the lobby side the bar can't be worked.
    g.door(s, 1, 0, 1);
    expect(g.sites.shut(i, 1)).toBe(true);
    g.clock.jumpTo('night');
    g.work('police-station', 'break-cot', 3);
    expect(g.clock.phase()).toBe('dawn');
  });

  it('walls and doors, geometrically: from outside only the open rooms are walkable; once unlocked, every point can be reached', () => {
    const g = game({ colliders: true });
    for (const s of g.sites.list()) {
      const walk = () => {
        // Flood a 0.25 m grid from a step outside the front door, Rook's radius kept clear of walls.
        const front = s.plan.doors.find((d) => d.b === -1)!;
        const o = front.axis === 0 ? { x: front.x, z: front.z < 1 ? -1 : front.z + 1 } : { x: front.x < 1 ? -1 : front.x + 1, z: front.z };
        const STEP = 0.25,
          pad = 2;
        const nx = Math.ceil((s.plan.w + pad * 2) / STEP),
          nz = Math.ceil((s.plan.d + pad * 2) / STEP);
        const seen = new Uint8Array(nx * nz);
        const out = { x: 0, z: 0 };
        const free = (cx: number, cz: number) => {
          const w = planToWorld(s.plan, s.at, cx * STEP - pad, cz * STEP - pad);
          return !g.sim.collision.resolve(w.x, w.z, 0.35, out);
        };
        const q = [[Math.round((o.x + pad) / STEP), Math.round((o.z + pad) / STEP)] as [number, number]];
        const rooms = new Set<number>();
        const cells: [number, number][] = [];
        while (q.length) {
          const [cx, cz] = q.pop()!;
          if (cx < 0 || cz < 0 || cx >= nx || cz >= nz || seen[cz * nx + cx] || !free(cx, cz)) continue;
          seen[cz * nx + cx] = 1;
          const lx = cx * STEP - pad,
            lz = cz * STEP - pad;
          const r = roomAt(s.plan, lx, lz);
          if (r >= 0) rooms.add(r);
          cells.push([lx, lz]);
          q.push([cx + 1, cz], [cx - 1, cz], [cx, cz + 1], [cx, cz - 1]);
        }
        return { rooms, cells };
      };
      const shut = walk();
      const route = siteRoute(s.plan, { ...s.def, points: [] });
      expect([...shut.rooms].sort(), `${s.def.id}: rooms open from the start`).toEqual([...route.rooms].sort());
      for (const i of s.def.doors.keys()) s.opened.add(i);
      s.barred.clear();
      // The loaded() hook re-syncs colliders: save and load the opened state.
      const data = saveParts(g.sim);
      loadParts(g.sim, data);
      const open = walk();
      expect(open.rooms.size, `${s.def.id}: every room`).toBe(s.plan.rooms.length);
      for (const p of s.def.points) {
        const reach = Math.min(...open.cells.map(([x, z]) => Math.hypot(x - p.x, z - p.z)));
        expect(reach, `${s.def.id} ${p.id}`).toBeLessThanOrEqual(R.reach);
      }
    }
  });

  it('residents come out when Rook is near and go back when he leaves; the dead stay dead, through a save', () => {
    const g = game({ residents: true });
    const { s } = g.site('police-station');
    g.sim.commands.push('sites/debugGo', { site: 'police-station' });
    g.step(6);
    expect(s.members.size).toBe(s.def.residents.length);
    // One falls.
    const [first, eid] = [...s.members.entries()][0]!;
    g.sim.despawn(eid);
    g.step(6);
    expect(s.killed.has(first)).toBe(true);
    g.at(HOME.x, HOME.z);
    g.step(6);
    expect(s.members.size).toBe(0);
    const data = saveParts(g.sim);
    const h = game({ residents: true });
    loadParts(h.sim, data);
    const t = h.site('police-station').s;
    expect(t.killed.has(first)).toBe(true);
    h.sim.commands.push('sites/debugGo', { site: 'police-station' });
    h.step(6);
    expect(t.members.size).toBe(s.def.residents.length - 1);
  });

  it('first steps inside: the site is announced, and a teach room gives its hint once', () => {
    const g = game();
    g.work('police-station', 'records-cabinet', 0.2);
    g.step(6);
    expect(g.events.filter((e) => e.type === 'sites/entered')).toHaveLength(1);
    const hints = g.events.filter((e) => e.type === 'sites/hint').map((e) => (e.data as { room: string }).room);
    expect(hints).toEqual(['records']);
    g.step(20);
    expect(g.events.filter((e) => e.type === 'sites/hint')).toHaveLength(1);
  });
});
