import type { FeatureContext } from '../app/featureModule';
import { getBase } from '../sim/base';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import { registerShipyard, type Shipyard } from '../sim/shipyard';
import { EN_SHIPYARD as T } from '../ui/strings/enShipyard';
import type * as ShipyardRender from '../render/features/shipyard';
import { feedOf, ownPrompt, type Prompt } from './prompt';

/** The shipyard's body (B49): loaded after startup; its save slice waits for it. */
export function installShipyard({ sim, content, scene, hud, onFrame, groundHeight, feedback, debugValue }: FeatureContext): void {
  const base = getBase(sim),
    inv = getInventory(sim),
    rook = playerOf(sim);
  if (!base || !inv || !rook) return;
  const yard = registerShipyard(sim, content, inv, base, rook);
  if (!yard) return;

  let fx: ReturnType<typeof ShipyardRender.createShipyardFx> | null = null;
  void import('../render/features/shipyard').then((m) => (fx = m.createShipyardFx(scene, content, yard, groundHeight)));

  const feed = feedOf(hud);
  sim.events.on('shipyard/started', (e) => feed(T.feed.started(e.name)));
  sim.events.on('shipyard/stage', (e) => feed(T.feed.stage(e.name, e.done, e.of)));
  sim.events.on('shipyard/launched', (e) => {
    feedback(0.3, 0);
    feed(T.feed.launched(e.name));
  });
  sim.events.on('shipyard/refused', (e) => T.feed.refused[e.reason] && feed(T.feed.refused[e.reason]));

  const itemName = (id: string) => (content.items.has(id) ? content.items.get(id).name : id).toLowerCase();
  const show = ownPrompt(hud);
  const Tr = sim.c.Transform;
  onFrame(() => {
    show(promptFor(yard, Tr.x[rook.eid] ?? 0, Tr.z[rook.eid] ?? 0, itemName));
    fx?.update();
  });
  debugValue('shipyard', () => `${yard.done()}/${yard.of()}${yard.working() ? ' working' : ''}${yard.launched() ? ' launched' : ''}`);
}

/** What E does at the hulk: start the next stage (and what it takes), or why not. */
function promptFor(yard: Shipyard, x: number, z: number, itemName: (id: string) => string): Prompt | null {
  if (!yard.near(x, z)) return null;
  const st = yard.next();
  if (!st) return null;
  const why = yard.why();
  if (why === 'working') return { key: '', text: T.underway(st.name), detail: '' };
  if (why === 'claim' || why === 'tech') return { key: '', text: T.why[why], detail: '' };
  const list = (all: boolean) =>
    st.cost
      .filter((c) => all || yard.have(c.item) < c.count)
      .map((c) => `${all ? c.count : c.count - yard.have(c.item)} ${itemName(c.item)}`)
      .join(', ');
  if (why === 'cost') return { key: '', text: T.why.cost(list(false)), detail: '' };
  const text = `${T.start(st.name, yard.done() + 1, yard.of())}. ${T.cost(list(true))}`;
  return { key: 'E', text, detail: 'hold', progress: yard.holding() ?? 0 };
}
