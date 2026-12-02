import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { checkTrader, neverSold } from '../../src/content/validateVehicles';
import { Rng } from '../../src/core/rng';
import { registerBase } from '../../src/sim/base';
import { nightBudget } from '../../src/sim/director/plan';
import { registerInventory } from '../../src/sim/inventory';
import { registerOutposts } from '../../src/sim/outposts';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { rollMorning } from '../../src/sim/radio/roll';
import { Simulation } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';
import { registerTrader } from '../../src/sim/trader';
import { traderOf } from '../../src/sim/trader/hook';

const R = CONTENT.balance.trader!;
const BASE = CONTENT.bases.get('pinewood-home');
const NEVER = neverSold(CONTENT.structures.all, CONTENT.balance.campaign!.mast.cost);

/** Home, the clock, the backpack, outposts and the trader. */
function world(seed: number | string = 11) {
  const sim = new Simulation(seed);
  const p = registerPlayer(sim, CONTENT, BASE.home);
  const clock = registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, BASE.id, p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  inv.backpack.slots.fill(null);
  const outposts = registerOutposts(sim, CONTENT, inv, base, p)!;
  const t = registerTrader(sim, CONTENT, inv, base, p)!;
  let interact = false;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact });
      sim.step();
    }
  };
  const put = (x: number, z: number) => {
    const T = sim.c.Transform;
    T.x[p.eid] = T.px[p.eid] = x;
    T.z[p.eid] = T.pz[p.eid] = z;
  };
  const events: string[] = [];
  for (const k of ['trader/arrived', 'trader/left', 'trader/traded', 'trader/talk', 'trader/trust'] as const)
    sim.events.on(k, () => events.push(k));
  let refused = '';
  sim.events.on('trader/refused', (r) => (refused = r.reason));
  const trade = (offer: string) => {
    refused = '';
    sim.commands.push('trader/trade', { offer });
    step();
    return refused;
  };
  /** Mack here now, Rook at his cart. */
  const visit = () => {
    sim.commands.push('trader/debugVisit', {});
    step();
    const v = t.visit()!;
    put(v.site.x + 1, v.site.z);
    step();
    return v;
  };
  return {
    sim,
    p,
    clock,
    base,
    inv,
    outposts,
    t,
    step,
    put,
    trade,
    visit,
    events,
    refused: () => refused,
    hold: (on: boolean) => (interact = on),
  };
}

/** The days he comes, from the schedule (the same walk the sim takes). */
const visits = (seed: number | string, upTo: number) => {
  const out: number[] = [];
  for (let at = R.first; at <= upTo; at += new Rng(`${seed}|trader|${at}`).int(R.every[0], R.every[1])) out.push(at);
  return out;
};

describe('the trader (B41): what he sells', () => {
  it('never sells walls or relay parts: no offer gets Rook a wall’s or a mast’s materials', () => {
    expect(NEVER.has('planks')).toBe(true);
    expect(NEVER.has('nails')).toBe(true);
    expect(NEVER.has('electronics')).toBe(true);
    expect(NEVER.has('wire')).toBe(true);
    for (const o of R.offers) expect(NEVER.has(o.get.item), o.id).toBe(false);
    // And the content check catches one that would.
    const issues: { message: string }[] = [];
    const bad = { ...R, offers: [...R.offers, { ...R.offers[0]!, id: 'sneaky', get: { item: 'electronics', count: 1 } }] };
    checkTrader(bad, new Set(CONTENT.items.all.map((i) => i.id)), NEVER, issues as never);
    expect(issues.map((i) => i.message)).toEqual(['the trader never sells walls or relay parts ("electronics")']);
  });

  it('prices come from the balance data: Rook gives the offer’s count, gets its count; trust asks less', () => {
    const g = world();
    const v = g.visit();
    const o = v.offers.find((x) => !x.locked)!.def;
    g.inv.backpack.add(o.give.item, o.give.count * 3, g.inv.rules);
    expect(g.trade(o.id)).toBe('');
    expect(g.inv.backpack.count(o.give.item)).toBe(o.give.count * 2);
    expect(g.inv.backpack.count(o.get.item)).toBeGreaterThanOrEqual(o.get.count);
    // At trust 3 he asks 2 × discount less (rounded up).
    const at3 = Math.ceil(o.give.count * (1 - R.trust.discount * 2));
    const s = world();
    s.sim.commands.push('trader/debugVisit', {});
    s.step();
    loadParts(s.sim, { ...saveParts(s.sim), trader: { trades: R.trust.trades[1], visit: null } } as never);
    expect(s.t.trust().level).toBe(3);
    s.sim.commands.push('trader/debugVisit', {});
    s.step();
    const offer = s.t.visit()!.offers[0]!;
    expect(offer.give).toBe(Math.max(1, Math.ceil(offer.def.give.count * (1 - R.trust.discount * 2))));
    expect(at3).toBeLessThanOrEqual(o.give.count);
  });

  it('each visit brings `stock` different offers, seeded by the day: all but one open at Rook’s trust', () => {
    const g = world();
    const v = g.visit();
    expect(v.offers).toHaveLength(R.stock);
    expect(new Set(v.offers.map((o) => o.def.id)).size).toBe(R.stock);
    for (const o of v.offers) expect(o.locked).toBe(o.def.trust > 1);
    expect(v.offers.filter((o) => o.locked)).toHaveLength(1); // a taste of what trust brings; the rest he can take
    const locked = R.offers.find((o) => o.trust > 1)!;
    expect(world().t.why(locked.id)).toBe('gone'); // not here today
  });
});

describe('the trader (B41): visits', () => {
  it('comes every few days (seeded), stays the day and leaves at first light; the radio announces him the day before and on the day', () => {
    const days = visits(11, 40);
    expect(days[0]).toBe(R.first);
    for (let i = 1; i < days.length; i++) {
      expect(days[i]! - days[i - 1]!).toBeGreaterThanOrEqual(R.every[0]);
      expect(days[i]! - days[i - 1]!).toBeLessThanOrEqual(R.every[1]);
    }
    const g = world(11);
    const d = days[1]!;
    g.clock.jumpTo('day', 300, d - 1);
    g.step();
    expect(g.t.visit()).toBeNull();
    expect(traderOf(g.sim)!.announce(d - 1)).toEqual({ site: 'your base', today: false });
    g.clock.jumpTo('day', 300, d);
    g.step();
    expect(g.t.visit()?.day).toBe(d);
    expect(g.events).toContain('trader/arrived');
    expect(traderOf(g.sim)!.announce(d)).toEqual({ site: 'your base', today: true });
    g.clock.jumpTo('day', 300, d + 1);
    g.step();
    expect(g.t.visit()).toBeNull();
    expect(g.events).toContain('trader/left');
    // The radio hears it, beyond the usual messages.
    const m = rollMorning(CONTENT.balance.radio, {
      seed: 11,
      day: d,
      bigNight: nightBudget(CONTENT, d).big,
      points: ['west-road'],
      trader: { site: 'Route 9 outpost', today: true },
    });
    expect(m.find((e) => e.kind === 'trader')).toMatchObject({ site: 'Route 9 outpost', today: true });
  });

  it('goes to a claimed outpost once Rook has one', () => {
    const g = world(11);
    g.sim.commands.push('outpost/debugClaim', { id: 'route-9' });
    g.step();
    const v = g.visit();
    expect(v.site.id).toBe('route-9');
    const spot = CONTENT.balance.outposts!.spots.find((s) => s.id === 'route-9')!;
    expect(Math.hypot(v.site.x - spot.x, v.site.z - spot.z)).toBeLessThan(5);
  });
});

describe('the trader (B41): trading', () => {
  it('only at his cart, only with the goods, only so many times; E at the cart opens the trade', () => {
    const g = world();
    const v = g.visit();
    const o = v.offers.find((x) => !x.locked)!.def;
    expect(g.trade(o.id)).toBe('cost');
    g.inv.backpack.add(o.give.item, o.give.count * (R.times + 1), g.inv.rules);
    g.put(v.site.x + 30, v.site.z);
    g.step();
    expect(g.trade(o.id)).toBe('away');
    g.put(v.site.x + 1, v.site.z);
    g.step();
    for (let i = 0; i < R.times; i++) expect(g.trade(o.id)).toBe('');
    expect(g.trade(o.id)).toBe('sold');
    g.hold(true);
    g.step();
    g.hold(false);
    expect(g.events).toContain('trader/talk');
  });

  it('trust grows with trades (1 → 5) and opens the locked offers', () => {
    const g = world();
    const v = g.visit();
    const locked = v.offers.find((x) => x.locked);
    expect(g.t.trust()).toEqual({ level: 1, trades: 0, next: R.trust.trades[0] });
    if (locked) {
      g.inv.backpack.add(locked.def.give.item, locked.def.give.count, g.inv.rules);
      expect(g.trade(locked.def.id)).toBe('trust');
    }
    const saved = saveParts(g.sim) as Record<string, unknown>;
    loadParts(g.sim, { ...saved, trader: { trades: R.trust.trades[3], visit: (saved.trader as { visit: unknown }).visit } } as never);
    expect(g.t.trust()).toEqual({ level: 5, trades: R.trust.trades[3], next: null });
    expect(g.t.visit()!.offers.every((o) => !o.locked)).toBe(true);
  });

  it('trading carries a drought: no food in the pack, a trade of surplus brings some', () => {
    const g = world();
    const v = g.visit();
    const food = v.offers.find((o) => !o.locked && CONTENT.items.get(o.def.get.item).use?.food);
    const any = food ?? v.offers.find((o) => !o.locked)!;
    g.inv.backpack.add(any.def.give.item, any.give, g.inv.rules);
    expect(g.trade(any.def.id)).toBe('');
    expect(g.events).toContain('trader/traded');
    expect(g.inv.backpack.count(any.def.get.item)).toBeGreaterThan(0);
  });

  it('trust and the visit are kept in saves', () => {
    const g = world();
    const v = g.visit();
    const o = v.offers.find((x) => !x.locked)!.def;
    g.inv.backpack.add(o.give.item, o.give.count, g.inv.rules);
    g.trade(o.id);
    const saved = JSON.parse(JSON.stringify(saveParts(g.sim)));
    const t = world();
    loadParts(t.sim, saved);
    expect(t.t.trust().trades).toBe(1);
    expect(t.t.visit()?.offers.find((x) => x.def.id === o.id)?.left).toBe(R.times - 1);
  });
});
