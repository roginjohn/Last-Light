import type { FeatureContext } from '../app/featureModule';
import { getBase } from '../sim/base';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import { registerSites, type Sites } from '../sim/sites';
import { EN_SITES as T } from '../ui/strings/enSites';
import type * as SitesRender from '../render/features/sites';
import { feedOf, ownPrompt, type Prompt } from './prompt';

/** Signature sites' body (B48): loaded after startup; its save slice waits for it. */
export function installSites({ sim, content, scene, hud, onFrame, groundHeight, feedback, debugValue, featureOn }: FeatureContext): void {
  const base = getBase(sim),
    inv = getInventory(sim),
    rook = playerOf(sim);
  if (!base || !inv || !rook || !content.balance.sites) return;
  // Residents only where zombies are in play (not with `?flags=-zombies`).
  const sites = registerSites(sim, content, inv, rook, base, { residents: featureOn('zombies') });
  if (!sites) return;

  let fx: ReturnType<typeof SitesRender.createSitesFx> | null = null;
  void import('../render/features/sites').then((m) => (fx = m.createSitesFx(scene, sites, groundHeight)));

  const feed = feedOf(hud);
  const itemName = (id: string) => (content.items.has(id) ? content.items.get(id).name : id).toLowerCase();
  sim.events.on('sites/entered', (e) => feed(T.feed.entered(e.name)));
  sim.events.on('sites/hint', (e) => feed(e.hint));
  sim.events.on('sites/searched', (e) => {
    if (e.note) feed(e.note);
    if (e.items.length)
      feed(T.feed.found(e.items.map((g) => (g.count > 1 ? `${g.count} × ${itemName(g.item)}` : itemName(g.item))).join(', ')));
    else if (!e.note) feed(T.feed.nothing);
  });
  sim.events.on('sites/unlocked', (e) => {
    feedback(0.15, 0);
    feed(e.by === 'switch' ? T.feed.powered(e.door) : T.feed.unlocked(e.door));
  });
  sim.events.on('sites/barred', (e) => feed(e.barred ? T.feed.barred(e.door) : T.feed.unbarred(e.door)));
  sim.events.on('sites/slept', () => feed(T.feed.slept));
  sim.events.on('sites/cleared', (e) => {
    feedback(0.3, 0);
    feed(T.feed.cleared(e.name));
    feed(e.effect === 'water' ? T.feed.water : T.feed.vest);
  });
  sim.events.on('sites/water', (e) => feed(T.feed.delivered(e.count)));

  const show = ownPrompt(hud);
  const Tr = sim.c.Transform;
  onFrame(() => {
    const x = Tr.x[rook.eid] ?? 0,
      z = Tr.z[rook.eid] ?? 0;
    show(promptFor(sites, x, z, itemName));
    fx?.update({ x, z });
  });
  const of = (id: string) => sites.list().find((s) => s.def.id === id);
  for (const s of sites.list()) {
    const id = s.def.id;
    debugValue(`sites.${id}.used`, () => of(id)?.used.size ?? 0);
    debugValue(`sites.${id}.opened`, () => of(id)?.opened.size ?? 0);
    debugValue(`sites.${id}.done`, () => of(id)?.done ?? false);
  }
  debugValue('sites.room', () => {
    const at = sites.inside(Tr.x[rook.eid] ?? 0, Tr.z[rook.eid] ?? 0);
    return at ? (sites.list()[at.site]?.def.rooms[at.room]?.name ?? '') : '';
  });
}

/** What E does here in a site: search, fit the fuse, the goal, the cot, a lock, the bar; or why not yet. */
function promptFor(sites: Sites, x: number, z: number, itemName: (id: string) => string): Prompt | null {
  const t = sites.near(x, z);
  if (!t) return null;
  const s = sites.list()[t.site];
  if (!s) return null;
  const why = sites.why(t);
  if (t.kind === 'point') {
    const p = s.def.points[t.i];
    if (!p) return null;
    const name = p.name.toLowerCase();
    if (why === 'part') return { key: '', text: T.why.part(name, itemName(p.needs ?? '')), detail: '' };
    if (why === 'day') return { key: '', text: T.why.day, detail: '' };
    const text =
      p.kind === 'bed'
        ? T.bed
        : p.kind === 'switch'
          ? T.switch(name)
          : p.kind === 'goal'
            ? T.goal(p.name, p.effect === 'water')
            : T.search(name);
    return { key: 'E', text, detail: 'hold', progress: sites.progress() };
  }
  const d = s.def.doors[t.i];
  const door = d?.name ?? 'the door';
  if (t.kind === 'bar')
    return { key: 'E', text: s.barred.has(t.i) ? T.unbar(door) : T.bar(door), detail: 'hold', progress: sites.progress() };
  const lock = d?.lock;
  const key = lock && 'item' in lock ? itemName(lock.item) : '';
  if (why === 'key') return { key: '', text: T.why.key(door, key), detail: '' };
  if (why === 'power') return { key: '', text: T.why.power(door), detail: '' };
  return { key: 'E', text: T.unlock(door, key), detail: 'hold', progress: sites.progress() };
}
