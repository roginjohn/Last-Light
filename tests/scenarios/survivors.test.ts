import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import type { Role } from '../../src/content/schemas/survivors';
import { SIM_STEP } from '../../src/core/fixedStep';
import { registerBase } from '../../src/sim/base';
import { getCombat } from '../../src/sim/combat';
import { registerInventory } from '../../src/sim/inventory';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { modifiersOf } from '../../src/sim/progression/modifiers';
import { registerRadio } from '../../src/sim/radio';
import { rollMorning } from '../../src/sim/radio/roll';
import { nightBudget } from '../../src/sim/director/plan';
import { Simulation, type SimContext } from '../../src/sim/simulation';
import { registerSurvival } from '../../src/sim/survival';
import { registerSurvivors } from '../../src/sim/survivors';
import { registerClock } from '../../src/sim/time';
import { getZombies } from '../../src/sim/zombies';

const R = CONTENT.balance.survivors!;
const RADIO = CONTENT.balance.radio;
const BASE = CONTENT.bases.get('pinewood-home');
const POINTS = BASE.spawnPoints.map((p) => p.id);
const H = BASE.home;

/** Home with the clock, the base, the inventory (an empty stash), survival, the radio and the survivors. */
function home(seed: number | string = 5) {
  const sim = new Simulation(seed);
  const p = registerPlayer(sim, CONTENT, H);
  const clock = registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, BASE.id, p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  inv.backpack.slots.fill(null);
  inv.stash!.slots.fill(null);
  const survival = registerSurvival(sim, CONTENT, p, inv);
  const radio = registerRadio(sim, CONTENT, base, inv, p);
  const s = registerSurvivors(sim, CONTENT, inv, base, p)!;
  const combat = getCombat(sim, CONTENT);
  const ctx = { events: sim.events } as SimContext;
  let interact = false;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact });
      sim.step();
    }
  };
  const seconds = (t: number) => step(Math.round(t / SIM_STEP));
  const put = (x: number, z: number) => {
    const T = sim.c.Transform;
    T.x[p.eid] = T.px[p.eid] = x;
    T.z[p.eid] = T.pz[p.eid] = z;
  };
  let slot = 0;
  /** A piece built at home (`n`-th in a row along the north side of the yard). */
  const build = (id: string) => base.edit.add(ctx, CONTENT.structures.get(id), Math.round(H.x - 6 + 2 * slot++), Math.round(H.z + 6), 0);
  const bunks = (n: number) => {
    for (let i = 0; i < n; i++) build(R.bed);
  };
  const join = (role: Role) => {
    sim.commands.push('survivors/debugJoin', { role });
    step();
  };
  const food = (cans: number) => inv.stash!.add('canned-food', cans, inv.rules);
  /** A dawn after a night: the walls' state at dusk, the night (`during`), the dawn's work. */
  const night = (during: () => void = () => {}) => {
    sim.events.emit('time/phase', { phase: 'dusk', day: clock.day() });
    during();
    sim.events.emit('night/dawn', { night: clock.day(), big: false, killed: 0, sent: 0, breaches: 0, bells: 0, bonus: 1 });
    step(2);
  };
  const commands: { type: string; payload: unknown }[] = [];
  const push = sim.commands.push.bind(sim.commands);
  sim.commands.push = ((type: string, payload: unknown) => (
    commands.push({ type, payload }),
    push(type as never, payload as never)
  )) as never;
  return {
    sim,
    p,
    clock,
    base,
    inv,
    survival,
    radio,
    s,
    combat,
    step,
    seconds,
    put,
    build,
    bunks,
    join,
    food,
    night,
    commands,
    hold: (on: boolean) => (interact = on),
  };
}

const dayWithCall = (seed: number | string) => {
  for (let d = 2; d < 80; d++)
    if (rollMorning(RADIO, { seed, day: d, bigNight: nightBudget(CONTENT, d).big, points: POINTS }).some((e) => e.kind === 'distress'))
      return d;
  throw new Error('no distress call in 80 days');
};
const wallHp = (g: ReturnType<typeof home>) => g.base.walls.hp.reduce((n, h, i) => n + (g.base.walls.station[i] ? 0 : h), 0);

describe('survivors (B40): recruitment via distress calls', () => {
  it('a distress call on the radio puts someone at a site until dusk; with a free bunk, holding E beside them brings them home', () => {
    const g = home(5);
    const day = dayWithCall(5);
    g.build(RADIO.bench);
    let call: { site: string } | null = null;
    g.sim.events.on('survivors/call', (e) => (call = e));
    g.clock.jumpTo('day', 400, day);
    g.step(2);
    expect(call).not.toBeNull();
    const w = g.s.waiting()!;
    expect(RADIO.drop.sites.some((x) => x.id === w.site)).toBe(true);
    // No bunk: they can't come (and nobody leaves the call over it).
    g.put(w.x + 1, w.z);
    g.hold(true);
    let refused = '';
    g.sim.events.on('survivors/refused', (e) => (refused = e.reason));
    g.seconds(R.recruit.hold + 0.5);
    expect(refused).toBe('bed');
    expect(g.s.list()).toHaveLength(0);
    // A bunk at home: they come.
    g.bunks(1);
    g.seconds(R.recruit.hold + 0.3);
    g.hold(false);
    expect(g.s.list()).toHaveLength(1);
    expect(g.s.list()[0]).toMatchObject({ name: w.name, role: w.role, bed: true });
    expect(g.s.waiting()).toBeNull();
  });

  it('an unanswered call is gone at dusk; the base holds at most its cap, one to a bunk', () => {
    const g = home(5);
    g.build(RADIO.bench);
    g.clock.jumpTo('day', 400, dayWithCall(5));
    g.step(2);
    expect(g.s.waiting()).not.toBeNull();
    g.clock.jumpTo('dusk');
    g.step();
    expect(g.s.waiting()).toBeNull();
    g.bunks(R.cap + 2);
    expect(g.s.beds()).toBe(R.cap);
  });
});

describe('survivors (B40): each role’s work at dawn', () => {
  it('mechanic: a share of the night’s damage to standing walls is undone', () => {
    const g = home();
    g.bunks(1);
    g.food(5);
    g.join('mechanic');
    const before = wallHp(g);
    g.night(() => {
      g.base.walls.hp.forEach((h, i) => !g.base.walls.station[i] && g.base.walls.exists[i] && (g.base.walls.hp[i] = h - 20));
    });
    const lost = before - wallHp(g);
    const walls = g.base.walls.exists.filter((x, i) => x && !g.base.walls.station[i]).length;
    expect(lost).toBeCloseTo(walls * 20 * (1 - R.roles.mechanic.share), 3);
  });

  it('medic: Rook is healed and an infection cured; cook: hunger slower, stamina faster', () => {
    const g = home();
    g.bunks(2);
    g.food(10);
    g.join('medic');
    g.join('cook');
    const e = g.p.eid;
    g.combat.Health.hp[e] = 20;
    g.night();
    expect(g.combat.Health.hp[e]).toBeCloseTo(20 + R.roles.medic.heal, 0);
    expect(g.commands.some((c) => c.type === 'survival/cure')).toBe(true);
    const mods = modifiersOf(g.sim);
    expect(mods.factor('food.drain')).toBeCloseTo(R.roles.cook.food, 5);
    expect(mods.factor('stamina.regen')).toBeCloseTo(R.roles.cook.stamina, 5);
  });

  it('scavenger: a bundle into the stash; fisher: a small catch; farmer: the beds watered', () => {
    const g = home();
    g.bunks(3);
    g.food(20);
    for (const r of ['scavenger', 'fisher', 'farmer'] as const) g.join(r);
    const items = () => g.inv.stash!.slots.reduce((n, x) => n + (x && x.item !== 'canned-food' ? x.count : 0), 0);
    g.night();
    expect(g.inv.stash!.count(R.roles.fisher.item)).toBe(R.roles.fisher.count);
    expect(items()).toBeGreaterThan(R.roles.fisher.count);
    expect(g.commands.find((c) => c.type === 'farming/tend')?.payload).toEqual({ water: R.roles.farmer.water });
  });

  it('guard: at night, shots at zombies in range of the post', () => {
    const g = home();
    g.bunks(1);
    g.join('guard');
    g.clock.jumpTo('night', 120, 3);
    g.seconds(6); // to the post
    const guard = g.s.list()[0]!;
    expect(guard.activity).toBe('watch');
    const z = getZombies(g.sim, CONTENT).spawn('walker', guard.x + 6, guard.z, 1);
    const hp = g.combat.Health.hp[z]!;
    g.seconds(R.roles.guard.every + 0.2);
    expect(g.combat.Health.hp[z]!).toBeLessThan(hp);
  });

  it('the rest of the time they go about their jobs and sleep in their bunks', () => {
    const g = home();
    g.bunks(1);
    g.join('medic');
    g.clock.jumpTo('night', 120, 3);
    g.seconds(12);
    const s = g.s.list()[0]!;
    expect(s.activity).toBe('sleep');
    const W = g.base.walls;
    const bunk = W.structure.findIndex((id) => id === R.bed);
    expect(Math.hypot(s.x - W.box[bunk]!.x, s.z - W.box[bunk]!.z)).toBeLessThan(1.6);
  });
});

describe('survivors (B40): needs, neglect and injuries', () => {
  it('hungry or without a bunk: half the effect; never leave, however long they are neglected', () => {
    const g = home();
    g.bunks(1);
    g.join('fisher');
    g.join('fisher'); // the second has no bunk
    g.food(1); // one meal: the first eats, the second doesn't
    g.night();
    const [a, b] = g.s.list();
    expect(a).toMatchObject({ fed: true, bed: true, effect: 1, mood: 'steady' });
    expect(b).toMatchObject({ fed: false, bed: false, effect: R.neglect, mood: 'low' });
    expect(g.inv.stash!.count(R.roles.fisher.item)).toBe(R.roles.fisher.count + Math.max(1, Math.round(R.roles.fisher.count * R.neglect)));
    for (let n = 0; n < 20; n++) {
      g.inv.stash!.slots.fill(null); // their catch would feed them: an empty larder
      g.night();
    }
    expect(g.s.list()).toHaveLength(2);
    expect(g.s.list().every((x) => x.effect === R.neglect && x.mood === 'low')).toBe(true);
  });

  it('a breach beside them at night can injure them (half effect); a medic mends them at dawn', () => {
    const g = home();
    g.bunks(2);
    g.food(20);
    g.join('scavenger');
    g.clock.jumpTo('night', 120, 3);
    g.step();
    for (let i = 0; i < 20 && !g.s.list()[0]!.injured; i++) {
      const s = g.s.list()[0]!;
      g.sim.events.emit('base/wallBroken', { wall: 0, x: s.x + 1, z: s.z });
    }
    expect(g.s.list()[0]).toMatchObject({ injured: R.injury.days, mood: 'hurt', effect: R.neglect, activity: 'rest' });
    g.join('medic');
    g.night();
    expect(g.s.list()[0]!.injured).toBe(0);
  });

  it('the roster and a waiting caller are kept in saves', () => {
    const g = home();
    g.bunks(2);
    g.join('guard');
    g.join('cook');
    const saved = JSON.parse(JSON.stringify(saveParts(g.sim)));
    const t = home();
    loadParts(t.sim, saved);
    expect(t.s.list().map((x) => [x.name, x.role])).toEqual(g.s.list().map((x) => [x.name, x.role]));
    expect(modifiersOf(t.sim).factor('food.drain')).toBeLessThan(1);
  });
});
