import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { getCombat } from '../../src/sim/combat';
import { registerInventory } from '../../src/sim/inventory';
import { PlayerState, registerPlayer } from '../../src/sim/player';
import { registerScout } from '../../src/sim/scout';
import { Simulation } from '../../src/sim/simulation';
import { registerStealth } from '../../src/sim/stealth';
import { registerClock } from '../../src/sim/time';
import { registerWater, waterBand } from '../../src/sim/water';
import { getZombies } from '../../src/sim/zombies';
import { WorldMap } from '../../src/world/map';
import { waterOf } from '../../src/world/water';

const W = CONTENT.balance.water;
const map = new WorldMap(CONTENT.maps.get('pinewood'));
const lake = map.def.water.lakes[0]!;
const river = map.def.water.rivers[0]!;
const ford = river.fords[0]!;
const seconds = (s: number) => Math.round(s / SIM_STEP);

describe('water (B26): the depth query', () => {
  it('Mirror Lake is deep around its island and dry beyond its banks; the ground is carved below the surface', () => {
    const deep = { x: lake.x + 7, z: lake.z };
    expect(map.depthAt(deep.x, deep.z)).toBeGreaterThan(W.swim);
    expect(map.heightAt(deep.x, deep.z)).toBeCloseTo(lake.level - map.depthAt(deep.x, deep.z), 5);
    expect(map.depthAt(lake.x + lake.rx + 6, lake.z)).toBe(0);
    expect(map.water.bodyAt(deep.x, deep.z)?.id).toBe('mirror-lake');
    // The island (B33) is dry ground in the middle.
    expect(map.depthAt(lake.x, lake.z)).toBe(0);
    expect(map.water.bodyAt(lake.x, lake.z)).toBeNull();
    expect(map.water.bodyAt(30, 0)).toBeNull(); // home is dry
  });

  it('the river is swim-deep, shallow at its fords, and fades out at the map’s edge', () => {
    expect(map.depthAt(-4, -49)).toBeGreaterThanOrEqual(W.swim);
    const d = map.depthAt(ford.x, ford.z);
    expect(d).toBeGreaterThanOrEqual(W.wade);
    expect(d).toBeLessThan(W.swim);
    expect(map.depthAt(-263.5, -48)).toBeLessThan(W.wade); // the west edge (in the east it runs into Gull Bay, B33)
  });

  it('nothing a player needs is under water: home, spawn points, sites and supply drops', () => {
    const base = CONTENT.bases.get('pinewood-home');
    const points = [
      base.home,
      ...base.spawnPoints,
      ...[CONTENT.sites.get(CONTENT.balance.scavenge.site)].flatMap((s) => s.lootables),
      ...CONTENT.balance.radio.drop.sites,
      CONTENT.balance.scout.foundAt,
    ];
    for (const p of points) expect(map.depthAt(p.x, p.z), `${p.x}, ${p.z}`).toBeLessThan(W.wade);
  });
});

/** Rook by Mirror Lake with the clock, stealth and the water (no walls: the shore is open). */
function shore() {
  const sim = new Simulation(3);
  registerWater(sim, CONTENT, waterOf(map));
  const p = registerPlayer(sim, CONTENT, { x: 30, z: 0 });
  registerClock(sim, CONTENT);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  registerStealth(sim, CONTENT, p, inv);
  const zs = getZombies(sim, CONTENT);
  const T = sim.c.Transform;
  let move = { x: 0, z: 0 },
    attack = false;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move, sprint: false, crouch: false, dodge: false, attack });
      sim.step();
    }
  };
  const put = (e: number, x: number, z: number) => {
    T.x[e] = T.px[e] = x;
    T.z[e] = T.pz[e] = z;
  };
  const speed = () => Math.hypot(sim.c.Velocity.x[p.eid]!, sim.c.Velocity.z[p.eid]!);
  return { sim, p, inv, zs, T, step, put, speed, walk: (x: number, z: number) => (move = { x, z }), swing: (on: boolean) => (attack = on) };
}

/** A point on the lake at a given depth band, walking out from its west shore. */
function spotAt(band: 1 | 2): { x: number; z: number } {
  for (let x = lake.x - lake.rx - 2; x < lake.x; x += 0.25) {
    const d = map.depthAt(x, lake.z);
    if (band === 1 ? d >= W.wade + 0.05 && d < W.swim - 0.1 : d >= W.swim + 0.4) return { x, z: lake.z };
  }
  throw new Error('no such spot');
}

describe('water (B26): wading and swimming', () => {
  it('wading is slower than walking', () => {
    const g = shore();
    g.put(g.p.eid, lake.x - lake.rx - 8, lake.z);
    g.walk(1, 0);
    g.step(seconds(1));
    const dry = g.speed();
    g.put(g.p.eid, ford.x - 2.5, ford.z); // in the ford, walking along the river
    g.step(seconds(1));
    expect(waterBand(g.sim, g.T.x[g.p.eid]!, g.T.z[g.p.eid]!)).toBe(1);
    expect(g.speed()).toBeCloseTo(dry * W.wadeSpeed, 1);
  });

  it('swimming: slower still (a full pack more so), no swings, stamina drains, then health, slowly', () => {
    const g = shore();
    const s = spotAt(2);
    g.put(g.p.eid, s.x, s.z);
    g.walk(0, 1);
    g.swing(true);
    g.step(seconds(1));
    expect(g.p.Player.state[g.p.eid]).toBe(PlayerState.Swim);
    expect(g.p.attack.swinging(g.p.eid)).toBe(false);
    const swim = CONTENT.balance.player.walkSpeed * W.swimSpeed;
    expect(g.speed()).toBeCloseTo(swim * (1 - W.packSlow * g.p.Player.load[g.p.eid]!), 1); // the starting kit fills half the pack
    // A full pack.
    g.inv.backpack.add('stone', 999, g.inv.rules);
    g.step();
    g.put(g.p.eid, s.x, s.z);
    g.step(seconds(1));
    expect(g.p.Player.load[g.p.eid]).toBe(1);
    expect(g.speed()).toBeCloseTo(swim * (1 - W.packSlow), 1);
    // Treading water in place until the stamina is gone, then health goes, slowly.
    g.walk(0, 0);
    const combat = getCombat(g.sim, CONTENT);
    const max = combat.Health.max[g.p.eid]!;
    g.step(seconds(g.p.Player.stamina[g.p.eid]! / W.swimDrain + 1));
    expect(g.p.Player.stamina[g.p.eid]).toBe(0);
    const hp = combat.Health.hp[g.p.eid]!;
    expect(hp).toBeLessThan(max);
    expect(hp).toBeGreaterThan(max - W.drown * 2); // about a second of it, never all at once
  });

  it('back on land he swings and regains stamina', () => {
    const g = shore();
    const s = spotAt(2);
    g.put(g.p.eid, s.x, s.z);
    g.step(seconds(3));
    const low = g.p.Player.stamina[g.p.eid]!;
    g.put(g.p.eid, lake.x - lake.rx - 8, lake.z);
    g.step(seconds(3));
    expect(g.p.Player.stamina[g.p.eid]).toBeGreaterThan(low);
    g.swing(true);
    g.step(3);
    expect(g.p.attack.swinging(g.p.eid)).toBe(true);
  });
});

describe('water (B26): zombies and Scout stay out of deep water', () => {
  it('zombies can’t follow Rook into deep water: they wait at the edge', () => {
    const g = shore();
    const s = spotAt(2);
    g.put(g.p.eid, s.x + 3, s.z); // well out in the lake
    const zombies = [-6, -3, 0, 3].map((dz) => g.zs.spawn('walker', lake.x - lake.rx - 6, lake.z + dz, 1));
    for (const z of zombies) g.zs.brain.alert(z);
    let hits = 0;
    g.sim.events.on('combat/hit', (h) => void (h.target === g.p.eid && hits++));
    let deepest = 0;
    for (let t = 0; t < seconds(25); t++) {
      g.step();
      for (const z of zombies) deepest = Math.max(deepest, map.depthAt(g.T.x[z]!, g.T.z[z]!));
    }
    expect(deepest).toBeLessThan(W.swim);
    const nearest = Math.min(...zombies.map((z) => Math.hypot(g.T.x[z]! - g.T.x[g.p.eid]!, g.T.z[z]! - g.T.z[g.p.eid]!)));
    expect(nearest).toBeGreaterThan(1.5); // none reached him
    expect(hits).toBe(0);
  });

  it('a zombie crosses the river at a ford, never through the deep channel', () => {
    const g = shore();
    g.put(g.p.eid, ford.x + 10, ford.z + 12); // south of the river, east of the ford
    const z = g.zs.spawn('walker', ford.x + 10, ford.z - 12, 1); // north of it
    g.zs.brain.alert(z);
    let deepest = 0,
      crossed = false;
    for (let t = 0; t < seconds(60) && !crossed; t++) {
      g.step();
      deepest = Math.max(deepest, map.depthAt(g.T.x[z]!, g.T.z[z]!));
      crossed = g.T.z[z]! > ford.z + 6;
    }
    expect(crossed).toBe(true);
    expect(deepest).toBeLessThan(W.swim);
  });

  it('Scout waits on the shore while Rook swims', () => {
    const g = shore();
    const scout = registerScout(g.sim, CONTENT, g.p, g.inv);
    g.sim.commands.push('scout/debugJoin', {});
    g.step();
    const s = spotAt(2);
    g.put(g.p.eid, s.x + 3, s.z);
    g.put(scout.eid(), lake.x - lake.rx - 5, lake.z);
    let deepest = 0;
    for (let t = 0; t < seconds(15); t++) {
      g.step();
      deepest = Math.max(deepest, map.depthAt(g.T.x[scout.eid()]!, g.T.z[scout.eid()]!));
    }
    expect(deepest).toBeLessThan(W.swim);
  });
});
