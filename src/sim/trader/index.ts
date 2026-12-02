import * as v from 'valibot';
import type { Content } from '../../content';
import { Rng } from '../../core/rng';
import type { BaseHandle } from '../base';
import { getCombat } from '../combat';
import type { Inventory } from '../inventory';
import { getOutposts } from '../outposts/handle';
import { persist, S } from '../persist';
import type { PlayerHandle } from '../player';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { getClock } from '../time';
import { setTrader } from './hook';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Take one of the trader's offers once (B41). */
    'trader/trade': { offer: string };
    /** Debug only (`?debug=1`, tests): Mack comes today, to wherever he'd go. */
    'trader/debugVisit': Record<string, never>;
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    'trader/arrived': { site: string; name: string };
    'trader/left': { site: string };
    /** Rook pressed E at the cart: the trade screen opens. */
    'trader/talk': Record<string, never>;
    'trader/traded': { offer: string; item: string; count: number };
    'trader/refused': { offer: string; reason: TradeRefusal };
    'trader/trust': { level: number };
  }
}

type Rules = NonNullable<Content['balance']['trader']>;
type Offer = Rules['offers'][number];
type TradeRefusal = 'gone' | 'away' | 'sold' | 'trust' | 'cost';

/** Where the cart stands: an outpost's camp, or home before there's one. */
interface Site {
  id: string;
  name: string;
  x: number;
  z: number;
}

interface OfferView {
  def: Offer;
  /** What Rook gives now (trust asks less). */
  give: number;
  /** Times it can still be taken this visit. */
  left: number;
  /** Needs more trust than Rook has. */
  locked: boolean;
}

export interface Trader {
  /** The visit under way, or null when Mack is elsewhere. */
  visit(): { site: Site; day: number; offers: OfferView[] } | null;
  /** Trust 1–5, trades so far, and the trades the next level needs (null at 5). */
  trust(): { level: number; trades: number; next: number | null };
  /** Whether (x, z) is within reach of the cart. */
  near(x: number, z: number): boolean;
  /** The next day he comes (today, if he's here) and where. */
  next(): { day: number; site: Site } | null;
  /** Why that offer can't be taken now, or null. */
  why(offer: string): TradeRefusal | null;
  version(): number;
}

/**
 * The wandering trader (B41, GAME_PLAN §16). Mack's visits are seeded: the first on `first`, then
 * every `every` days. He goes to one of Rook's claimed outposts (home, before there's one) and stays
 * the day, until first light. Each visit he brings `stock` offers rolled by weight, each takeable
 * `times`. Every trade builds trust (1–5): it opens better offers and asks less. Barter only: what
 * Rook gives comes from his backpack, and what he gets goes into it (or at his feet when it's full).
 */
export function registerTrader(
  sim: Simulation,
  content: Content,
  inventory: Inventory,
  base: BaseHandle,
  player: PlayerHandle,
): Trader | null {
  const rules = content.balance.trader;
  if (!rules) return null;
  const combat = getCombat(sim, content);
  const T = sim.c.Transform;
  const e = player.eid;
  let trades = 0,
    visit: { day: number; site: Site; left: Map<string, number> } | null = null,
    wasHeld = false,
    version = 0;
  const bump = () => version++;
  const day = () => getClock(sim)?.day() ?? 1;

  /** Whether he comes on day `d` (the seeded schedule). */
  const comes = (d: number) => {
    let at = rules.first;
    while (at < d) at += new Rng(`${sim.seed}|trader|${at}`).int(rules.every[0], rules.every[1]);
    return at === d;
  };
  const home: Site = { id: 'home', name: 'your base', x: base.home.x + 4, z: base.home.z + 4 };
  /** Where he'd go on day `d`: one of the claimed outposts (seeded), else home. */
  const siteFor = (d: number): Site => {
    const claimed = (getOutposts(sim)?.list() ?? []).filter((o) => o.claimed).map((o) => o.def);
    if (!claimed.length) return home;
    const o = new Rng(`${sim.seed}|trader-site|${d}`).pick(claimed);
    return { id: o.id, name: o.name, x: o.x + 3, z: o.z + 2 };
  };
  const siteById = (id: string): Site | null => {
    if (id === 'home') return home;
    const o = content.balance.outposts?.spots.find((s) => s.id === id);
    return o ? { id: o.id, name: o.name, x: o.x + 3, z: o.z + 2 } : null;
  };
  /** The visit's offers: `stock` of them, by weight, no repeats. */
  /**
   * The visit's offers: `stock` of them by weight, no repeats. All but one are offers Rook's trust
   * already opens; the last is one he can't take yet (a taste of what trust brings), while there is one.
   */
  const stockFor = (d: number) => {
    const rng = new Rng(`${sim.seed}|trader-stock|${d}`);
    const open = rules.offers.filter((o) => o.trust <= level());
    const later = rules.offers.filter((o) => o.trust > level());
    const out = new Map<string, number>();
    const take = (pool: Offer[], upTo: number) => {
      while (out.size < upTo && pool.length) {
        let r = rng.next() * pool.reduce((n, o) => n + o.weight, 0);
        const i = Math.max(
          0,
          pool.findIndex((o) => (r -= o.weight) < 0),
        );
        out.set(pool.splice(i, 1)[0]!.id, rules.times);
      }
    };
    take(open, later.length ? rules.stock - 1 : rules.stock);
    take(later, rules.stock);
    return out;
  };

  const level = () => 1 + rules.trust.trades.filter((t) => trades >= t).length;
  const give = (o: Offer) => Math.max(1, Math.ceil(o.give.count * (1 - rules.trust.discount * (level() - 1))));
  const near = (x: number, z: number) => !!visit && Math.hypot(x - visit.site.x, z - visit.site.z) <= rules.reach;
  base.claim((x, z) => near(x, z));

  const why = (id: string): TradeRefusal | null => {
    const o = rules.offers.find((x) => x.id === id);
    if (!visit || !o || !visit.left.has(id)) return 'gone';
    if (!near(T.x[e] ?? 0, T.z[e] ?? 0) || combat.isDead(e)) return 'away';
    if ((visit.left.get(id) ?? 0) <= 0) return 'sold';
    if (level() < o.trust) return 'trust';
    return inventory.backpack.count(o.give.item) < give(o) ? 'cost' : null;
  };

  const trade = (ctx: SimContext, id: string) => {
    const no = why(id);
    const o = rules.offers.find((x) => x.id === id);
    if (no || !o || !visit) return void ctx.events.emit('trader/refused', { offer: id, reason: no ?? 'gone' });
    const before = level();
    inventory.backpack.remove(o.give.item, give(o));
    const left = inventory.backpack.add(o.get.item, o.get.count, inventory.rules);
    if (left > 0) inventory.drop(T.x[e] ?? 0, T.z[e] ?? 0, [{ item: o.get.item, count: left }]);
    inventory.bump();
    visit.left.set(id, (visit.left.get(id) ?? 1) - 1);
    trades++;
    bump();
    ctx.events.emit('trader/traded', { offer: id, item: o.get.item, count: o.get.count });
    if (level() > before) ctx.events.emit('trader/trust', { level: level() });
  };

  /** He comes on his day and goes at first light. */
  const schedule = (ctx: SimContext, force: boolean) => {
    const d = day();
    if (visit && visit.day !== d) [visit] = [null, ctx.events.emit('trader/left', { site: visit.site.id }), bump()];
    if (visit || !(force || comes(d))) return;
    visit = { day: d, site: siteFor(d), left: stockFor(d) };
    bump();
    ctx.events.emit('trader/arrived', { site: visit.site.id, name: visit.site.name });
  };

  sim.addSystem(
    'trader',
    (ctx) => {
      let force = false;
      for (const c of ctx.commands) {
        if (c.type === 'trader/trade') trade(ctx, c.payload.offer);
        if (c.type === 'trader/debugVisit') force = true;
      }
      schedule(ctx, force);
      const held = player.Player.interact[e] === 1;
      if (held && !wasHeld && near(T.x[e] ?? 0, T.z[e] ?? 0)) ctx.events.emit('trader/talk', {});
      wasHeld = held;
    },
    MOVEMENT_ORDER - 3,
  );

  persist(sim, {
    key: 'trader',
    schema: v.object({
      trades: S.int,
      visit: v.nullable(v.object({ day: S.int, site: v.string(), left: v.array(v.tuple([v.string(), S.int])) })),
    }),
    save: () => ({ trades, visit: visit && { day: visit.day, site: visit.site.id, left: [...visit.left] } }),
    load: (d) => {
      trades = Math.max(0, d.trades);
      const site = d.visit && siteById(d.visit.site);
      visit = d.visit && site ? { day: d.visit.day, site, left: new Map(d.visit.left) } : null;
      bump();
    },
  });

  setTrader(sim, {
    announce: (d) =>
      comes(d) ? { site: siteFor(d).name, today: true } : comes(d + 1) ? { site: siteFor(d + 1).name, today: false } : null,
  });

  return {
    visit: () =>
      visit && {
        site: visit.site,
        day: visit.day,
        offers: [...visit.left].map(([id, left]) => {
          const def = rules.offers.find((o) => o.id === id)!;
          return { def, give: give(def), left, locked: level() < def.trust };
        }),
      },
    trust: () => ({ level: level(), trades, next: rules.trust.trades[level() - 1] ?? null }),
    near,
    next: () => {
      if (visit) return { day: visit.day, site: visit.site };
      for (let d = day(); d < day() + rules.every[1] + rules.first + 1; d++) if (comes(d)) return { day: d, site: siteFor(d) };
      return null;
    },
    why,
    version: () => version,
  };
}
