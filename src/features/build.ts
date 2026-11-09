import type { FeatureModule } from '../app/featureModule';
import type { Content } from '../content';
import { createBuildVisuals } from '../render/features/build';
import { getBase, wallBox, type BaseHandle } from '../sim/base';
import { registerBuilding, type Building, type Piece, type Refusal } from '../sim/base/build';
import { getInventory } from '../sim/inventory';
import type { Simulation } from '../sim/simulation';
import { getNight } from '../sim/director';
import { getClock } from '../sim/time';
import type { BuildView, CostView } from '../ui/build/types';
import { EN } from '../ui/strings/en';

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

const KIND_ORDER = { wall: 0, gate: 1, station: 2 } as const;
/** Structures in carousel order: walls, gates, then stations, each by tier. */
const byTier = (content: Content) => [...content.structures.all].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.tier - b.tier);

const costView = (content: Content, b: Building, cost: readonly { item: string; count: number }[]): CostView[] =>
  cost.map((k) => ({ item: k.item, name: content.items.get(k.item).name, need: k.count, have: b.have(k.item) }));

/** Which side of home a wall is on (north is −z). */
function sideOf(base: BaseHandle, i: number): string {
  const w = base.walls.box[i];
  const dx = (w?.x ?? 0) - base.home.x,
    dz = (w?.z ?? 0) - base.home.z;
  return Math.abs(dx) >= Math.abs(dz) ? (dx >= 0 ? 'east' : 'west') : dz >= 0 ? 'south' : 'north';
}

/** Current HP of wall i (a breach counts as 0). */
const hpOf = (W: BaseHandle['walls'], i: number) => (W.active[i] ? (W.hp[i] ?? 0) : 0);

function targetView(content: Content, base: BaseHandle, b: Building, t: number): BuildView['target'] {
  const W = base.walls;
  const id = W.structure[t];
  if (t < 0 || !id) return null;
  const why = (r: Refusal | null) => (r ? (B.reasons[r] ?? r) : null);
  const s = content.structures.get(id);
  const next = s.next ? content.structures.get(s.next) : null;
  return {
    name: s.name,
    hp: Math.round(hpOf(W, t)),
    max: W.max[t] ?? s.hp,
    upgrade: next ? { name: next.name, cost: costView(content, b, next.cost), reason: why(b.checkUpgrade(t)) } : null,
    refund: b.refundOf(s).map((r) => ({ name: content.items.get(r.item).name, count: r.count })),
    demolish: why(b.checkDemolish(t)),
  };
}

/** Tonight's forecast in one line: "Night 3 · 31 zombies · 3 waves" (B19). */
function tonight(sim: Simulation): string | null {
  const plan = getNight(sim)?.plan();
  if (!plan) return null;
  const n = plan.waves.reduce((t, w) => t + w.spawns.reduce((m, s) => m + s.count, 0), 0);
  return [`Night ${plan.night}`, plan.big ? EN.night.big : '', EN.night.total(n), EN.night.waves(plan.waves.length)]
    .filter(Boolean)
    .join(' · ');
}

function view(sim: Simulation, content: Content, base: BaseHandle, b: Building, c: Controller, speed: number): BuildView {
  const W = base.walls;
  const why = (r: Refusal | null) => (r ? (B.reasons[r] ?? r) : null);
  const items = [...new Set(content.structures.all.flatMap((s) => s.cost.map((k) => k.item)))];
  const weak = base.weakest();
  const check = c.piece ? b.check(c.piece) : null;
  return {
    tonight: tonight(sim),
    pieces: byTier(content).map((s) => ({
      id: s.id,
      name: s.name,
      kind: s.kind,
      tier: s.tier,
      hp: s.hp,
      description: s.description,
      cost: costView(content, b, s.cost),
      affordable: s.cost.every((k) => b.have(k.item) >= k.count),
    })),
    selected: c.selected,
    rot: c.rot,
    ghost: c.piece ? { ok: check === null, reason: why(check) } : null,
    target: targetView(content, base, b, c.target),
    rating: base.rating(),
    weakest: weak >= 0 ? { side: B.side[sideOf(base, weak)] ?? '', pct: Math.round((hpOf(W, weak) / (W.max[weak] ?? 1)) * 100) } : null,
    materials: items.map((item) => ({ item, name: content.items.get(item).name, count: b.have(item) })),
    speed,
  };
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
      hud.set(hud.build, c.open ? view(sim, content, base, b, c, speed) : null);
      const p = c.piece;
      visuals.update({
        open: c.open,
        ghost:
          p && content.structures.has(p.structure)
            ? { box: wallBox(p.x, p.z, p.rot, half * 2, content.structures.get(p.structure).depth ?? thick), ok: b.check(p) === null }
            : null,
        target: box(c.target),
        weakest: box(base.weakest()),
        area: { x: base.home.x, z: base.home.z, radius: content.balance.build.radius },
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
