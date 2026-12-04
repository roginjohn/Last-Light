import type { Content } from '../../content';
import type { SiteDef } from '../../content/schemas/sites';
import { planOf, planToWorld, roomAt, worldToPlan, type Plan } from '../../core/siteLayout';
import { World } from '../../world';

/** A signature site placed on the map (B48): its balance entry, its plan and where its building stands. */
export interface SiteLayout {
  def: SiteDef;
  plan: Plan;
  at: { x: number; z: number; rot: number };
}

/** A site as it stands in this run: what's been searched, opened, barred and killed. */
export interface SiteRun extends SiteLayout {
  used: Set<number>;
  opened: Set<number>;
  barred: Set<number>;
  killed: Set<number>;
  seen: Set<number>;
  done: boolean;
  /** Resident index → its zombie, while the site is awake. */
  members: Map<number, number>;
  /** Door index → the collider shutting it. */
  boxes: Map<number, number>;
}

/** Half the thickness of a locked door or a bar across a doorway (metres). */
const LEAF = 0.16;

/**
 * Every signature site of the played map, in balance order: the `site` props the map's tiles place
 * (kits and tiles alike) matched to their entries. A site without a prop is left out (the content
 * checks catch that).
 */
export function siteLayouts(content: Content): SiteLayout[] {
  const rules = content.balance.sites;
  if (!rules) return [];
  const def = content.maps.get(content.balance.world.map);
  const kits = new Set(def.kits.filter((k) => k.props.some((p) => p.kind === 'site')).map((k) => k.id));
  const world = new World(content);
  const found = new Map<string, SiteLayout['at'] & { plan: Plan }>();
  for (const t of world.map.tiles) {
    if (!kits.has(t.def.kit) && !t.def.props.some((p) => p.kind === 'site')) continue;
    for (const p of world.propsOf(t)) {
      if (p.kind !== 'site' || typeof p.o.site !== 'string') continue;
      const plan = planOf(p.o);
      if (plan) found.set(p.o.site, { x: p.x, z: p.z, rot: p.rot, plan });
    }
  }
  return rules.sites.flatMap((s) => {
    const f = found.get(s.id);
    return f ? [{ def: s, plan: f.plan, at: { x: f.x, z: f.z, rot: f.rot } }] : [];
  });
}

/** A site's plan point in the world. */
export const toWorld = (l: SiteLayout, x: number, z: number) => planToWorld(l.plan, l.at, x, z);

/** The room of a site holding the world point, or −1. */
export const roomOf = (l: SiteLayout, x: number, z: number): number => {
  const p = worldToPlan(l.plan, l.at, x, z);
  return roomAt(l.plan, p.x, p.z);
};

/** The collider that shuts a doorway (a locked door, a bar): a thin box across the gap. */
export function doorBox(l: SiteLayout, i: number): { x: number; z: number; hw: number; hd: number; rot: number } | null {
  const d = l.plan.doors[i];
  if (!d) return null;
  const c = toWorld(l, d.x, d.z);
  return d.axis === 0
    ? { x: c.x, z: c.z, hw: d.w / 2 + 0.05, hd: LEAF, rot: l.at.rot }
    : { x: c.x, z: c.z, hw: LEAF, hd: d.w / 2 + 0.05, rot: l.at.rot };
}

/** Where the debug teleport puts Rook: by a point (toward its room's middle), by door `door:N` (its first room's side), else outside the front door. */
export function debugSpot(l: SiteLayout, point?: string): { x: number; z: number } | null {
  const toward = (x: number, z: number, r: { x0: number; z0: number; x1: number; z1: number } | undefined, by: number) => {
    if (!r) return toWorld(l, x, z);
    const mx = (r.x0 + r.x1) / 2 - x,
      mz = (r.z0 + r.z1) / 2 - z,
      n = Math.hypot(mx, mz) || 1;
    return toWorld(l, x + (mx / n) * by, z + (mz / n) * by);
  };
  const door = point?.startsWith('door:') ? l.plan.doors[Number(point.slice(5))] : undefined;
  if (door) {
    const r = l.plan.rooms[door.a];
    const off = r ? (door.axis === 0 ? Math.sign((r.z0 + r.z1) / 2 - door.z) : Math.sign((r.x0 + r.x1) / 2 - door.x)) * 0.7 : 0;
    return toWorld(l, door.axis === 0 ? door.x : door.x + off, door.axis === 0 ? door.z + off : door.z);
  }
  const p = point ? l.def.points.find((q) => q.id === point) : undefined;
  if (p) return toward(p.x, p.z, l.plan.rooms[roomAt(l.plan, p.x, p.z)], 0.8);
  const front = l.plan.doors.find((d) => d.b === -1);
  if (!front) return null;
  const out =
    front.axis === 0 ? { x: front.x, z: front.z < 1 ? -1.5 : front.z + 1.5 } : { x: front.x < 1 ? -1.5 : front.x + 1.5, z: front.z };
  return toWorld(l, out.x, out.z);
}
