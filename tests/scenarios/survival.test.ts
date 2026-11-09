import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { getCombat } from '../../src/sim/combat';
import { registerInventory } from '../../src/sim/inventory';
import { registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';
import { registerSurvival } from '../../src/sim/survival';

const R = CONTENT.balance.survival;
const { day, dusk, night, dawn } = CONTENT.balance.time;
const DAY = day + dusk + night + dawn; // one full cycle

function scene(seed = 2) {
  const sim = new Simulation(seed);
  const p = registerPlayer(sim, CONTENT, { x: 0, z: 0 });
  const inv = registerInventory(sim, CONTENT, p, { stash: false });
  const sv = registerSurvival(sim, CONTENT, p, inv);
  const combat = getCombat(sim, CONTENT);
  const events: string[] = [];
  sim.events.on('survival/need', (e) => events.push(`${e.need}:${e.level}`));
  sim.events.on('survival/used', (e) => events.push(`used:${e.item}`));
  sim.events.on('survival/infected', () => events.push('infected'));
  sim.events.on('survival/cured', () => events.push('cured'));
  const step = (seconds: number, sprint = false) => {
    for (let t = 0; t < Math.round(seconds / SIM_STEP); t++) {
      sim.commands.push('player/input', { move: { x: sprint ? 1 : 0, z: 0 }, sprint, crouch: false, dodge: false });
      sim.step();
    }
  };
  const hp = () => combat.Health.hp[p.eid]!;
  return { sim, p, inv, sv, combat, events, step, hp };
}

describe('survival meters (B16)', () => {
  it('food and water drain at their rates at rest, faster while active', () => {
    const { sv, step } = scene();
    step(100);
    expect(sv.need('food')).toBeCloseTo(R.food.start - R.food.drain * 100, 1);
    expect(sv.need('water')).toBeCloseTo(R.water.start - R.water.drain * 100, 1);
    const w = sv.need('water');
    step(10, true);
    expect(w - sv.need('water')).toBeCloseTo(R.water.drain * R.activeDrain * 10, 0);
  });

  it('graded: a warning, then stamina stops regenerating, then slow health loss at empty, in that order', () => {
    const { sv, p, step, events, hp } = scene();
    sv.set('water', R.water.max * R.warnAt + 0.05);
    step(1);
    expect(events).toEqual(['water:warn']);
    sv.set('water', R.water.max * R.staminaStopAt + 0.05);
    p.Player.stamina[p.eid] = 10;
    step(1);
    expect(events).toEqual(['water:warn', 'water:stamina']);
    const st = p.Player.stamina[p.eid]!;
    step(3);
    expect(p.Player.stamina[p.eid]).toBe(st); // no regen
    const h0 = hp();
    sv.set('water', 0);
    step(10);
    expect(events.at(-1)).toBe('water:empty');
    expect(h0 - hp()).toBeCloseTo(R.water.emptyDamage * 10, 0);
  });

  it('never an instant death: from full health with both needs empty it takes minutes to go down', () => {
    const { sim, sv, step, combat, p } = scene();
    let downAt = -1;
    sim.events.on('player/down', () => (downAt = downAt < 0 ? sim.tick * SIM_STEP : downAt));
    sv.set('food', 0);
    sv.set('water', 0);
    const maxHp = combat.Health.max[p.eid]!;
    const seconds = maxHp / (R.food.emptyDamage + R.water.emptyDamage);
    expect(seconds).toBeGreaterThan(60);
    step(seconds - 5);
    expect(downAt).toBe(-1);
    step(10);
    expect(downAt).toBeGreaterThan(seconds - 5);
  });

  it('getting back up lifts low needs to the floor', () => {
    const { sim, sv, step, combat, p } = scene();
    sv.set('food', 0);
    sv.set('water', 0);
    step(1);
    combat.hurt(
      { ...sim, dt: SIM_STEP, tick: sim.tick, rng: sim.rng, events: sim.events, world: sim.world, collision: sim.collision } as never,
      p.eid,
      1e6,
    );
    step(CONTENT.balance.player.respawnTime + 0.5);
    expect(combat.isDead(p.eid)).toBe(false);
    expect(sv.need('food')).toBeGreaterThanOrEqual(R.food.max * R.respawnFloor - 1);
    expect(sv.need('water')).toBeGreaterThanOrEqual(R.water.max * R.respawnFloor - 1);
  });

  it('fed, watered and left alone, health comes back; hungry, it doesn’t', () => {
    const a = scene();
    a.combat.Health.hp[a.p.eid] = 50;
    a.step(10); // never hurt: calm already
    expect(a.hp()).toBeCloseTo(50 + R.regen.rate * 10, 0);
    const b = scene();
    b.sv.set('food', R.food.max * R.regen.needs - 5);
    b.combat.Health.hp[b.p.eid] = 50;
    b.step(R.regen.calm + 10);
    expect(b.hp()).toBe(50);
  });

  it('eating and drinking from the quickbar or the inventory use one item and fill the need', () => {
    const { sim, inv, sv, step, events } = scene();
    sv.set('food', 20);
    sv.set('water', 20);
    const food = inv.backpack.count('canned-food');
    const key = inv.quickbar.indexOf('canned-food') + 1;
    expect(key).toBeGreaterThan(0); // bound in the starting kit
    sim.commands.push('inventory/op', { kind: 'select', key });
    step(0.1);
    expect(inv.backpack.count('canned-food')).toBe(food - 1);
    expect(sv.need('food')).toBeCloseTo(20 + CONTENT.items.get('canned-food').use!.food!, 0);
    const slot = inv.backpack.slots.findIndex((s) => s?.item === 'water-bottle');
    sim.commands.push('inventory/op', { kind: 'use', from: 'backpack', slot });
    step(0.1);
    expect(sv.need('water')).toBeCloseTo(20 + CONTENT.items.get('water-bottle').use!.water!, 0);
    expect(events).toContain('used:canned-food');
    expect(events).toContain('used:water-bottle');
  });

  it('Hard mode: a zombie hit can infect; later it hurts until antibiotics cure it; off by default', () => {
    const { sim, inv, sv, step, events, hp, p, combat } = scene(9);
    const claw = {
      id: 'claw:walker',
      damage: 1,
      damageType: 'edged' as const,
      range: 10,
      arc: 7,
      knockback: 0,
      stagger: 0,
      critChance: 0,
      feedback: 'small' as const,
    };
    const zombie = sim.spawn(0, 0, 1, 0);
    const ctx = () =>
      ({ dt: SIM_STEP, tick: sim.tick, rng: sim.rng, events: sim.events, world: sim.world, collision: sim.collision }) as never;
    for (let i = 0; i < 40; i++) combat.hitOne(ctx(), zombie, p.eid, claw);
    expect(events).not.toContain('infected'); // off by default
    sim.commands.push('survival/rules', { infection: true });
    step(0.1);
    for (let i = 0; i < 200 && sv.infection() < 0; i++) combat.hitOne(ctx(), zombie, p.eid, claw);
    expect(events).toContain('infected');
    combat.Health.hp[p.eid] = 80;
    step(R.infection.time + 10);
    expect(hp()).toBeLessThan(80); // it hurts now, and no regen while infected
    inv.give('antibiotics', 1);
    sim.commands.push('inventory/op', {
      kind: 'use',
      from: 'backpack',
      slot: inv.backpack.slots.findIndex((s) => s?.item === 'antibiotics'),
    });
    step(0.1);
    expect(events).toContain('cured');
    expect(sv.infection()).toBe(-1);
  });

  it('tuned for one cycle: eating and drinking the starting kit when warned keeps Rook going a whole day without losing health to needs', () => {
    const { sim, inv, sv, step, events, hp, combat, p } = scene();
    let t = 0;
    while (t < DAY) {
      // A mixed day: a third of the time active (sprinting, working, fighting).
      step(10, t % 30 < 10);
      t += 10;
      for (const n of ['food', 'water'] as const) {
        if (sv.need(n) >= sv.max(n) * R.warnAt) continue;
        const item = n === 'food' ? 'canned-food' : 'water-bottle';
        const slot = inv.backpack.slots.findIndex((s) => s?.item === item);
        if (slot >= 0) sim.commands.push('inventory/op', { kind: 'use', from: 'backpack', slot });
      }
    }
    expect(combat.Health.hp[p.eid]).toBe(combat.Health.max[p.eid]);
    expect(hp()).toBeGreaterThan(0);
    expect(sv.need('food')).toBeGreaterThan(0);
    expect(sv.need('water')).toBeGreaterThan(0);
    // Water warns during the day (it matters), food at most once (it doesn't nag).
    expect(events.filter((x) => x === 'water:warn').length).toBeGreaterThanOrEqual(1);
    expect(events.filter((x) => x === 'food:warn').length).toBeLessThanOrEqual(1);
    expect(events.some((x) => x.endsWith(':empty'))).toBe(false);
  });
});

describe('item use from the right place (B17 review fixes)', () => {
  it('Shift-click away from the stash never eats; using from the stash takes the stash’s one', () => {
    const sim = new Simulation(4);
    const p = registerPlayer(sim, CONTENT, { x: 0, z: 0 });
    p.home.x = 0;
    p.home.z = 0;
    const inv = registerInventory(sim, CONTENT, p, { stash: true });
    const sv = registerSurvival(sim, CONTENT, p, inv);
    sv.set('food', 10);
    const food = inv.backpack.slots.findIndex((s) => s?.item === 'canned-food');
    const count = inv.backpack.count('canned-food');
    // Away from home, Shift-click (quick) has nowhere to send food: it must not eat it.
    sim.c.Transform.x[p.eid] = 50;
    expect(inv.apply({ kind: 'quick', from: 'backpack', slot: food })).toBe(false);
    expect(inv.backpack.count('canned-food')).toBe(count);
    expect(sv.need('food')).toBe(10);
    // At home, eating the stash's tin leaves the backpack's alone.
    sim.c.Transform.x[p.eid] = 0;
    inv.stash!.add('canned-food', 2, inv.rules);
    const slot = inv.stash!.slots.findIndex((s) => s?.item === 'canned-food');
    inv.apply({ kind: 'use', from: 'stash', slot });
    expect(inv.stash!.count('canned-food')).toBe(1);
    expect(inv.backpack.count('canned-food')).toBe(count);
    expect(sv.need('food')).toBeGreaterThan(10);
  });
});
