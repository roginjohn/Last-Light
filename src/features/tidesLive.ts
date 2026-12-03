import type { FeatureContext } from '../app/featureModule';
import { getBase } from '../sim/base';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import { registerTides, type Tides } from '../sim/tides';
import { addMapOverlay } from '../ui/map/draw';
import { EN_TIDES as T } from '../ui/strings/enTides';
import type * as TidesRender from '../render/features/tides';
import { feedOf, ownPrompt, type Prompt } from './prompt';

/** Horde Tides' body (B47): loaded after startup; its save slice waits for it. */
export function installTides({ sim, content, scene, hud, onFrame, groundHeight, feedback, debugValue }: FeatureContext): void {
  const base = getBase(sim),
    inv = getInventory(sim),
    rook = playerOf(sim);
  const rules = content.balance.tides;
  if (!base || !inv || !rook || !rules) return;
  const tides = registerTides(sim, content, inv, rook, base);
  if (!tides) return;

  let fx: ReturnType<typeof TidesRender.createTidesFx> | null = null;
  void import('../render/features/tides').then((m) => (fx = m.createTidesFx(scene, tides, groundHeight)));
  void import('../ui/map/tidesOverlay').then((m) => addMapOverlay(m.drawTidesOverlay, 1));

  const feed = feedOf(hud);
  const itemName = (id: string) => (content.items.has(id) ? content.items.get(id).name : id).toLowerCase();
  const costOf = (cost: readonly { item: string; count: number }[]) => cost.map((c) => `${c.count} ${itemName(c.item)}`).join(' · ');
  const size = (id: number) => tides.list()[id]?.size ?? 0;
  sim.events.on('tides/spotted', (e) => feed(T.feed.spotted(e.size)));
  sim.events.on('tides/near', (e) => {
    feedback(0.25, 0);
    feed(T.feed.near(e.size));
  });
  sim.events.on('tides/wiped', () => feed(T.feed.wiped));
  sim.events.on('tides/turned', (e) => {
    if (e.spotted) feed(T.feed.turned[e.cause] ?? T.feed.turned.glow ?? '');
  });
  sim.events.on('tides/home', (e) => feed(e.what === 'camped' ? T.feed.camped(e.size) : T.feed.struck));
  sim.events.on('tides/lure', (e) => {
    if (e.what === 'set') feed(T.feed.set[e.kind] ?? '');
    else feed(e.kind === 'charge' ? T.feed.refused.charge : e.kind === 'alarm' ? T.feed.refused.alarm : T.feed.refused.other);
  });
  sim.events.on('tides/bridge', (e) => {
    if (e.what === 'blown') {
      const b = tides.bridges().find((x) => x.id === e.id);
      if (b) fx?.blast(b.x, b.z);
      feedback(0.6, 0.25);
      feed(T.feed.blown(cap(e.name)));
    } else if (e.what === 'rebuilt') feed(T.feed.rebuilt(cap(e.name)));
  });
  sim.events.on('tides/lookout', (e) => feed(T.feed.lookout(e.seen)));

  const show = ownPrompt(hud);
  const Tr = sim.c.Transform;
  onFrame((dt) => {
    const x = Tr.x[rook.eid] ?? 0,
      z = Tr.z[rook.eid] ?? 0;
    show(promptFor(tides, rules, x, z, costOf));
    fx?.update(dt, { x, z });
  });
  debugValue('tides.live', () => tides.list().filter((t) => t.size > 0).length);
  debugValue('tides.goal', () => tides.list()[0]?.goal?.kind ?? '');
  debugValue('tides.size', () => size(0));
  debugValue('tides.spotted', () => tides.list().filter((t) => t.size > 0 && t.spotted).length);
  debugValue('tides.lures', () => tides.lures().filter((l) => l.kind !== 'horn').length);
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
type Rules = NonNullable<FeatureContext['content']['balance']['tides']>;

/** What E (or the pack) would do here: a fuse burning, a car to rig, a bridge to rebuild, the lookout, a bridge to blow. */
function promptFor(
  tides: Tides,
  rules: Rules,
  x: number,
  z: number,
  costOf: (c: readonly { item: string; count: number }[]) => string,
): Prompt | null {
  const armed = tides.work.armed();
  if (armed) {
    const b = tides.bridges().find((br) => br.id === armed.bridge);
    if (b && Math.hypot(b.x - x, b.z - z) < 60) return { key: '', text: T.fuse(cap(b.name), armed.left), detail: '' };
  }
  const t = tides.work.near(x, z);
  if (t) {
    const why = tides.work.why(x, z);
    const what = t.kind === 'alarm' ? T.alarm : t.kind === 'rebuild' ? T.rebuild(t.name) : T.lookout(t.name);
    const cost = t.kind === 'alarm' ? rules.lures.alarm.cost : t.kind === 'rebuild' ? rules.rebuild.cost : [];
    if (why === 'busy') return { key: '', text: T.wailing, detail: '' };
    if (why === 'cost') return { key: '', text: T.needs(what, costOf(cost)), detail: '' };
    return { key: 'E', text: what, detail: cost.length ? `hold: ${costOf(cost)}` : 'hold', progress: tides.work.progress() };
  }
  const b = tides.work.chargeable(x, z);
  return b ? { key: '', text: T.charge(b.name), detail: '' } : null;
}
