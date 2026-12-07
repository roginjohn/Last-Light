import { describe, expect, it } from 'vitest';
import { BuildKit } from '../../src/assets';
import { CONTENT, overlaid } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { tileColliders } from '../../src/render/world/tileBuilder';
import { FlowField, NavGrid } from '../../src/sim/ai/nav';
import { registerBase } from '../../src/sim/base';
import { registerCampaign } from '../../src/sim/campaign';
import { CollisionWorld, type BoxCollider } from '../../src/sim/collision';
import { getCombat } from '../../src/sim/combat';
import { registerNight } from '../../src/sim/director';
import { registerInventory } from '../../src/sim/inventory';
import { registerPlayer } from '../../src/sim/player';
import { CAMPAIGN, registerRun } from '../../src/sim/run';
import { enableSiege } from '../../src/sim/siege';
import { Simulation } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';
import { World, type Tile } from '../../src/world';
import { lotOf } from '../../src/world/roadLogic';
import { validateWorld, type WorldPoints } from '../../src/world/validate';

/** Harbor City (B52, GAME_PLAN §17): the second campaign, played with its overlay over the base balance. */
const H = overlaid(CONTENT, 'harbor');
const world = new World(H);
const map = world.map;
const kit = new BuildKit('harbor-colliders');
const base = H.bases.get('harbor-home');
const masts = map.def.landmarks.filter((l) => l.kind === 'mast');

/** Each tile's prop colliders, and its decks' walls with them (a deck lies inside the tile its centre is in). */
const deckWalls = new Map<string, BoxCollider[]>();
for (const w of map.decks.walls()) {
  const d = map.decks.list.find((x) => x.id === w.deck)!;
  const t = map.tileAt(d.x, d.z)!;
  deckWalls.set(t.id, [...(deckWalls.get(t.id) ?? []), w]);
}
const byTile = new Map(map.tiles.map((t) => [t.id, [...tileColliders(kit, world.propsOf(t)), deckWalls.get(t.id) ?? []]]));
const boxes = (t: Tile) => byTile.get(t.id) ?? [];
const every = [...byTile.values()].flat(2);

describe('Harbor City (B52): the map', () => {
  it('is its own 8×8 map with a rooftop home, four masts on roofs, decks and ziplines; Pinewood is untouched', () => {
    expect(H.balance.world.map).toBe('harbor');
    expect(CONTENT.balance.world.map).toBe('pinewood');
    expect(map.tiles).toHaveLength(64);
    expect(map.def.name).toBe('Harbor City');
    expect(map.tileAt(base.home.x, base.home.z)).toBe(map.home);
    // Home stands on the Ferry Street garage's top deck.
    expect(map.decks.at(base.home.x, base.home.z)).toBeCloseTo(4.5, 1);
    expect(masts).toHaveLength(4);
    for (const m of masts) expect(map.decks.at(m.x, m.z), m.id).toBeGreaterThan(5);
    expect(map.decks.list.length).toBeGreaterThan(40);
    expect(map.def.ziplines.length).toBeGreaterThanOrEqual(5);
    // The overlay: its own night, site and weather (smoke), more Screamers sooner; no tides, story sites or shipyard.
    expect(H.balance.world.night).toBe('harbor-night');
    expect(H.balance.scavenge.site).toBe('harbor-street');
    expect(H.balance.radio.weather.kinds.some((k) => k.smoke)).toBe(true);
    expect(CONTENT.balance.radio.weather.kinds.some((k) => k.smoke)).toBe(false);
    const screamer = (c: typeof H) => c.balance.director.roster.find((r) => r.zombie === 'screamer')!;
    expect(screamer(H).from).toBeLessThan(screamer(CONTENT).from);
    expect(H.balance.tides).toBeUndefined();
    expect(H.balance.sites).toBeUndefined();
    expect(H.balance.shipyard).toBeUndefined();
    expect(H.balance.hazards!.fire.blazes.length).toBeGreaterThan(0);
    expect(CONTENT.balance.hazards!.fire.blazes).toEqual([]);
    expect(map.def.danger.some((r) => (r.screamers ?? 0) > 0)).toBe(true);
  });

  it('every tile validates: no prop past its tile, roads open, home clear, every tile and target reached on foot', () => {
    const targets: WorldPoints['targets'] = [
      ...H.sites.get('harbor-street').lootables.map((l, i) => ({ x: l.x, z: l.z, r: 0, label: `street site ${i} (${l.kind})` })),
      ...base.spawnPoints.map((p) => ({ x: p.x, z: p.z, r: p.radius, label: `spawn point ${p.id}` })),
      ...H.balance.radio.drop.sites.map((d) => ({ x: d.x, z: d.z, r: 1, label: `supply drop at ${d.name}` })),
      ...masts.map((m) => ({ x: m.x, z: m.z, r: H.balance.campaign!.mast.reach - 1, label: m.name })),
      ...H.balance.outposts!.spots.map((s) => ({ x: s.x, z: s.z, r: 2, label: s.name })),
      ...H.balance.grid!.substations.map((s) => ({ x: s.x, z: s.z, r: 2, label: s.name })),
      ...map.def.ziplines.map((z) => ({ x: z.from.x, z: z.from.z, r: 0.5, label: `zipline ${z.id}` })),
    ];
    const lots = [lotOf(base.id, base.walls)];
    expect(validateWorld(world, boxes, { home: base.home, targets, lots }, H.balance.world.checks)).toEqual([]);
  }, 60_000);

  it('nothing a player needs is under water; boats launch from the harbor', () => {
    const wade = H.balance.water.wade;
    const points = [
      base.home,
      ...base.spawnPoints,
      ...H.sites.get('harbor-street').lootables,
      ...H.balance.radio.drop.sites,
      H.balance.scout.foundAt,
      ...H.balance.outposts!.spots,
    ];
    for (const p of points) expect(map.depthAt(p.x, p.z), `${p.x}, ${p.z}`).toBeLessThan(wade);
    for (const l of H.balance.vehicles.water.launches) expect(map.depthAt(l.x, l.z), l.id).toBeGreaterThan(wade);
  });

  it('a roof is reached only by its stairs: walled off, the mast deck is out of reach', () => {
    const m = masts[0]!;
    const d = map.decks.deckAt(m.x, m.z)!;
    const plugs = map.decks.stairs
      .filter((s) => s.deck === d.id)
      .map((s) => ({ x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2, hw: 2.5, hd: 2.5, rot: 0 }));
    const sealed = (t: Tile) => (t === map.tileAt(d.x, d.z) ? [...boxes(t), plugs] : boxes(t));
    const issues = validateWorld(
      world,
      sealed,
      { home: base.home, targets: [{ x: m.x, z: m.z, r: 1, label: m.name }] },
      H.balance.world.checks,
    );
    expect(issues.some((i) => i.check === 'reach' && i.message.includes(m.name))).toBe(true);
  }, 60_000);

  it('the dead find the rooftop base: from every spawn point a path goes up the garage stairs', () => {
    const collision = new CollisionWorld();
    collision.addBoxes(every);
    const { minX, minZ, maxX } = map.bounds;
    const nav = NavGrid.fromCollision(collision, minX, minZ, Math.round(maxX - minX), 0.35);
    const flow = new FlowField(nav, 200);
    flow.build(base.home.x, base.home.z);
    for (const p of base.spawnPoints) {
      const d = flow.distance(p.x, p.z);
      expect(d, p.id).toBeLessThan(200);
      expect(d, p.id).toBeGreaterThan(Math.hypot(p.x - base.home.x, p.z - base.home.z) - 1);
    }
  });
});

describe('Harbor City (B52): the campaign is finishable', () => {
  it('a bot repairs the four masts, the rescue comes, the Final Night is held on the roof, rescued at dawn', () => {
    const R = H.balance.campaign!;
    const sim = new Simulation(11);
    sim.collision.addBoxes(every);
    registerRun(sim, CAMPAIGN);
    const p = registerPlayer(sim, H, base.home);
    const clock = registerClock(sim, H);
    const b = registerBase(sim, H, base.id, p);
    const inv = registerInventory(sim, H, p, { stash: true });
    inv.backpack.slots.fill(null);
    const night = registerNight(sim, H, 'harbor-night');
    enableSiege(sim);
    const c = registerCampaign(sim, H, inv, b, p)!;
    const combat = getCombat(sim, H);
    const T = sim.c.Transform;
    let interact = false;
    const events: string[] = [];
    for (const k of ['campaign/mast', 'campaign/called', 'campaign/arrived', 'campaign/rescued'] as const)
      sim.events.on(k, () => events.push(k));
    const idle = { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false };
    const step = (n = 1) => {
      for (let i = 0; i < n; i++) {
        combat.Health.hp[p.eid] = combat.Health.max[p.eid]!;
        sim.commands.push('player/input', { ...idle, interact });
        sim.step();
      }
    };
    const put = (x: number, z: number) => {
      T.x[p.eid] = T.px[p.eid] = x;
      T.z[p.eid] = T.pz[p.eid] = z;
    };

    clock.jumpTo('day', 300, 2);
    for (const [i, m] of masts.entries()) {
      for (const k of R.mast.cost) inv.backpack.add(k.item, k.count, inv.rules);
      put(m.x + 1.5, m.z);
      interact = true;
      step(Math.round((R.mast.hold + 0.4) / SIM_STEP));
      interact = false;
      step(2);
      expect(c.repaired(), m.id).toBe(i + 1);
    }
    expect(c.signal()).toBeCloseTo(1, 5);
    expect(events).toContain('campaign/called');
    const final = c.final()!;

    put(base.home.x, base.home.z);
    clock.jumpTo('dusk', 2, final);
    step(3);
    const plan = night.plan()!;
    expect(plan.final).toBe(true);
    expect(plan.waves.some((w) => w.spawns.some((x) => x.zombie === R.final.boss))).toBe(true);
    step(Math.round((H.balance.time.night + 6) / SIM_STEP));
    expect(clock.phase()).toBe('dawn');
    expect(events).toContain('campaign/arrived');
    put(base.home.x, base.home.z);
    step(3);
    expect(events).toContain('campaign/rescued');
    expect(c.state()).toBe('won');
  }, 120_000);
});
