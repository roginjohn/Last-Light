import type { FeatureContext } from '../app/featureModule';
import type { Content } from '../content';
import { createTraderFx } from '../render/features/trader';
import { getBase } from '../sim/base';
import { getInventory, type Inventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import { registerTrader, type Trader } from '../sim/trader';
import { EN_TRADER as T } from '../ui/strings/enTrader';
import type { TradeRow, TraderView } from '../ui/trader/types';
import { feedOf, ownPrompt } from './prompt';

/** "Canned food" → "canned food", "Outboard Mk II" → "outboard Mk II" (only the first letter). */
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** The Trader tab's view (B41, mockup 19): one row per offer, its button saying whether Rook can take it. */
function traderView(content: Content, t: Trader, inv: Inventory): TraderView | null {
  const v = t.visit();
  if (!v) return null;
  const item = (id: string, count: number) => {
    const def = content.items.has(id) ? content.items.get(id) : null;
    return { item: id, category: def?.category ?? 'material', count, name: lowerFirst(def?.name ?? id) };
  };
  const rows = v.offers.map((o): TradeRow => {
    const short = inv.backpack.count(o.def.give.item) < o.give;
    const button = o.locked ? T.locked(o.def.trust) : o.left <= 0 ? T.sold : short ? T.need(o.give) : T.trade;
    return {
      id: o.def.id,
      give: item(o.def.give.item, o.give),
      get: item(o.def.get.item, o.def.get.count),
      rare: o.def.rare,
      button,
      enabled: button === T.trade,
    };
  });
  const trust = t.trust().level;
  return { heading: T.heading(v.site.name), name: T.name, trust, trustLine: T.trust(trust), leaves: T.leaves, rows };
}

/** The trader on screen: the cart, E at it opens the Trader tab, the feed, and the tab's rows. */
export function installTrader({ sim, content, scene, hud, onFrame, groundHeight, debugValue }: FeatureContext): void {
  const base = getBase(sim),
    inv = getInventory(sim),
    rook = playerOf(sim);
  if (!base || !inv || !rook) return;
  const t = registerTrader(sim, content, inv, base, rook);
  if (!t) return;
  const feed = feedOf(hud);
  const name = (id: string) => lowerFirst(content.items.has(id) ? content.items.get(id).name : id);
  sim.events.on('trader/arrived', (e) => feed(T.feed.arrived(e.name)));
  sim.events.on('trader/left', () => feed(T.feed.left));
  sim.events.on('trader/traded', (e) => feed(T.feed.traded(e.count, name(e.item))));
  sim.events.on('trader/trust', (e) => feed(T.feed.trust(e.level)));
  sim.events.on('trader/refused', (e) => feed(T.feed.refused[e.reason]));
  sim.events.on('trader/talk', () => {
    if (hud.menu.peek() !== 'inventory') hud.actions.open('inventory'); // opens on the Backpack tab…
    hud.menuTab.value = 'trader'; // …so the Trader tab is chosen after
  });
  hud.actions.trader = { trade: (offer) => sim.commands.push('trader/trade', { offer }) };

  const fx = createTraderFx(scene, groundHeight);
  const show = ownPrompt(hud);
  let key = '';
  onFrame((dt) => {
    const v = t.visit();
    fx.update(v ? v.site : null, dt);
    const T2 = sim.c.Transform;
    const at = t.near(T2.x[rook.eid] ?? 0, T2.z[rook.eid] ?? 0);
    show(at ? { key: 'E', text: T.prompt, detail: '' } : null);
    // The tab exists only at the cart; rebuilt when the offers, trust or the backpack change.
    const next = at ? `${t.version()}|${inv.version()}` : '';
    if (next === key) return;
    key = next;
    hud.trader.value = at ? traderView(content, t, inv) : null;
  });
  debugValue('trader', () => {
    const v = t.visit();
    return v ? `${v.site.id}:${v.offers.map((o) => `${o.def.id}x${o.left}`).join(',')}` : 'away';
  });
  debugValue('trader.trust', () => t.trust().level);
  debugValue('trader.at', () => {
    const v = t.visit();
    return v ? `${v.site.x.toFixed(1)},${v.site.z.toFixed(1)}` : 'none';
  });
}
