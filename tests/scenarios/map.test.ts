import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';
import { getZombies } from '../../src/sim/zombies';
import { registerRoamers } from '../../src/sim/zombies/roamers';
import { dangerAt, World, worldSites } from '../../src/world';

const world = new World(CONTENT);
const map = world.map;
const def = map.def;
const HOME = CONTENT.bases.get('pinewood-home').home;
const kitOf = (id: string) => map.tiles.filter((t) => t.def.kit === id);

describe('Pinewood Hollow, the full map (B31)', () => {
  it('uses every kit, and has the places GAME_PLAN §4.2 lists', () => {
    const used = new Set(map.tiles.map((t) => t.def.kit));
    for (const k of def.kits) expect(used.has(k.id), k.id).toBe(true);
    for (const id of [
      'town',
      'town-centre',
      'farm',
      'farmland',
      'highway',
      'gas-stop',
      'clinic',
      'quarry',
      'campground',
      'mast-site',
      'substation',
    ])
      expect(kitOf(id).length, id).toBeGreaterThan(0);
  });

  it('puts every landmark on its model: five relay masts, the water tower, the gas stop sign and the lighthouse', () => {
    expect(def.landmarks.filter((l) => l.kind === 'mast')).toHaveLength(5); // the fifth on the lighthouse isle (B33)
    const model = { mast: 'relay-mast', tower: 'water-tower', sign: 'road-sign', light: 'lighthouse' } as const;
    for (const l of def.landmarks) {
      const tile = map.tileAt(l.x, l.z);
      expect(tile, l.id).toBeDefined();
      const props = tile ? world.propsOf(tile) : [];
      expect(
        props.some((p) => p.kind === model[l.kind] && Math.hypot(p.x - l.x, p.z - l.z) < 0.01),
        l.id,
      ).toBe(true);
    }
  });

  it('keeps kit props off roads and out of the water, so one kit fits tiles with or without a road', () => {
    for (const t of map.tiles)
      for (const p of world.propsOf(t).filter((x) => !x.scattered && t.def.props.every((h) => h.x !== x.x || h.z !== x.z))) {
        expect(map.roadDistance(p.x, p.z), `${t.id} ${p.kind}`).toBeGreaterThan(0);
        // Wet props (B33: wrecks, Lowtown's houses) stand in water on purpose; the rest never do.
        if (p.wet) expect(map.water.bodyAt(p.x, p.z), `${t.id} ${p.kind}`).not.toBeNull();
        else expect(map.water.bodyAt(p.x, p.z), `${t.id} ${p.kind}`).toBeNull();
      }
    // Millbrook's high street crosses the town centre: the kit's props in its way are left out there.
    const centre = map.byId('town-centre-2-5');
    const kit = def.kits.find((k) => k.id === 'town-centre')!;
    const placed = world.propsOf(centre).filter((p) => !p.scattered);
    expect(placed.length).toBeLessThan(kit.props.length);
  });

  it('tiles of one kit share models but differ: chances are rolled per tile', () => {
    const counts = kitOf('town').map((t) => world.propsOf(t).filter((p) => !p.scattered).length);
    expect(new Set(counts).size).toBeGreaterThan(1);
    // The same template prop is built from the same seed, in the same place in its tile, everywhere.
    const where = new Map<string, string>();
    for (const t of kitOf('highway'))
      for (const p of world.propsOf(t).filter((x) => x.kind === 'car')) {
        const at = `${p.x - t.minX},${p.z - t.minZ}`;
        expect(where.get(p.seed) ?? at, p.seed).toBe(at);
        where.set(p.seed, at);
      }
    expect(where.size).toBeGreaterThan(1);
  });

  it('adds the kits’ places to search after the street’s, each keyed by its tile', () => {
    const sites = worldSites(CONTENT);
    const street = CONTENT.sites.get(CONTENT.balance.scavenge.site).lootables;
    expect(sites.slice(0, street.length).map((s) => [s.kind, s.x, s.z])).toEqual(street.map((l) => [l.kind, l.x, l.z]));
    expect(sites.length).toBeGreaterThan(street.length + 100);
    for (const kind of ['medicine-cabinet', 'tool-locker', 'fuel-pump', 'campsite'])
      expect(
        sites.some((s) => s.kind === kind),
        kind,
      ).toBe(true);
    for (const s of sites) expect(map.tileAt(s.x, s.z)?.id).toBe(s.tile);
    const keys = sites.map((s) => `${s.tile}/${s.i}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('rings danger outward from home: calm at home, more loot and more roamers further out', () => {
    const at = (x: number, z: number) => dangerAt(def, HOME, x, z);
    expect(at(HOME.x, HOME.z)).toMatchObject({ loot: 1, roamers: 0 });
    const clinic = map.byId('clinic-2-8');
    const corner = map.byId('forest-0-0');
    const c = at((clinic.minX + clinic.maxX) / 2, (clinic.minZ + clinic.maxZ) / 2);
    const far = at(corner.minX, corner.minZ);
    expect(c.loot).toBeGreaterThan(1);
    expect(far.loot).toBeGreaterThan(c.loot);
    expect(far.roamers).toBeGreaterThan(c.roamers);
    // Every street tile around home is in the calm ring: the start stays as it was.
    for (const t of map.ring(map.home.col, map.home.row, 1)) expect(at(t.minX, t.minZ).roamers + at(t.maxX, t.maxZ).roamers, t.id).toBe(0);
  });
});

describe('day roamers (B31)', () => {
  function scene(x: number, z: number) {
    const sim = new Simulation(3);
    const p = registerPlayer(sim, CONTENT, { x, z });
    const zs = getZombies(sim, CONTENT);
    const roamers = registerRoamers(sim, CONTENT, zs, p.eid, HOME);
    const step = (s: number) => {
      for (let i = 0; i < Math.round(s / SIM_STEP); i++) sim.step();
    };
    return { sim, p, roamers, step };
  }

  it('none at home; out in the danger rings, a tile’s worth appear around Rook, out of sight', () => {
    const home = scene(HOME.x, HOME.z);
    home.step(2);
    expect(home.roamers.count()).toBe(0);
    const far = scene(-150, 150); // by the clinic
    far.step(2);
    expect(far.roamers.count()).toBeGreaterThan(5);
    const T = far.sim.c.Transform;
    for (let e = 0; e < 4096; e++)
      if (e !== far.p.eid && T.x[e] !== undefined && far.sim.c.Body.radius[e])
        expect(Math.hypot(T.x[e]! + 150, T.z[e]! - 150)).toBeGreaterThan(20);
  });

  it('are the same on every replay, and let go once Rook is far away', () => {
    const a = scene(-150, 150);
    const b = scene(-150, 150);
    a.step(2);
    b.step(2);
    expect(a.roamers.count()).toBe(b.roamers.count());
    a.sim.c.Transform.x[a.p.eid] = HOME.x;
    a.sim.c.Transform.z[a.p.eid] = HOME.z;
    a.step(2);
    expect(a.roamers.count()).toBe(0);
  });
});
