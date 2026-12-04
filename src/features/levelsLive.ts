import type { FeatureContext } from '../app/featureModule';
import type { Content } from '../content';
import { getBase } from '../sim/base';
import { getInventory } from '../sim/inventory';
import { registerLevels, type BaseLevels, type NeedView } from '../sim/levels';
import { playerOf } from '../sim/player';
import { EN_LEVELS as T } from '../ui/strings/enLevels';
import type * as LevelsRender from '../render/features/levels';
import { feedOf, ownPrompt, type Prompt } from './prompt';

/** Base levels' body (B51): loaded after startup; its save slice waits for it. */
export function installLevels({ sim, content, scene, hud, onFrame, groundHeight, feedback, debugValue }: FeatureContext): void {
  const base = getBase(sim),
    inv = getInventory(sim),
    rook = playerOf(sim);
  if (!base || !inv || !rook) return;
  const lv = registerLevels(sim, content, inv, base, rook);
  if (!lv) return;

  let fx: ReturnType<typeof LevelsRender.createLevelsFx> | null = null;
  void import('../render/features/levels').then((m) => {
    fx = m.createLevelsFx(scene, content, lv, groundHeight);
    sim.events.emit('base/changed', { wall: -1, what: 'loaded' }); // the new pieces have their models now
  });
  // The build area and the wall cap changed: build mode's grid and caps follow.
  sim.events.emit('base/changed', { wall: -1, what: 'loaded' });

  const feed = feedOf(hud);
  sim.events.on('levels/raised', (e) => {
    feedback(0.3, 0);
    feed(T.feed.raised(e.name, e.level));
    for (const line of lv.current().adds) feed(T.feed.adds(line));
    sim.events.emit('base/changed', { wall: -1, what: 'loaded' });
  });
  sim.events.on('levels/refused', (e) => T.feed.refused[e.reason] && feed(T.feed.refused[e.reason]));
  sim.events.on('levels/warning', (e) => feed(T.feed.warning(e.count, e.dir)));

  const show = ownPrompt(hud);
  const Tr = sim.c.Transform;
  onFrame((dt) => {
    show(promptFor(content, lv, Tr.x[rook.eid] ?? 0, Tr.z[rook.eid] ?? 0));
    fx?.update(dt);
  });
  debugValue('levels', () => `${lv.level()}${lv.why() ? ` ${lv.why()}` : ''}`);
}

const nameOf = (content: Content, kind: 'items' | 'structures' | 'tech', id: string): string => {
  const reg = content[kind] as { has(id: string): boolean; get(id: string): { name: string } };
  return reg.has(id) ? reg.get(id).name : id;
};

/** One need on the door's card: ✓ or ✗ and what it is. */
function needText(content: Content, n: NeedView): string {
  const what =
    n.kind === 'tech'
      ? T.need.tech(nameOf(content, 'tech', n.what))
      : n.kind === 'piece'
        ? T.need.piece(nameOf(content, 'structures', n.what), n.have, n.need)
        : n.kind === 'walls'
          ? T.need.walls(T.tiers[n.what] ?? n.what, n.have, n.need)
          : T.need.survivors(n.have, n.need);
  return `${n.met ? '✓' : '✗'} ${what}`;
}

/** What E does at the safehouse door: raise the base (what it asks, ✓ or ✗, and its cost), or why not. */
function promptFor(content: Content, lv: BaseLevels, x: number, z: number): Prompt | null {
  if (!lv.near(x, z)) return null;
  const next = lv.next();
  if (!next) return { key: '', text: T.top(lv.current().name), detail: '' };
  const why = lv.why();
  if (why === 'night') return { key: '', text: T.night, detail: '' };
  const item = (id: string) => nameOf(content, 'items', id).toLowerCase();
  const needs = lv.needs().map((n) => needText(content, n));
  const cost = next.cost.map((c) => `${c.count} ${item(c.item)}`).join(', ');
  const short = next.cost
    .filter((c) => lv.have(c.item) < c.count)
    .map((c) => `${c.count - lv.have(c.item)} ${item(c.item)}`)
    .join(', ');
  const text = [T.raise(next.name, next.level), ...needs, why === 'cost' ? T.short(short) : T.cost(cost)].join(' · ');
  return why === null ? { key: 'E', text, detail: 'hold', progress: lv.holding() ?? 0 } : { key: '', text, detail: '' };
}
