import type { FeatureModule } from '../app/featureModule';
import { createBuildVisuals } from '../render/features/build';
import { getBase, wallBox } from '../sim/base';
import { registerBuilding, type Piece } from '../sim/base/build';
import { levelOf } from '../sim/base/levelHook';
import { getInventory } from '../sim/inventory';
import type { Simulation } from '../sim/simulation';
import { getClock } from '../sim/time';
import { EN } from '../ui/strings/en';
import { byTier } from './views/shared';
import type * as BuildViews from './views/buildView';

const B = EN.build;

/** Build mode's state between frames: what's selected, where the ghost is, the last piece placed (for chaining). */
interface Controller {
  open: boolean;
  selected: string;
  rot: 0 | 1;
  piece: Piece | null;
  last: Piece | null;
  target: number;
}
const controllers = new WeakMap<
  Simulation,
  { c: Controller; act: (a: 'place' | 'rotate' | 'upgrade' | 'demolish') => void; aim: (x: number, z: number, chain: boolean) => void }
>();

/** The ghost's grid cell for a ground point: whole metres. Chained, it continues from the last piece's nearer end. */
function cellFor(c: Controller, x: number, z: number, chain: boolean, half: number): Piece {
  const l = c.last;
  if (!chain || !l) return { structure: c.selected, x: Math.round(x), z: Math.round(z), rot: c.rot };
  const ends: [number, number][] =
    l.rot === 0
      ? [
          [l.x - half, l.z],
          [l.x + half, l.z],
        ]
      : [
          [l.x, l.z - half],
          [l.x, l.z + half],
        ];
  const [ex, ez] = ends.reduce((a, e) => (Math.hypot(e[0] - x, e[1] - z) < Math.hypot(a[0] - x, a[1] - z) ? e : a));
  const dx = x - ex,
    dz = z - ez;
  return Math.abs(dx) >= Math.abs(dz)
    ? { structure: c.selected, x: ex + Math.sign(dx || 1) * half, z: ez, rot: 0 }
    : { structure: c.selected, x: ex, z: ez + Math.sign(dz || 1) * half, rot: 1 };
}

/**
 * Build mode (B17, GAME_PLAN §8.1, mockups 07 and 40): B (or the HUD's Build button) opens it at
 * home. A ghost piece follows the cursor (or the finger dragging it) on the 1 m grid, green where it
 * fits and red with the reason where it doesn't. Click or ✓ places, R or ↻ rotates, Shift chains
 * from the last piece; X demolishes and U upgrades the wall under the ghost. Dusk slows while it's
 * open. Every action is a sim command; the sim checks it again before paying.
 */
export const build: FeatureModule = {
  id: 'build',
  description:
    'Build mode (B17): walls and gates on a 1 m grid in four tiers (wood, scrap, concrete, reinforced), placement checks and maze safety, upgrade and demolish (50% refund), defense rating and weakest wall; dusk slows while building.',
  defaultEnabled: true,
  install({ sim, content, scene, hud, onFrame, groundHeight, debugValue }) {
    const base = getBase(sim),
      inv = getInventory(sim);
    if (!base || !inv) return;
    const b = registerBuilding(sim, content, base, inv);
    let views: typeof BuildViews | null = null;
    void import('./views/buildView').then((m) => (views = m));
    const half = content.balance.build.segment / 2;
    const thick = content.balance.base.wallThickness;
    const c: Controller = { open: false, selected: byTier(content)[0]?.id ?? '', rot: 0, piece: null, last: null, target: -1 };
    let last = '';
    const feed = (text: string) => {
      last = text;
      hud.pushFeed(text, '', performance.now() / 1000);
    };

    const act = (a: 'place' | 'rotate' | 'upgrade' | 'demolish') => {
      if (!c.open) return;
      if (a === 'rotate') {
        c.rot = c.rot === 0 ? 1 : 0;
        if (c.piece) c.piece = { ...c.piece, rot: c.rot };
      } else if (a === 'place' && c.piece) {
        sim.commands.push('build/place', c.piece);
        c.last = c.piece;
      } else if (a === 'upgrade' && c.target >= 0) sim.commands.push('build/upgrade', { wall: c.target });
      else if (a === 'demolish' && c.target >= 0) sim.commands.push('build/demolish', { wall: c.target });
    };
    const aim = (x: number, z: number, chain: boolean) => {
      c.piece = cellFor(c, x, z, chain, half);
      c.target = base.wallAt(x, z, 0.6);
    };
    controllers.set(sim, { c, act, aim });
    const setOpen = (open: boolean) => {
      c.open = open;
      sim.commands.push('build/mode', { open });
      if (!open) [c.piece, c.target] = [null, -1];
    };
    hud.actions.build = {
      available: () => true,
      toggle: () => setOpen(!c.open),
      select: (id) => {
        c.selected = id;
        if (c.piece) c.piece = { ...c.piece, structure: id };
      },
      rotate: () => act('rotate'),
      place: () => act('place'),
      upgrade: () => act('upgrade'),
      demolish: () => act('demolish'),
    };

    sim.events.on('build/refused', (e) => feed(B.reasons[e.reason] ?? e.reason));
    sim.events.on('build/refund', (e) =>
      feed(B.feed.demolished(e.items.map((r) => `${r.count} ${content.items.get(r.item).name.toLowerCase()}`).join(', ') || '—')),
    );
    sim.events.on('build/relocated', (e) => feed(B.feed.relocated(e.moved, e.stashed)));
    sim.events.on('base/changed', (e) => {
      const id = base.walls.structure[e.wall];
      const name = id ? content.structures.get(id).name : '';
      if (e.what === 'built') feed(B.feed.built(name));
      if (e.what === 'upgraded') feed(B.feed.upgraded(name));
    });

    const visuals = createBuildVisuals(scene, groundHeight);
    const box = (i: number) => (i >= 0 && base.walls.exists[i] ? (base.walls.box[i] ?? null) : null);
    onFrame(() => {
      // Build mode closes at nightfall: night is for holding the walls.
      if (c.open && getClock(sim)?.phase() === 'night') setOpen(false);
      const speed = getClock(sim)?.speed() ?? 1;
      hud.set(hud.build, c.open && views ? views.view(sim, content, base, b, c, speed) : null);
      const p = c.piece;
      visuals.update({
        open: c.open,
        ghost:
          p && content.structures.has(p.structure)
            ? { box: wallBox(p.x, p.z, p.rot, half * 2, content.structures.get(p.structure).depth ?? thick), ok: b.check(p) === null }
            : null,
        target: box(c.target),
        weakest: box(base.weakest()),
        area: { x: base.home.x, z: base.home.z, radius: levelOf(sim)?.radius() ?? content.balance.build.radius },
      });
    });
    debugValue('build.open', () => c.open);
    debugValue('build.last', () => last); // the last build message (the feed line fades)
    debugValue('build.rating', () => base.rating());
    debugValue('build.target', () => (c.target >= 0 ? (base.walls.structure[c.target] ?? '') : 'none'));
    debugValue('build.walls', () => base.count());
    debugValue('build.ghost', () =>
      c.piece ? `${c.piece.structure} ${c.piece.x},${c.piece.z} r${c.piece.rot} ${b.check(c.piece) ?? 'ok'}` : 'none',
    );
  },
  onInput(input, sim) {
    const k = controllers.get(sim);
    const i = input.build;
    if (!k || !k.c.open || !i) return;
    if (i.cursor) k.aim(i.cursor.x, i.cursor.z, i.chain);
    if (i.rotate) k.act('rotate');
    if (i.place) k.act('place');
    if (i.upgrade) k.act('upgrade');
    if (i.demolish) k.act('demolish');
  },
};
