import { hasComponent } from 'bitecs';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { addGroundField, getNoise } from '../../src/sim/ai/senses';
import { getCombat } from '../../src/sim/combat';
import { planNight, type NightPlan } from '../../src/sim/director/plan';
import { registerInventory } from '../../src/sim/inventory';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { registerRoster } from '../../src/sim/roster';
import { rosterOf } from '../../src/sim/roster/hook';
import { registerScout } from '../../src/sim/scout';
import { Simulation, type SimContext } from '../../src/sim/simulation';
import { getZombies } from '../../src/sim/zombies';

const R = CONTENT.balance.roster!;
const D = CONTENT.balance.director;

/** Rook in the open (no walls in a test world), his inventory, the zombies and the roster. */
function game(seed: number | string = 3, at = { x: 0, z: 0 }) {
  const sim = new Simulation(seed);
  const p = registerPlayer(sim, CONTENT, at);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  const zombies = getZombies(sim, CONTENT);
  const roster = registerRoster(sim, CONTENT, p, inv)!;
  const combat = getCombat(sim, CONTENT);
  const T = sim.c.Transform;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact: false });
      sim.step();
    }
  };
  const seconds = (s: number) => step(Math.round(s / SIM_STEP));
  const place = (e: number, x: number, z: number) => {
    T.x[e] = T.px[e] = x;
    T.z[e] = T.pz[e] = z;
  };
  /** A zombie of `id` at (x, z) facing Rook. */
  const spawn = (id: string, x: number, z: number) => {
    const e = zombies.spawn(id, x, z, 2);
    T.rot[e] = Math.atan2(T.x[p.eid]! - x, T.z[p.eid]! - z);
    return e;
  };
  const hp = () => combat.Health.hp[p.eid]!;
  const events: { type: string; data: unknown }[] = [];
  for (const k of [
    'roster/crawler',
    'roster/shriek',
    'roster/screamer',
    'roster/cloud',
    'roster/gassed',
    'roster/horde',
    'roster/met',
  ] as const)
    sim.events.on(k, (data) => events.push({ type: k, data }));
  return { sim, p, inv, zombies, roster, combat, T, step, seconds, place, spawn, hp, events };
}
type Game = ReturnType<typeof game>;
const wearMask = (g: Game) => {
  const head = g.inv.equipment.slots.findIndex((x) => x && CONTENT.items.get(x.item).equip === 'head');
  if (head >= 0) g.inv.equipment.slots[head] = null;
  expect(g.inv.equipment.add(R.bloater.mask, 1, g.inv.rules)).toBe(0);
};

describe('the Crawler (B45): hides and grabs legs; light and Scout’s nose are its counter', () => {
  it('a day Crawler hides (no model) and grabs Rook when he walks up to it: a heavy blow that holds him', () => {
    const g = game();
    const c = g.spawn('crawler', 0, 10);
    g.step(2);
    expect(g.roster.crawlers.hidden(c)).toBe(true);
    expect(hasComponent(g.sim.world, c, g.sim.c.Visual)).toBe(false);
    g.seconds(2);
    expect(g.roster.crawlers.hidden(c), 'it waits: Rook is out of reach').toBe(true);
    const before = g.hp();
    g.place(g.p.eid, 0, 10 - R.crawler.lunge + 0.3);
    g.step(2);
    expect(g.roster.crawlers.grabs()).toBe(1);
    expect(g.roster.crawlers.hidden(c)).toBe(false);
    expect(hasComponent(g.sim.world, c, g.sim.c.Visual)).toBe(true);
    const crawler = CONTENT.zombies.get('crawler');
    expect(before - g.hp()).toBeGreaterThanOrEqual(crawler.damage * R.crawler.grab - 0.01);
    expect(g.combat.isDisabled(g.p.eid), 'held: a stagger').toBe(true);
  });

  it('counter: light on it (a floodlight or the flashlight) shows it before Rook gets there, and there is no grab', () => {
    const g = game();
    const c = g.spawn('crawler', 0, 10);
    g.step(2);
    expect(g.roster.crawlers.hidden(c)).toBe(true);
    addGroundField(g.sim, { lit: (x, z) => Math.hypot(x, z - 10) < 3, slow: (x, z) => (Math.hypot(x, z - 10) < 3 ? 0.6 : 1) });
    g.step(2);
    expect(g.roster.crawlers.hidden(c)).toBe(false);
    g.place(g.p.eid, 0, 10 - R.crawler.lunge + 0.3);
    g.step(2);
    expect(g.roster.crawlers.grabs()).toBe(0);
    expect(g.events.some((e) => e.type === 'roster/crawler' && !(e.data as { grab: boolean }).grab)).toBe(true);
  });

  it('counter: Scout’s nose finds it within reach of his nose, and there is no grab', () => {
    const g = game();
    const scout = registerScout(g.sim, CONTENT, g.p, g.inv);
    g.sim.commands.push('scout/debugJoin', {});
    g.step();
    const c = g.spawn('crawler', 0, 30);
    g.step(2);
    expect(g.roster.crawlers.hidden(c)).toBe(true);
    g.place(scout.eid(), 0, 30 - R.crawler.nose + 2);
    g.step(2);
    expect(g.roster.crawlers.hidden(c)).toBe(false);
    g.place(g.p.eid, 0, 30 - R.crawler.lunge + 0.3);
    g.step(2);
    expect(g.roster.crawlers.grabs()).toBe(0);
  });

  it('a night wave’s Crawlers (hunters) crawl in the open', () => {
    const g = game();
    const c = g.spawn('crawler', 0, 30);
    g.zombies.brain.alert(c);
    g.step(2);
    expect(g.roster.crawlers.hidden(c)).toBe(false);
  });
});

describe('the Screamer (B45): its shriek calls every zombie within 100 m; kill it quietly and fast', () => {
  it('one that sees Rook draws breath, then shrieks: zombies within reach hunt him, ones further off don’t', () => {
    const g = game();
    const s = g.spawn('screamer', 0, 6);
    const near = g.spawn('walker', 60, 60);
    const far = g.spawn('walker', 150, 150);
    g.seconds(0.5);
    expect(g.roster.screamers.drawing(s)).toBe(true);
    g.seconds(R.screamer.windup + 0.5);
    expect(g.roster.screamers.shrieks()).toBe(1);
    expect(g.zombies.brain.bb.hunter[near]).toBe(1);
    expect(g.zombies.brain.bb.hunter[far]).toBe(0);
    const shriek = g.events.find((e) => e.type === 'roster/shriek')!.data as { called: number };
    expect(shriek.called).toBeGreaterThanOrEqual(1);
  });

  it('counter: killed (or staggered) while it draws breath, it never shrieks', () => {
    const g = game();
    const s = g.spawn('screamer', 0, 6);
    const near = g.spawn('walker', 40, 40);
    g.seconds(0.5);
    expect(g.roster.screamers.drawing(s)).toBe(true);
    g.combat.hurt({ events: g.sim.events, world: g.sim.world } as never, s, 999);
    g.seconds(R.screamer.windup + 1);
    expect(g.roster.screamers.shrieks()).toBe(0);
    expect(g.zombies.brain.bb.hunter[near]).toBe(0);

    const g2 = game();
    const s2 = g2.spawn('screamer', 0, 6);
    g2.seconds(0.5);
    g2.combat.Stagger.time[s2] = 0.5;
    g2.step(1);
    expect(g2.roster.screamers.drawing(s2)).toBe(false);
    expect(g2.events.some((e) => e.type === 'roster/screamer' && (e.data as { what: string }).what === 'cut')).toBe(true);
  });

  it('the shriek is a noise that carries its full reach (roaming hordes hear it)', () => {
    const g = game();
    g.spawn('screamer', 0, 6);
    g.seconds(R.screamer.windup + 1);
    const out = { x: 0, z: 0, time: 0, dist: 0, range: 0 };
    expect(getNoise(g.sim).heard(0, 6 + R.screamer.radius - 5, 999, g.sim.tick * SIM_STEP, 10, out)).toBe(true);
  });
});

describe('the Bloater (B45): bursts into a toxic cloud; never hit it up close', () => {
  const killAt = (g: Game, d: number) => {
    const b = g.spawn('bloater', 0, d);
    g.step();
    g.combat.hurt({ events: g.sim.events, world: g.sim.world } as never, b, 999, 'trap');
    return b;
  };

  it('killed next to Rook, its cloud hurts him for as long as he stands in it', () => {
    const g = game();
    const before = g.hp();
    killAt(g, 1);
    g.seconds(3);
    expect(g.events.some((e) => e.type === 'roster/cloud')).toBe(true);
    expect(before - g.hp()).toBeGreaterThan(R.bloater.dps * 2.5);
    expect(g.events.some((e) => e.type === 'roster/gassed' && !(e.data as { masked: boolean }).masked)).toBe(true);
  });

  it('counter: killed away from Rook (a trap, a long reach), the cloud only hurts the zombies round it', () => {
    const g = game();
    const walker = g.spawn('walker', 0.8, 9);
    const before = g.hp(),
      wBefore = g.combat.Health.hp[walker]!;
    killAt(g, 9);
    g.seconds(2);
    expect(g.hp()).toBe(before);
    expect(g.combat.Health.hp[walker]!).toBeLessThan(wBefore);
  });

  it('counter: the gas mask keeps the cloud out', () => {
    const g = game();
    wearMask(g);
    const before = g.hp();
    killAt(g, 1);
    g.seconds(3);
    expect(g.hp()).toBe(before);
    expect(g.events.some((e) => e.type === 'roster/gassed' && (e.data as { masked: boolean }).masked)).toBe(true);
  });

  it('the cloud clears after its time', () => {
    const g = game();
    killAt(g, 9);
    g.seconds(R.bloater.seconds + 0.5);
    expect(g.roster.clouds()).toHaveLength(0);
  });
});

describe('the armored walker (B45, from night 15): blunt weapons and traps are its counter', () => {
  it('scrap armor cuts an edged hit, a blunt one less, and a trap not at all', () => {
    const g = game();
    const ctx = { events: g.sim.events, world: g.sim.world, rng: g.sim.rng, dt: SIM_STEP } as unknown as SimContext;
    const hit = (damageType: 'blunt' | 'edged') => {
      const e = g.spawn('armored-walker', 0, 1);
      const before = g.combat.Health.hp[e]!;
      g.combat.hitOne(ctx, g.p.eid, e, {
        id: 'test',
        damage: 20,
        damageType,
        range: 3,
        arc: 6.3,
        knockback: 0,
        stagger: 0,
        critChance: 0,
        feedback: 'small',
      });
      return before - g.combat.Health.hp[e]!;
    };
    const armor = CONTENT.zombies.get('armored-walker').armor ?? 0;
    expect(armor).toBeGreaterThan(0.3);
    const edged = hit('edged'),
      blunt = hit('blunt');
    expect(edged).toBeCloseTo(20 * (1 - armor));
    expect(blunt).toBeGreaterThan(edged);
    const e = g.spawn('armored-walker', 0, 1);
    const before = g.combat.Health.hp[e]!;
    g.combat.hurt(ctx, e, 20, 'trap');
    expect(before - g.combat.Health.hp[e]!).toBe(20);
  });
});

describe('the horde boss and zombies that change over time (B45): nights 1–30 show the intended variety', () => {
  const plans = Array.from({ length: 30 }, (_, i) =>
    planNight(CONTENT, 'first-night', { night: i + 1, rating: 0, loudSeconds: 0, weakest: null, gate: null }),
  );
  const count = (p: NightPlan, id: string) =>
    p.waves.reduce((n, w) => n + w.spawns.reduce((m, s) => m + (s.zombie === id ? s.count : 0), 0), 0);
  const from = (id: string) => D.roster.find((r) => r.zombie === id)!.from;

  it('each new type joins on its night and stays: Crawlers, then Screamers, then Bloaters', () => {
    for (const id of ['crawler', 'screamer', 'bloater']) {
      for (const p of plans.slice(1)) {
        if (p.night < from(id)) expect(count(p, id), `${id} on night ${p.night}`).toBe(0);
        else expect(count(p, id), `${id} on night ${p.night}`).toBeGreaterThan(0);
      }
    }
  });

  it('from night 15 a share of the walkers wear scrap armor', () => {
    for (const p of plans) {
      const armored = count(p, D.armor!.zombie);
      if (p.night < D.armor!.from) expect(armored, `night ${p.night}`).toBe(0);
      else {
        expect(armored, `night ${p.night}`).toBeGreaterThan(0);
        expect(count(p, 'walker'), `night ${p.night}: still plain walkers`).toBeGreaterThan(0);
      }
    }
  });

  it('from night 20 Screamers come in packs of three, each pack from one spawn point', () => {
    for (const p of plans.filter((x) => x.night >= D.packs!.from))
      for (const w of p.waves)
        for (const s of w.spawns.filter((x) => x.zombie === D.packs!.zombie)) expect(s.count % D.packs!.size, `night ${p.night}`).toBe(0);
  });

  it('Big Nights are led by the boss; from night 25 the boss brings escorts', () => {
    const big = plans.filter((p) => p.big);
    expect(big.map((p) => p.night)).toEqual([7, 14, 21, 28]);
    for (const p of big) {
      const last = p.waves.at(-1)!;
      expect(last.spawns.some((s) => s.zombie === D.boss)).toBe(true);
      const brutes = last.spawns.filter((s) => s.zombie === 'brute').reduce((n, s) => n + s.count, 0);
      const escorts = D.escorts!.spawns.find((e) => e.zombie === 'brute')!.count;
      if (p.night >= D.escorts!.from) expect(brutes, `night ${p.night}`).toBeGreaterThanOrEqual(escorts);
    }
    const n28 = plans[27]!,
      n27 = plans[26]!;
    expect(n28.waves.at(-1)!.spawns.reduce((n, s) => n + s.count, 0)).toBeLessThanOrEqual(D.maxPerWave);
    expect(count(n27, D.boss)).toBe(0);
  });

  it('every night past the first week mixes at least five kinds; late nights at least six', () => {
    for (const p of plans.filter((x) => x.night >= 8)) {
      const kinds = new Set(p.waves.flatMap((w) => w.spawns.map((s) => s.zombie)));
      expect(kinds.size, `night ${p.night}: ${[...kinds].join(', ')}`).toBeGreaterThanOrEqual(p.night >= 15 ? 6 : 5);
    }
  });
});

describe('roaming hordes (B45): dots on the map that drift toward noise and take bodies near Rook', () => {
  it('there are `count` of them, each far from home and on land', () => {
    const g = game();
    const hs = g.roster.hordes.list();
    expect(hs).toHaveLength(R.hordes.count);
    for (const h of hs) {
      expect(Math.hypot(h.x, h.z)).toBeGreaterThanOrEqual(R.hordes.minFromHome);
      expect(h.size).toBeGreaterThanOrEqual(R.hordes.size[0]);
      expect(h.size).toBeLessThanOrEqual(R.hordes.size[1]);
    }
  });

  it('spotted, a horde shows on the map; near, it takes bodies; left behind, it’s a dot again with whoever’s left', () => {
    const g = game();
    const h = g.roster.hordes.list()[0]!;
    expect(rosterOf(g.sim)!.spottedHordes()).toHaveLength(0);
    g.place(g.p.eid, h.x + R.hordes.spot - 2, h.z);
    g.step(12);
    expect(h.spotted).toBe(true);
    expect(
      rosterOf(g.sim)!
        .spottedHordes()
        .map((d) => d.id),
    ).toContain(h.id);
    g.place(g.p.eid, h.x + R.hordes.near - 5, h.z);
    g.step(12);
    expect(h.members.length).toBeGreaterThan(0);
    expect(h.members.length).toBe(h.size);
    const kill = h.members.slice(0, 3);
    for (const e of kill) g.combat.hurt({ events: g.sim.events, world: g.sim.world } as never, e, 9999);
    g.step(12);
    const left = h.size;
    g.place(g.p.eid, h.x + R.hordes.far + 40, h.z);
    g.step(12);
    expect(h.members).toHaveLength(0);
    expect(h.size).toBe(left);
  });

  it('a dot drifts toward a loud noise (a shriek), and never into the keep-out round home', () => {
    const g = game();
    const h = g.roster.hordes.list()[0]!;
    g.place(g.p.eid, 999, 999); // far off: it stays a dot
    const x0 = h.x,
      z0 = h.z;
    const nx = x0 + 40,
      nz = z0;
    const d0 = Math.hypot(nx - x0, nz - z0);
    for (let i = 0; i < 20; i++) {
      getNoise(g.sim).emit(nx, nz, 100, g.sim.tick * SIM_STEP);
      g.seconds(1);
    }
    expect(Math.hypot(nx - h.x, nz - h.z)).toBeLessThan(d0 - 5);
    // Pulled toward home by noise there, it stops at the keep-out line.
    for (let i = 0; i < 400; i++) {
      getNoise(g.sim).emit(0, 0, 999, g.sim.tick * SIM_STEP);
      g.seconds(2);
    }
    expect(Math.hypot(h.x, h.z)).toBeGreaterThanOrEqual(R.hordes.keepOut - 0.01);
  });

  it('hordes and the field guide are saved', () => {
    const g = game();
    const h = g.roster.hordes.list()[1]!;
    h.spotted = true;
    g.spawn('bloater', 0, 4);
    g.seconds(1);
    expect(g.roster.met().has('bloater')).toBe(true);
    const data = saveParts(g.sim);
    const g2 = game();
    loadParts(g2.sim, data);
    expect(g2.roster.met().has('bloater')).toBe(true);
    const h2 = g2.roster.hordes.list()[1]!;
    expect([h2.x, h2.z, h2.size, h2.spotted]).toEqual([Math.round(h.x * 10) / 10, Math.round(h.z * 10) / 10, h.size, true]);
  });
});

describe('the field guide (B45): types Rook has met', () => {
  it('a type is met once one comes within sight range, not while a Crawler hides', () => {
    const g = game();
    g.spawn('walker', 0, 5);
    const c = g.spawn('crawler', 5, 0);
    g.seconds(1);
    expect(g.roster.met().has('walker')).toBe(true);
    expect(g.roster.crawlers.hidden(c)).toBe(true);
    expect(g.roster.met().has('crawler')).toBe(false);
    expect(g.events.filter((e) => e.type === 'roster/met').map((e) => (e.data as { zombie: string }).zombie)).toEqual(['walker']);
  });
});
