import type { FeatureContext } from '../app/featureModule';
import { getBase } from '../sim/base';
import { registerGrid, type Grid } from '../sim/grid';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import { addMapOverlay } from '../ui/map/draw';
import { EN_GRID as G } from '../ui/strings/enGrid';
import type * as GridRender from '../render/features/grid';
import { feedOf, ownPrompt, type Prompt } from './prompt';

/** Seconds between "the fence crackles" lines. */
const SHOCK_QUIET = 8;

/** Rekindle the Grid's body (B46): loaded after startup; its save slice waits for it. */
export function installGrid({ sim, content, scene, hud, quality, onFrame, groundHeight, debugValue }: FeatureContext): void {
  const base = getBase(sim),
    inv = getInventory(sim),
    rook = playerOf(sim);
  const rules = content.balance.grid;
  if (!base || !inv || !rook || !rules) return;
  const grid = registerGrid(sim, content, base, inv, rook);
  if (!grid) return;

  let fx: ReturnType<typeof GridRender.createGridFx> | null = null;
  void import('../render/features/grid').then((m) => (fx = m.createGridFx(scene, grid, rules, groundHeight, quality)));
  void import('../ui/map/gridOverlay').then((m) => addMapOverlay(m.drawGridOverlay, 0));

  const feed = feedOf(hud);
  const itemName = (id: string) => (content.items.has(id) ? content.items.get(id).name : id).toLowerCase();
  const costOf = (kind: 'substation' | 'line') => rules.repair[kind].cost.map((c) => `${c.count} ${itemName(c.item)}`).join(' · ');
  const zoneName = (id: string) => rules.zones.find((z) => z.id === id)?.name ?? id;
  sim.events.on('grid/repaired', (e) => feed(G.feed.repaired(e.name)));
  sim.events.on('grid/zone', (e) => feed(e.lit ? G.feed.lit(e.name) : G.feed.dark(e.name)));
  sim.events.on('grid/outage', (e) => feed(G.feed.outage[e.cause](e.name)));
  sim.events.on('grid/service', (e) => {
    const s = rules.services.find((x) => x.id === e.id);
    if (s && e.got > 0) feed(G.feed.got(e.got, itemName(s.item)));
  });
  let shockAt = -Infinity;
  sim.events.on('grid/shock', () => {
    const now = performance.now() / 1000;
    if (now - shockAt < SHOCK_QUIET) return;
    shockAt = now;
    feed(G.feed.shock);
  });

  const show = ownPrompt(hud);
  const T = sim.c.Transform;
  onFrame((dt) => {
    const x = T.x[rook.eid] ?? 0,
      z = T.z[rook.eid] ?? 0;
    show(promptFor(grid, x, z, costOf, zoneName));
    fx?.update(dt, { x, z });
  });
  debugValue('grid.lit', () =>
    grid
      .zones()
      .filter((zn) => zn.lit)
      .map((zn) => zn.id)
      .join(' '),
  );
  debugValue('grid.up', () => grid.substations().filter((s) => s.up).length + grid.lines().filter((l) => l.up).length);
  debugValue('grid.lamps', () => (grid.lampsOn() ? grid.litLamps().length : 0));
}

/** What holding E here would do: repair a substation or a line (or the parts it needs), or use a service. */
function promptFor(
  grid: Grid,
  x: number,
  z: number,
  costOf: (kind: 'substation' | 'line') => string,
  zoneName: (id: string) => string,
): Prompt | null {
  const t = grid.near(x, z);
  if (!t) return null;
  const why = grid.why(x, z);
  if (t.kind !== 'service') {
    const what = t.kind === 'substation' ? G.repair.substation(t.name) : G.repair.line(t.name);
    if (why === 'cost') return { key: '', text: G.needs(what, costOf(t.kind)), detail: '' };
    return { key: 'E', text: what, detail: `hold: ${costOf(t.kind)}`, progress: grid.progress() };
  }
  const s = G.service[t.service.kind];
  if (why === 'dark') return { key: '', text: G.dark(s.what, zoneName(t.service.zone)), detail: '' };
  if (why === 'empty') return { key: '', text: G.empty(s.what), detail: '' };
  return { key: 'E', text: s.act, detail: G.left(grid.stock(t.id)), progress: grid.progress() };
}
