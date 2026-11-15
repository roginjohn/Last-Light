import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { registerBase } from '../../src/sim/base';
import { registerInventory } from '../../src/sim/inventory';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { registerScavenge } from '../../src/sim/scavenge';
import { registerScout, type ScoutCommand } from '../../src/sim/scout';
import { Simulation } from '../../src/sim/simulation';
import { registerStealth } from '../../src/sim/stealth';
import { registerClock } from '../../src/sim/time';
import { getZombies } from '../../src/sim/zombies';

const R = CONTENT.balance.scout;
const seconds = (s: number) => Math.round(s / SIM_STEP);

/** Rook at home with the clock, base, inventory, scavenging, stealth, zombies and Scout. */
function game() {
  const sim = new Simulation(11);
  const p = registerPlayer(sim, CONTENT, { x: 30, z: 0 });
  const clock = registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  const scav = registerScavenge(sim, CONTENT, p, inv);
  registerStealth(sim, CONTENT, p, inv);
  const zs = getZombies(sim, CONTENT);
  const scout = registerScout(sim, CONTENT, p, inv);
  const events: string[] = [];
  for (const e of [
    'scout/nothing',
    'scout/joined',
    'scout/lure',
    'scout/fetched',
    'scout/hurt',
    'scout/recovered',
    'scout/ate',
    'scout/bond',
  ] as const)
    sim.events.on(e, () => events.push(e));
  const warns: { side: string; count: number }[] = [];
  sim.events.on('scout/warn', (w) => warns.push({ ...w }));
  let move = { x: 0, z: 0 };
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move, sprint: false, crouch: false, dodge: false });
      sim.step();
    }
  };
  const T = sim.c.Transform;
  const put = (e: number, x: number, z: number) => {
    T.x[e] = T.px[e] = x;
    T.z[e] = T.pz[e] = z;
  };
  const pos = (e: number) => ({ x: T.x[e]!, z: T.z[e]! });
  const dist = (a: number, b: number) => Math.hypot(T.x[a]! - T.x[b]!, T.z[a]! - T.z[b]!);
  const join = () => {
    sim.commands.push('scout/debugJoin', {});
    step();
  };
  const command = (c: ScoutCommand) => {
    sim.commands.push('scout/command', { command: c });
    step();
  };
  return {
    sim,
    p,
    clock,
    base,
    inv,
    scav,
    zs,
    scout,
    events,
    warns,
    step,
    put,
    pos,
    dist,
    join,
    command,
    walk: (x: number, z: number) => (move = { x, z }),
  };
}

describe('Scout (B24): found on day 2', () => {
  it('is nowhere on day 1, waits at his spot from day 2, and joins when Rook comes close', () => {
    const g = game();
    g.step(5);
    expect(g.scout.eid()).toBe(-1);
    g.clock.jumpTo('day', 300, 2);
    g.step(2);
    const e = g.scout.eid();
    expect(e).toBeGreaterThanOrEqual(0);
    expect(g.pos(e)).toEqual({ x: R.foundAt.x, z: R.foundAt.z });
    expect(g.scout.found()).toBe(false);
    expect(g.scout.mode()).toBe('wait');
    g.put(g.p.eid, R.foundAt.x + 1.5, R.foundAt.z);
    g.step(2);
    expect(g.scout.found()).toBe(true);
    expect(g.events).toContain('scout/joined');
  });
});

describe('Scout (B24): commands', () => {
  it('follow: keeps a couple of metres from Rook as he walks off, and runs to catch up', () => {
    const g = game();
    g.join();
    g.walk(-1, 0); // Rook walks west out of the gate and along the road
    g.step(seconds(8));
    g.walk(0, 0);
    g.step(seconds(4));
    expect(g.dist(g.scout.eid(), g.p.eid)).toBeLessThan(R.follow.distance + 1.2);
    g.step(seconds(6));
    expect(g.scout.mode()).toBe('sit'); // he sits down when Rook stands still
  });

  it('stay: stays where he was told while Rook walks away', () => {
    const g = game();
    g.join();
    const at = g.pos(g.scout.eid());
    g.command('stay');
    g.put(g.p.eid, at.x - 2, at.z - 6); // Rook goes off without him
    g.step(seconds(4));
    expect(Math.hypot(g.pos(g.scout.eid()).x - at.x, g.pos(g.scout.eid()).z - at.z)).toBeLessThan(0.8);
    expect(g.dist(g.scout.eid(), g.p.eid)).toBeGreaterThan(4);
  });

  it('guard: at night he posts inside the weakest wall and barks and warns when zombies come at it', () => {
    const g = game();
    g.join();
    g.clock.jumpTo('night', 200);
    g.command('guard');
    g.step(seconds(8));
    const w = g.base.weakest();
    const b = g.base.walls.box[w]!;
    expect(Math.hypot(g.pos(g.scout.eid()).x - b.x, g.pos(g.scout.eid()).z - b.z)).toBeLessThan(2.6);
    // Two walkers outside that wall.
    const dx = b.x - g.base.home.x,
      dz = b.z - g.base.home.z;
    const d = Math.hypot(dx, dz);
    for (let i = 0; i < 2; i++) g.zs.spawn('walker', b.x + (dx / d) * 5 + i, b.z + (dz / d) * 5, 1);
    g.step(seconds(2));
    expect(g.warns.length).toBeGreaterThan(0);
    expect(g.warns[0]!.count).toBe(2);
  });

  it('lure: pulls the nearest zombie away from Rook (one at bond level 1), barking, then comes back; it hunts again after', () => {
    const g = game();
    g.join();
    g.clock.jumpTo('night', 250);
    const zombies = [g.zs.spawn('walker', 38, 9, 1), g.zs.spawn('walker', 41, 9, 1)];
    for (const z of zombies) g.zs.brain.alert(z);
    g.step(); // (in the spatial grid from the next tick)
    let before = Infinity; // its distance from Rook when the pull starts
    g.sim.events.on('scout/lure', () => (before = g.dist(zombies[0]!, g.p.eid)));
    g.command('lure');
    let barks = 0;
    g.sim.events.on('scout/bark', () => barks++);
    let furthest = 0;
    for (let t = 0; t < seconds(R.lure.time + 2) && g.scout.command() === 'lure'; t++) {
      g.step();
      furthest = Math.max(furthest, g.dist(zombies[0]!, g.p.eid));
    }
    expect(g.events).toContain('scout/lure');
    expect(barks).toBeGreaterThan(2);
    expect(furthest, `from ${before.toFixed(1)} m to ${furthest.toFixed(1)} m`).toBeGreaterThan(before + 4); // the lured one went off after him
    expect(g.scout.command()).toBe('follow');
    expect(g.zs.brain.bb.hunter[zombies[0]!]).toBe(1); // hunting again
    expect(g.scout.cooldown('lure')).toBeGreaterThan(0);
  });

  it('fetch: runs to the nearest site and brings Rook a find', () => {
    const g = game();
    g.join();
    // Beside the shop's site.
    const shop = g.scav.sites.findIndex((s) => s.kind.id === 'shop');
    const s = g.scav.sites[shop]!;
    g.put(g.p.eid, s.x + 3, s.z + 1);
    g.put(g.scout.eid(), s.x + 3.5, s.z + 2);
    const count = () => g.inv.backpack.slots.reduce((n, x) => n + (x?.count ?? 0), 0);
    const before = count();
    g.command('fetch');
    for (let t = 0; t < seconds(20) && g.scout.command() === 'fetch'; t++) g.step();
    expect(g.events).toContain('scout/fetched');
    expect(count()).toBeGreaterThan(before);
    expect(g.scout.cooldown('fetch')).toBeGreaterThan(0);
  });
});

describe('Scout (B24): he never dies', () => {
  it('swarmed, his health never reaches 0: he limps home, rests, and is whole again at dawn', () => {
    const g = game();
    g.join();
    g.clock.jumpTo('night', 250);
    g.command('stay');
    const at = g.pos(g.scout.eid());
    const ring = Array.from({ length: 6 }, (_, i) => g.zs.spawn('walker', at.x + Math.cos(i) * 0.7, at.z + Math.sin(i) * 0.7, 0.5));
    let lowest = Infinity;
    for (let t = 0; t < seconds(40); t++) {
      for (const z of ring) g.put(z, at.x + Math.cos(z) * 0.6, at.z + Math.sin(z) * 0.6); // they keep on him where he stood
      g.step();
      lowest = Math.min(lowest, g.scout.hp());
    }
    expect(lowest).toBeGreaterThanOrEqual(1);
    expect(g.scout.limping()).toBe(true);
    expect(g.events).toContain('scout/hurt');
    // Clear of them, he limps home and rests there.
    for (const z of ring) g.sim.despawn(z);
    g.step(seconds(40));
    expect(Math.hypot(g.pos(g.scout.eid()).x - g.base.home.x, g.pos(g.scout.eid()).z - g.base.home.z)).toBeLessThan(1.6);
    expect(g.scout.mode()).toBe('rest');
    // Dawn: whole again.
    g.clock.jumpTo('dawn', 20);
    g.step(2);
    expect(g.scout.limping()).toBe(false);
    expect(g.scout.hp()).toBe(R.health.max);
    expect(g.events).toContain('scout/recovered');
  });
});

describe('Scout (B24): hunger, bond and saves', () => {
  it('hungry at home, he eats the plainest food from the stash, and bond grows to the next level', () => {
    const g = game();
    g.join();
    g.inv.stash!.add('canned-food', 2, g.inv.rules);
    const data = saveParts(g.sim) as { scout: Record<string, unknown> };
    loadParts(g.sim, { scout: { ...data.scout, hunger: 30, bond: 16 } });
    g.put(g.scout.eid(), g.base.home.x + 1, g.base.home.z);
    g.step(seconds(1));
    expect(g.events).toContain('scout/ate');
    expect(g.scout.hunger()).toBeGreaterThan(70);
    expect(g.inv.stash!.count('canned-food')).toBe(1);
    expect(g.scout.bond().level).toBe(2);
    expect(g.events).toContain('scout/bond');
  });

  it('comes back after a save and load: found, where he was, his health, bond, hunger and command', () => {
    const a = game();
    a.join();
    a.command('stay');
    a.step(seconds(2));
    const data = JSON.parse(JSON.stringify(saveParts(a.sim))) as Record<string, unknown>;
    const b = game();
    loadParts(b.sim, data);
    expect(b.scout.found()).toBe(true);
    expect(b.pos(b.scout.eid())).toEqual(a.pos(a.scout.eid()));
    expect([b.scout.hp(), b.scout.bond().points, b.scout.hunger(), b.scout.command()]).toEqual([
      a.scout.hp(),
      a.scout.bond().points,
      a.scout.hunger(),
      'stay',
    ]);
  });
});

describe('Scout (audit fix): guard never posts in a breach', () => {
  it('with the weakest wall breached, he guards the weakest wall still standing', () => {
    const g = game();
    g.join();
    g.clock.jumpTo('night', 200);
    const w = g.base.weakest();
    g.base.damage(w, 1e6); // breached
    expect(g.base.walls.active[w]).toBe(0);
    expect(g.base.weakest()).toBe(w); // the HUD and director still see the breach as weakest
    const standing = g.base.weakest(true);
    expect(standing).not.toBe(w);
    g.command('guard');
    g.step(seconds(10));
    const at = g.pos(g.scout.eid());
    const hole = g.base.walls.box[w]!,
      post = g.base.walls.box[standing]!;
    expect(Math.hypot(at.x - post.x, at.z - post.z)).toBeLessThan(2.6);
    expect(Math.hypot(at.x - hole.x, at.z - hole.z)).toBeGreaterThan(1.5);
  });
});
