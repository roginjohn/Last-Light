import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { getCombat } from '../../src/sim/combat';
import { registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';
import { registerWater } from '../../src/sim/water';
import { registerZiplines, ZIPLINE_SEAT } from '../../src/sim/ziplines';
import { PARAPET, ziplineRuns } from '../../src/world/decks';
import { WorldMap } from '../../src/world/map';
import { waterOf } from '../../src/world/water';

const seconds = (s: number) => Math.round(s / SIM_STEP);
/** Pinewood with one block raised in an open field east of home: a stair down its south side, and a zipline off it. */
const map = new WorldMap({
  ...CONTENT.maps.get('pinewood'),
  decks: [{ id: 'block', kind: 'roof', x: 60, z: 40, w: 12, d: 10, h: 6, stairs: [{ side: 's', at: 0, len: 8, width: 3 }] }],
  ziplines: [{ id: 'down', from: { x: 63, z: 38 }, to: { x: 63, z: 75 } }],
});
const deck = map.def.decks[0]!;

function scene() {
  const sim = new Simulation(5);
  registerWater(sim, CONTENT, waterOf(map));
  for (const w of map.decks.walls()) sim.collision.addBox(w, 0, false, w.top);
  const p = registerPlayer(sim, CONTENT, { x: 60, z: 54 });
  const T = sim.c.Transform;
  let move = { x: 0, z: 0 },
    interact = false;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move, sprint: false, crouch: false, dodge: false, attack: false, interact });
      sim.step();
    }
  };
  const put = (x: number, z: number) => {
    T.x[p.eid] = T.px[p.eid] = x;
    T.z[p.eid] = T.pz[p.eid] = z;
  };
  return { sim, p, T, step, put, walk: (x: number, z: number) => (move = { x, z }), hold: (on: boolean) => (interact = on) };
}

describe('decks (B52): rooftops and their stairs', () => {
  it('a body stands on the deck up top, on the stair partway, and on the ground beside it', () => {
    const top = map.decks.top(deck);
    expect(top).toBeCloseTo(map.height(60, 40) + 6, 5);
    expect(map.standAt(60, 40)).toBeCloseTo(top, 5);
    const foot = map.heightAt(60, 53);
    expect(map.standAt(60, 49)).toBeCloseTo((top + map.height(60, 53)) / 2, 1); // halfway down
    expect(map.standAt(60, 45.01)).toBeCloseTo(top, 1);
    expect(map.standAt(70, 50)).toBeCloseTo(map.heightAt(70, 50), 5);
    expect(map.depthAt(60, 40)).toBe(0);
    expect(foot).toBeLessThan(top);
  });

  it('the edge is walled all round but for the stair’s head; the stair has railings', () => {
    const walls = map.decks.walls();
    const south = walls.filter((w) => !w.rail && w.z > deck.z + deck.d / 2 - 0.5);
    expect(south).toHaveLength(2); // either side of the stair's 3 m gap
    const [west, east] = [...south].sort((a, b) => a.x - b.x);
    expect(west!.x + west!.hw).toBeCloseTo(58.5, 5); // the gap is the stair's width
    expect(east!.x - east!.hw).toBeCloseTo(61.5, 5);
    expect(walls.filter((w) => w.rail)).toHaveLength(2);
    expect(walls.every((w) => w.top === map.decks.top(deck) + PARAPET)).toBe(true);
  });

  it('Rook walks up the stair onto the roof; from the ground he can’t walk through its wall', () => {
    const s = scene();
    s.walk(0, -1);
    s.step(seconds(5));
    expect(s.T.z[s.p.eid]!).toBeLessThan(44);
    expect(s.T.y[s.p.eid]!).toBeCloseTo(map.decks.top(deck), 1);
    s.put(60, 32);
    s.walk(0, 1);
    s.step(seconds(3));
    expect(s.T.z[s.p.eid]!).toBeLessThan(deck.z - deck.d / 2); // stopped at the wall
    expect(s.T.y[s.p.eid]!).toBeCloseTo(map.heightAt(s.T.x[s.p.eid]!, s.T.z[s.p.eid]!), 1);
  });

  it('a shot from up on the roof passes over its parapet; from the ground the wall stops it', () => {
    const s = scene();
    const top = map.decks.top(deck);
    expect(s.sim.collision.segmentClear(60, 38, 60, 30, top + 1.4)).toBe(true);
    expect(s.sim.collision.segmentClear(60, 30, 60, 38, map.heightAt(60, 30) + 1.4)).toBe(false);
    expect(s.sim.collision.segmentClear(60, 38, 60, 30)).toBe(false); // sight lines (no eye) are walled
  });
});

describe('ziplines (B52): a ride down off the roof', () => {
  it('hold E at its top: Rook rides the cable out of reach and lets go at its foot', () => {
    const s = scene();
    const runs = ziplineRuns(map.def.ziplines, map.standAt);
    expect(runs[0]!.ay).toBeCloseTo(map.decks.top(deck), 5);
    const lines = registerZiplines(s.sim, CONTENT, runs, s.p)!;
    s.put(63, 38.5);
    s.step();
    expect(lines.near(63, 38.5)?.id).toBe('down');
    s.hold(true);
    s.step(seconds(0.5));
    expect(s.p.Player.seated[s.p.eid]).toBe(ZIPLINE_SEAT);
    expect(s.p.Player.interact[s.p.eid]).toBe(0); // E is the ride's while he rides: nothing below is searched
    s.hold(false);
    s.step(seconds(1.2));
    const r = lines.riding();
    expect(r?.t).toBeGreaterThan(0.1);
    const x = s.T.x[s.p.eid]!,
      z = s.T.z[s.p.eid]!;
    expect(s.T.y[s.p.eid]!).toBeGreaterThan(map.heightAt(x, z) + 1); // in the air
    expect(getCombat(s.sim, CONTENT).Defense.immune[s.p.eid]).toBe(1);
    s.step(seconds(4));
    expect(lines.riding()).toBeNull();
    expect(s.p.Player.seated[s.p.eid]).toBe(0);
    expect(s.T.z[s.p.eid]!).toBeCloseTo(75, 0);
    expect(s.T.y[s.p.eid]!).toBeCloseTo(map.standAt(63, 75), 1);
  });

  it('no ride without holding E, and none from the foot', () => {
    const s = scene();
    const lines = registerZiplines(s.sim, CONTENT, ziplineRuns(map.def.ziplines, map.standAt), s.p)!;
    s.put(63, 38.5);
    s.step(seconds(1));
    expect(lines.riding()).toBeNull();
    s.put(63, 75);
    s.hold(true);
    s.step(seconds(1));
    expect(lines.riding()).toBeNull();
  });
});
