import type { Content } from '../../content';
import type { BaseHandle } from '../../sim/base';
import type { Building, Piece, Refusal } from '../../sim/base/build';
import { levelOf } from '../../sim/base/levelHook';
import { journalOf } from '../../sim/journal/hook';
import { getNight } from '../../sim/director';
import type { Simulation } from '../../sim/simulation';
import type { BuildView, CostView } from '../../ui/build/types';
import { EN } from '../../ui/strings/en';
import { byTier } from './shared';
import { textOf } from '../../content/text';

/**
 * Build mode's view (B17), built from the sim each frame while it's open. A chunk of its own, loaded
 * just after startup (the startup budget, B20).
 */
const B = EN.build;

/** What the view needs of build mode's controller. */
interface Ghost {
  selected: string;
  rot: 0 | 1;
  piece: Piece | null;
  target: number;
}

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

/** The base level and the walls and gates standing near home against its cap (B51). */
function levelView(sim: Simulation, content: Content, base: BaseHandle): BuildView['level'] {
  const lv = levelOf(sim);
  const def = content.balance.levels?.levels[(lv?.level() ?? 1) - 1];
  if (!lv || !def) return null;
  const W = base.walls;
  const walls = W.box.filter((b, i) => {
    const id = W.structure[i] ?? '';
    const kind = content.structures.has(id) ? content.structures.get(id).kind : '';
    return W.exists[i] && (kind === 'wall' || kind === 'gate') && Math.hypot(b.x - base.home.x, b.z - base.home.z) <= lv.radius() + 1;
  }).length;
  return { n: lv.level(), name: def.name, walls, cap: lv.walls() };
}

export function view(sim: Simulation, content: Content, base: BaseHandle, b: Building, c: Ghost, speed: number): BuildView {
  const W = base.walls;
  const why = (r: Refusal | null) => (r ? (B.reasons[r] ?? r) : null);
  const items = [...new Set(content.structures.all.flatMap((s) => s.cost.map((k) => k.item)))];
  const weak = base.weakest();
  const check = c.piece ? b.check(c.piece) : null;
  return {
    tonight: tonight(sim),
    // A journal set's decor (B53) shows once its set is complete.
    pieces: byTier(content)
      .filter((s) => !s.set || journalOf(sim)?.complete(s.set))
      .map((s) => ({
        id: s.id,
        name: s.name,
        kind: s.kind,
        ...(s.tab ? { tab: s.tab } : {}),
        tier: s.tier,
        hp: s.hp,
        description: textOf('structures', s.id),
        cost: costView(content, b, s.cost),
        affordable: s.cost.every((k) => b.have(k.item) >= k.count),
      })),
    selected: c.selected,
    rot: c.rot,
    ghost: c.piece ? { ok: check === null, reason: why(check) } : null,
    target: targetView(content, base, b, c.target),
    rating: base.rating(),
    level: levelView(sim, content, base),
    weakest: weak >= 0 ? { side: B.side[sideOf(base, weak)] ?? '', pct: Math.round((hpOf(W, weak) / (W.max[weak] ?? 1)) * 100) } : null,
    materials: items.map((item) => ({ item, name: content.items.get(item).name, count: b.have(item) })),
    speed,
  };
}
