import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { Rng } from '../../src/core/rng';
import { registerFishing } from '../../src/sim/fishing';
import { catchCount, rollBite, startFight, stepFight, type Fight } from '../../src/sim/fishing/line';
import { registerInventory } from '../../src/sim/inventory';
import { loadParts, saveParts } from '../../src/sim/persist';
import { PlayerState, registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';
import { registerWater } from '../../src/sim/water';
import { getZombies } from '../../src/sim/zombies';
import { WorldMap } from '../../src/world/map';
import { waterOf } from '../../src/world/water';

const R = CONTENT.balance.fishing;
const DT = SIM_STEP;
const map = new WorldMap(CONTENT.maps.get('pinewood'));
const pier = map.def.water.piers[0]!;
const species = (id: string) => R.species.find((s) => s.id === id)!;
const seconds = (s: number) => Math.round(s / DT);

/** A player that keeps the mark in the sweet spot: reel when below its middle, ease off above. */
const steady = (f: Fight) => f.tension < (f.lo + f.hi) / 2;

/** Runs a fight to its end (or `limit` seconds) with a reeling rule. */
function fightOut(id: string, reel: (f: Fight) => boolean, quick = false, seed = 1, limit = 60) {
  const s = species(id);
  const f = startFight(R, s, quick);
  const rng = new Rng(seed);
  for (let t = 0; t < limit; t += DT) {
    const r = stepFight(f, R, s, reel(f), DT, rng);
    if (r !== 'fighting') return { r, t, f };
  }
  return { r: 'fighting' as const, t: limit, f };
}

describe('fishing (B27): the tension bar', () => {
  it('a steady hand lands every species, the big ones taking longer', () => {
    const times: Record<string, number> = {};
    for (const s of R.species)
      for (const seed of [1, 2, 3, 4, 5]) {
        const out = fightOut(s.id, steady, false, seed);
        expect(out.r, `${s.id} seed ${seed}`).toBe('caught');
        times[s.id] = Math.max(times[s.id] ?? 0, out.t);
      }
    expect(times['golden-carp']!).toBeGreaterThan(times.perch!);
  });

  it('reeling flat out snaps the line; never reeling lets the fish slip off', () => {
    expect(fightOut('carp', () => true).r).toBe('snapped');
    expect(fightOut('perch', () => false).r).toBe('escaped');
  });

  it('progress only comes inside the sweet spot', () => {
    const s = species('trout');
    const f = startFight(R, s, false);
    f.tension = f.hi + 0.1;
    stepFight(f, R, { ...s, dart: 0 }, false, DT, new Rng(1));
    expect(f.progress).toBe(0);
  });

  it('quick fishing: holding always lands it, more slowly; letting go just waits', () => {
    for (const s of R.species) {
      const out = fightOut(s.id, () => true, true);
      expect(out.r).toBe('caught');
      expect(out.t).toBeCloseTo(s.time * R.quick.slower, 0);
    }
    expect(fightOut('carp', () => false, true, 1, 30).r).toBe('fighting');
  });
});

describe('fishing (B27): what bites', () => {
  const roll = (water: 'lake' | 'river', o: { dawnDusk: boolean; bait: boolean; quick: boolean }, n = 4000) => {
    const rng = new Rng(9);
    const seen = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      const b = rollBite(R, rng, water, o);
      const id = b.kind === 'fish' ? b.species.id : b.junk.id;
      seen.set(id, (seen.get(id) ?? 0) + 1);
    }
    return seen;
  };

  it('each water has its own fish: carp only in the lake, trout only in the river', () => {
    const lake = roll('lake', { dawnDusk: true, bait: true, quick: false });
    const river = roll('river', { dawnDusk: true, bait: true, quick: false });
    expect(lake.has('carp') && lake.has('perch')).toBe(true);
    expect(lake.has('trout')).toBe(false);
    expect(river.has('trout') && river.has('perch')).toBe(true);
    expect(river.has('carp') || river.has('golden-carp')).toBe(false);
  });

  it('the golden carp and the sealed case only come at dawn or dusk, with bait, never with quick fishing', () => {
    const rare = (o: { dawnDusk: boolean; bait: boolean; quick: boolean }) => {
      const seen = roll('lake', o);
      return (seen.get('golden-carp') ?? 0) + (seen.get('sealed-case') ?? 0);
    };
    expect(rare({ dawnDusk: true, bait: true, quick: false })).toBeGreaterThan(0);
    expect(rare({ dawnDusk: false, bait: true, quick: false })).toBe(0);
    expect(rare({ dawnDusk: true, bait: false, quick: false })).toBe(0);
    expect(rare({ dawnDusk: true, bait: true, quick: true })).toBe(0);
  });

  it('junk comes up now and then (never with quick fishing)', () => {
    const plain = roll('lake', { dawnDusk: false, bait: true, quick: false });
    const junkIds = R.junkTable.filter((j) => j.water.includes('lake') && !j.rare).map((j) => j.id);
    const share = junkIds.reduce((n, id) => n + (plain.get(id) ?? 0), 0) / 4000; // B43: more kinds of junk
    expect(share).toBeGreaterThan(R.junk * 0.6);
    expect(share).toBeLessThan(R.junk * 1.4);
    expect(roll('lake', { dawnDusk: false, bait: true, quick: true }).has('tackle-box')).toBe(false);
  });

  it('a catch is raw fish by weight (one at least); quick fishing keeps 3/4 of it; the golden carp is itself', () => {
    expect(catchCount(R, species('perch'), 0.2, false)).toBe(1);
    expect(catchCount(R, species('carp'), 3.6, false)).toBe(3);
    expect(catchCount(R, species('carp'), 3.6, true)).toBe(Math.max(1, Math.round(3 * R.quick.share)));
    expect(species('golden-carp').item).toBe('golden-carp');
  });
});

describe('fishing (B27): content', () => {
  it('a rod is made by hand; smoked fish needs the smoker; cooked fish feeds better than raw', () => {
    const rod = CONTENT.recipes.all.find((r) => r.output.item === 'improvised-rod')!;
    expect(rod.station ?? 'hand').toBe('hand');
    const smoked = CONTENT.recipes.all.find((r) => r.output.item === 'smoked-fish')!;
    expect(smoked.station).toBe('smoker');
    expect(CONTENT.structures.get('smoker').kind).toBe('station');
    const food = (id: string) => CONTENT.items.get(id).use?.food ?? 0;
    expect(food('smoked-fish')).toBeGreaterThan(food('raw-fish') * 2);
    expect(food('fish-stew')).toBeGreaterThan(food('raw-fish'));
  });

  it('wet ground gives worms when dug; there is wet ground near the water', () => {
    const wet = CONTENT.lootables.get('wet-ground');
    expect(CONTENT.loot.get(wet.loot).entries.some((e) => e.item === 'worms')).toBe(true);
    const spots = [CONTENT.sites.get(CONTENT.balance.scavenge.site)].flatMap((s) => s.lootables).filter((l) => l.kind === 'wet-ground');
    expect(spots.length).toBeGreaterThanOrEqual(4);
  });
});

/** Rook by Mirror Lake with the clock, inventory and the water, holding interact on cue. */
function lakeside(seed = 5) {
  const sim = new Simulation(seed);
  registerWater(sim, CONTENT, waterOf(map));
  const p = registerPlayer(sim, CONTENT, { x: pier.x + pier.len / 2 - 0.6, z: pier.z });
  const clock = registerClock(sim, CONTENT);
  clock.jumpTo('day', 300, 1); // midday: no dawn bonus, no rare fish
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  const fishing = registerFishing(sim, CONTENT, p, inv);
  const T = sim.c.Transform;
  let interact = false,
    move = { x: 0, z: 0 };
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move, sprint: false, crouch: false, dodge: false, interact });
      sim.step();
    }
  };
  const tap = () => {
    interact = false;
    step();
    interact = true;
    step();
    interact = false;
  };
  const at = (x: number, z: number) => {
    T.x[p.eid] = T.px[p.eid] = x;
    T.z[p.eid] = T.pz[p.eid] = z;
  };
  const events: string[] = [];
  for (const k of [
    'fishing/cast',
    'fishing/bite',
    'fishing/caught',
    'fishing/escaped',
    'fishing/snapped',
    'fishing/missed',
    'fishing/stopped',
  ] as const)
    sim.events.on(k, () => events.push(k));
  const kit = () => {
    sim.commands.push('fishing/debugKit', {});
    step();
  };
  /** Waits for the bite (up to the longest wait), hooks it, and reels with a steady hand. */
  const landOne = () => {
    for (let t = 0; t < seconds(R.wait[1] + R.cast + 1) && fishing.state() !== 'bite'; t++) step();
    expect(fishing.state()).toBe('bite');
    tap();
    for (let t = 0; t < seconds(60) && fishing.state() === 'fight'; t++) {
      const f = fishing.fight()!;
      interact = f.quick || steady(f);
      step();
    }
    interact = false;
  };
  return { sim, p, inv, fishing, clock, step, tap, at, events, kit, landOne, walk: (x: number, z: number) => (move = { x, z }) };
}

describe('fishing (B27): at the water', () => {
  it('needs a rod and deep water in reach: nothing happens on dry land or without one', () => {
    const g = lakeside();
    g.tap();
    expect(g.fishing.state()).toBe('idle'); // no rod
    g.kit();
    g.at(30, 0); // home: no water near
    g.tap();
    expect(g.fishing.state()).toBe('idle');
  });

  it('from the pier: cast, a bite, hook it, reel it in — a catch in the bag and the fish log, one worm used', () => {
    const g = lakeside();
    g.kit();
    expect(g.sim.water!.pier(g.sim.c.Transform.x[g.p.eid]!, pier.z)).toBe(true);
    const worms = g.inv.backpack.count('worms');
    g.tap();
    expect(g.fishing.state()).toBe('cast');
    g.step();
    expect(g.p.Player.state[g.p.eid]).toBe(PlayerState.Repair);
    g.landOne();
    expect(g.events).toContain('fishing/caught');
    expect(g.inv.backpack.count('worms')).toBe(worms - 1);
    const caught = [...g.fishing.log()];
    expect(caught).toHaveLength(1);
    const [id, entry] = caught[0]!;
    expect(entry.count).toBe(1);
    const fish = R.species.find((s) => s.id === id);
    if (fish) expect(g.inv.backpack.count(fish.item)).toBeGreaterThan(0);
    expect(g.fishing.state()).toBe('idle');
  });

  it('a bite left alone is missed', () => {
    const g = lakeside();
    g.kit();
    g.tap();
    for (let t = 0; t < seconds(R.wait[1] + R.cast + R.window + 2) && !g.events.includes('fishing/missed'); t++) g.step();
    expect(g.events).toContain('fishing/missed');
    expect(g.fishing.state()).toBe('idle');
  });

  it('walking off, or a zombie coming close, brings the line in', () => {
    const g = lakeside();
    g.kit();
    g.tap();
    g.step(seconds(1));
    g.walk(-1, 0);
    g.step(2);
    expect(g.fishing.state()).toBe('idle');
    expect(g.events).toContain('fishing/stopped');
    g.walk(0, 0);
    g.at(pier.x + pier.len / 2 - 0.6, pier.z);
    g.step(seconds(1));
    g.tap();
    expect(g.fishing.state()).toBe('cast');
    const zs = getZombies(g.sim, CONTENT);
    zs.spawn('walker', pier.x + pier.len / 2 - 0.6 - R.cancelNear + 2, pier.z + 0.5, 1);
    g.step(2);
    expect(g.fishing.state()).toBe('idle');
    // And with it there, he won't cast.
    g.tap();
    expect(g.fishing.state()).toBe('idle');
  });

  it('quick fishing: holding reels it in; no tension to lose it', () => {
    const g = lakeside();
    g.kit();
    g.sim.commands.push('fishing/rules', { quick: true });
    g.step();
    g.tap();
    g.landOne();
    expect(g.events).toContain('fishing/caught');
    expect(g.events).not.toContain('fishing/snapped');
  });

  it('the fish log comes back after a save and load', () => {
    const a = lakeside();
    a.kit();
    a.tap();
    a.landOne();
    const data = JSON.parse(JSON.stringify(saveParts(a.sim))) as Record<string, unknown>;
    const b = lakeside(6);
    loadParts(b.sim, data);
    expect([...b.fishing.log()]).toEqual([...a.fishing.log()]);
  });
});
