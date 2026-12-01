import type { Content } from '../content';
import type { Outposts } from '../sim/outposts/handle';
import type { PlayerHandle } from '../sim/player';
import type { Simulation } from '../sim/simulation';
import { getClock } from '../sim/time';
import type { HudStore } from '../ui/store';
import { EN_OUTPOSTS } from '../ui/strings/enOutposts';
import { feedOf, ownPrompt, type Prompt } from './prompt';

const O = EN_OUTPOSTS;

/**
 * Outposts on screen (B38): E's prompt at a camp (claim it, sleep in its bed, or what it holds), the
 * feed (claimed, slept, travelled) and the dawn's siege report. Loaded with the outposts sim.
 */
export function outpostUi(
  { sim, content, hud, rook }: { sim: Simulation; content: Content; hud: HudStore; rook: PlayerHandle },
  o: Outposts,
): { update(): void } {
  const rules = content.balance.outposts;
  if (!rules) return { update: () => {} };
  const feed = feedOf(hud);
  const itemName = (id: string) => (content.items.has(id) ? content.items.get(id).name : id);
  const costList = rules.claim.cost.map((c) => `${c.count} ${itemName(c.item).toLowerCase()}`).join(' · ');
  sim.events.on('outpost/claimed', (e) => feed(O.feed.claimed(e.name)));
  sim.events.on('outpost/slept', () => feed(O.feed.slept));
  sim.events.on('outpost/travelled', (e) => feed(O.feed.travelled(e.name === 'home' ? 'home' : e.name)));
  sim.events.on('outpost/refused', (e) => {
    const t = O.travel.why[e.reason];
    if (t) feed(t);
  });
  sim.events.on('siege/report', (e) => feed(O.feed.report(e.broken, e.damage, e.stationsHit)));

  const promptFor = (): Prompt | null => {
    const T = sim.c.Transform;
    const x = T.x[rook.eid] ?? 0,
      z = T.z[rook.eid] ?? 0;
    const camp = o.near(x, z);
    if (!camp) return null;
    const held = o.holding();
    if (!o.claimed(camp.id)) {
      const why = o.why(x, z);
      if (why === 'boat') return { key: '', text: O.why.boat(camp.name), detail: '' };
      if (why === 'cost') return { key: '', text: O.why.cost(camp.name, costList), detail: '' };
      return { key: 'E', text: O.claim(camp.name), detail: O.cost(costList), progress: held?.what === 'claim' ? held.progress : 0 };
    }
    const p = getClock(sim)?.phase();
    if (p === 'dusk' || p === 'night')
      return { key: 'E', text: O.sleep, detail: O.sleepDetail, progress: held?.what === 'sleep' ? held.progress : 0 };
    return { key: '', text: O.camp(camp.name), detail: '' };
  };
  const show = ownPrompt(hud);
  return { update: () => show(promptFor()) };
}
