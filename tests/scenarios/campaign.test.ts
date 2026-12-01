import { describe, expect, it } from 'vitest';
import { BuildKit } from '../../src/assets';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { extractColliders } from '../../src/render/colliders';
import { buildStreet } from '../../src/render/scenes/street';
import { registerBase } from '../../src/sim/base';
import { registerCampaign } from '../../src/sim/campaign';
import { getCombat } from '../../src/sim/combat';
import { registerNight } from '../../src/sim/director';
import { registerInventory } from '../../src/sim/inventory';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { rollMorning } from '../../src/sim/radio/roll';
import { CAMPAIGN, registerRun, runOf, type RunSettings } from '../../src/sim/run';
import { enableSiege } from '../../src/sim/siege';
import { Simulation } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';

const STREET = extractColliders(buildStreet(new BuildKit('pinewood-street'), 0));
const BASE = CONTENT.bases.get('pinewood-home');
const R = CONTENT.balance.campaign!;
const MAP = CONTENT.maps.get(CONTENT.balance.world.map);
const MASTS = MAP.landmarks.filter((l) => l.kind === 'mast');
const idle = { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false };

/** A run: Rook at home, the base, the night director, the campaign. `unhurt` keeps him standing. */
function run(settings: RunSettings = CAMPAIGN, seed = 7) {
  const sim = new Simulation(seed);
  sim.collision.addBoxes(STREET);
  registerRun(sim, settings);
  const p = registerPlayer(sim, CONTENT, BASE.home);
  const clock = registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, BASE.id, p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  inv.backpack.slots.fill(null);
  const night = registerNight(sim, CONTENT, 'first-night');
  enableSiege(sim);
  const c = registerCampaign(sim, CONTENT, inv, base, p)!;
  const combat = getCombat(sim, CONTENT);
  const T = sim.c.Transform;
  let interact = false,
    unhurt = true;
  const events: string[] = [];
  for (const k of ['campaign/mast', 'campaign/called', 'campaign/arrived', 'campaign/rescued', 'campaign/lost'] as const)
    sim.events.on(k, () => events.push(k));
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      if (unhurt) combat.Health.hp[p.eid] = combat.Health.max[p.eid]!;
      sim.commands.push('player/input', { ...idle, interact });
      sim.step();
    }
  };
  const seconds = (s: number) => step(Math.round(s / SIM_STEP));
  const put = (x: number, z: number) => {
    T.x[p.eid] = T.px[p.eid] = x;
    T.z[p.eid] = T.pz[p.eid] = z;
  };
  /** The bot at a mast: the parts in the pack, beside it, E held through the repair. */
  const repair = (m: { x: number; z: number }) => {
    for (const k of R.mast.cost) inv.backpack.add(k.item, k.count, inv.rules);
    put(m.x + 1.5, m.z);
    interact = true;
    seconds(R.mast.hold + 0.4);
    interact = false;
    step(2);
  };
  return { sim, p, clock, base, inv, night, c, combat, T, events, step, seconds, put, repair, hurtable: () => (unhurt = false) };
}

describe('the campaign (B39): a scripted bot plays it to the end', () => {
  it('five masts repaired → the rescue is called → the Final Night (bigger, the boss) → home at dawn → rescued', () => {
    const s = run();
    expect(MASTS).toHaveLength(5);
    expect(MASTS.some((m) => m.id === 'relay-mast-4')).toBe(true); // the one on the lighthouse isle
    s.clock.jumpTo('day', 300, 2);
    for (const [i, m] of MASTS.entries()) {
      s.repair(m);
      expect(s.c.repaired(), m.id).toBe(i + 1);
      expect(s.c.signal()).toBeCloseTo((i + 1) / 5, 5);
    }
    expect(s.events.filter((e) => e === 'campaign/mast')).toHaveLength(5);
    expect(s.events).toContain('campaign/called');
    const final = s.c.final()!;
    expect(final).toBe(2 + R.rescue.delay);

    // The nights before it are ordinary.
    s.clock.jumpTo('dusk', 2, final - 1);
    s.step(3);
    expect(s.night.plan()?.final ?? false).toBe(false);

    // The Final Night: Rook at home holds out (he can't be killed in this run of the bot).
    s.put(BASE.home.x, BASE.home.z);
    s.clock.jumpTo('dusk', 2, final);
    s.step(3);
    const plan = s.night.plan()!;
    expect(plan.final).toBe(true);
    expect(plan.big).toBe(true);
    expect(plan.waves.some((w) => w.spawns.some((x) => x.zombie === R.final.boss))).toBe(true);
    s.seconds(CONTENT.balance.time.night + 6);
    expect(s.clock.phase()).toBe('dawn');
    expect(s.events).toContain('campaign/arrived');
    // The bot walks home (the night knocked him about): aboard.
    s.put(BASE.home.x, BASE.home.z);
    s.step(3);
    expect(s.events).toContain('campaign/rescued');
    expect(s.c.state()).toBe('won');
  }, 60_000);

  it('away at dawn, the helicopter waits until Rook gets home', () => {
    const s = run();
    for (const m of MASTS) s.repair(m);
    const final = s.c.final()!;
    s.put(BASE.home.x + 100, BASE.home.z);
    s.clock.jumpTo('dawn', 20, final);
    s.step(5);
    expect(s.c.state()).toBe('waiting');
    s.seconds(3);
    expect(s.c.state()).toBe('waiting');
    s.put(BASE.home.x, BASE.home.z);
    s.step(3);
    expect(s.c.state()).toBe('won');
  });

  it('a mast needs its parts; without them nothing happens', () => {
    const s = run();
    const m = MASTS[0]!;
    s.put(m.x + 1.5, m.z);
    s.step();
    expect(s.c.why(m.x + 1.5, m.z)).toBe('cost');
    s.seconds(R.mast.hold + 1);
    expect(s.c.repaired()).toBe(0);
  });
});

describe('modes (B39): Endless and Custom', () => {
  it('Endless never calls a rescue (masts still open channels)', () => {
    const s = run({ ...CAMPAIGN, mode: 'endless' });
    for (const m of MASTS) s.repair(m);
    expect(s.c.repaired()).toBe(5);
    expect(s.c.final()).toBeNull();
    expect(s.c.signal()).toBe(0);
    expect(s.events).not.toContain('campaign/called');
  });

  it('Custom: the rescue after as many masts as chosen; a bigger horde; longer days; permadeath ends the run', () => {
    const s = run({ mode: 'custom', day: 2, horde: 2, loot: 1, permadeath: true, masts: 2 });
    s.repair(MASTS[0]!);
    expect(s.c.final()).toBeNull();
    s.repair(MASTS[1]!);
    expect(s.c.final()).not.toBeNull();
    // Day length × 2.
    s.clock.jumpTo('day');
    expect(s.clock.phaseLeft()).toBeCloseTo(CONTENT.balance.time.day * 2, 3);
    // Horde × 2: the same night planned in a plain campaign has about half as many.
    const plain = run(CAMPAIGN);
    plain.clock.jumpTo('dusk', 2, 5);
    plain.step(2);
    s.clock.jumpTo('dusk', 2, 5);
    s.step(2);
    const count = (x: typeof s) => x.night.plan()!.waves.reduce((n, w) => n + w.spawns.reduce((m, y) => m + y.count, 0), 0);
    expect(count(s)).toBeGreaterThanOrEqual(count(plain) * 2 - 2);
    // Permadeath: going down is the end.
    s.hurtable();
    s.put(BASE.home.x, BASE.home.z);
    let blow = true;
    s.sim.addSystem('test/blow', (ctx) => void (blow && ((blow = false), s.combat.hurt(ctx, s.p.eid, 1e6))));
    s.step(3);
    expect(s.c.state()).toBe('lost');
    expect(s.events).toContain('campaign/lost');
  });

  it('the run and the campaign are saved', () => {
    const s = run({ mode: 'custom', day: 1.5, horde: 1, loot: 0.75, permadeath: false, masts: 3 });
    s.repair(MASTS[2]!);
    const saved = JSON.parse(JSON.stringify(saveParts(s.sim)));
    const t = run();
    loadParts(t.sim, saved);
    expect(runOf(t.sim)).toMatchObject({ mode: 'custom', day: 1.5, loot: 0.75, masts: 3 });
    expect(t.c.repaired()).toBe(1);
    expect(t.c.needed()).toBe(3);
  });
});

describe('the radio (B39): masts open channels; the rescue frequency', () => {
  const rules = CONTENT.balance.radio;
  const at = (channels: number, rescue: number | null) =>
    rollMorning(rules, { seed: 'r', day: 6, bigNight: false, points: ['west-road', 'east-road'], channels, rescue });
  it('more channels, more messages (never fewer); once called, the rescue frequency is heard', () => {
    let more = 0;
    for (let d = 2; d < 40; d++) {
      const a = rollMorning(rules, { seed: d, day: d, bigNight: false, points: ['west-road'] }).length;
      const b = rollMorning(rules, { seed: d, day: d, bigNight: false, points: ['west-road'], channels: 5 }).length;
      expect(b).toBeGreaterThanOrEqual(a);
      if (b > a) more++;
    }
    expect(more).toBeGreaterThan(0);
    expect(at(5, 9).some((e) => e.kind === 'rescue' && e.final === 9)).toBe(true);
    expect(at(5, null).some((e) => e.kind === 'rescue')).toBe(false);
  });
});
