import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { registerExplore } from '../../src/sim/explore';
import { checkParts, loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';

const HOME = CONTENT.bases.get('pinewood-home').home;

function scene() {
  const sim = new Simulation(1);
  const p = registerPlayer(sim, CONTENT, { x: HOME.x, z: HOME.z });
  const explore = registerExplore(sim, CONTENT, p.eid, HOME);
  const step = (s: number) => {
    for (let i = 0; i < Math.round(s / SIM_STEP); i++) sim.step();
  };
  const put = (x: number, z: number) => {
    sim.c.Transform.x[p.eid] = sim.c.Transform.px[p.eid] = x;
    sim.c.Transform.z[p.eid] = sim.c.Transform.pz[p.eid] = z;
  };
  return { sim, explore, step, put };
}

describe('fog of war (B32)', () => {
  it('knows home’s tile and its neighbours from the start, and nothing else', () => {
    const { explore } = scene();
    expect(explore.count()).toBe(9);
    expect(explore.seen(6, 5)).toBe(true); // home
    expect(explore.seen(5, 4)).toBe(true);
    expect(explore.seen(0, 0)).toBe(false);
  });

  it('reveals tiles as Rook comes within 16 m of them, once each', () => {
    const { sim, explore, step, put } = scene();
    const seen: string[] = [];
    sim.events.on('map/revealed', (e) => seen.push(`${e.col},${e.row}`));
    put(-60, 0); // in street-west (col 4), 12 m from Millbrook's edge (col 3)
    step(1);
    expect(explore.seen(3, 5)).toBe(true); // 12 m from its edge
    expect(explore.seen(2, 5)).toBe(false);
    const after = explore.count();
    step(2);
    expect(explore.count()).toBe(after); // nothing twice
    expect(seen.length).toBe(after - 9);
  });

  it('keeps the seen tiles and the waypoint in the save', () => {
    const a = scene();
    a.put(-150, 140); // out by the clinic
    a.sim.commands.push('map/waypoint', { at: { x: 240, z: 144 } });
    a.step(1);
    expect(a.explore.waypoint()).toEqual({ x: 240, z: 144 });
    const data = JSON.parse(JSON.stringify(saveParts(a.sim))) as Record<string, unknown>;
    const b = scene();
    expect(checkParts(b.sim, data)).toEqual([]);
    loadParts(b.sim, data);
    expect(b.explore.count()).toBe(a.explore.count());
    expect(b.explore.seen(2, 8)).toBe(true);
    expect(b.explore.waypoint()).toEqual({ x: 240, z: 144 });
    b.sim.commands.push('map/waypoint', { at: null });
    b.step(0.1);
    expect(b.explore.waypoint()).toBeNull();
  });

  it('refuses a damaged save slice', () => {
    const a = scene();
    expect(checkParts(a.sim, { explore: { seen: 'x1', waypoint: null } })).not.toEqual([]);
  });
});
