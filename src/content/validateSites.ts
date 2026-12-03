import { planIssues, planOf, roomAt, type Plan } from '../core/siteLayout';
import type { Balance, Item, MapDef, Zombie } from './schemas';
import type { SiteDef } from './schemas/sites';

type Issue = { file: string; where: string; message: string };

/** How Rook can get through a site: the rooms he reaches, the locks he opens, whether he reaches its goal. */
export interface SiteRoute {
  rooms: Set<number>;
  opened: Set<number>;
  goal: boolean;
  /** Rooms in the order they're first reached. */
  order: number[];
}

/**
 * Walks a site as a player could (B48's key-before-lock check): from outside, through open
 * doorways; searching every point he reaches picks up its keys, a switch with its part in hand
 * opens its door, a key opens its lock. Repeats until nothing more opens. Rooms in `avoid` are
 * never entered (to check that a teach room or the safe room comes before a test).
 */
export function siteRoute(plan: Plan, def: SiteDef, avoid: ReadonlySet<number> = new Set()): SiteRoute {
  const held = new Set<string>();
  const opened = new Set<number>();
  const used = new Set<number>();
  const order: number[] = [];
  const rooms = new Set<number>();
  let goal = false;
  const passable = (i: number) => !def.doors[i]?.lock || opened.has(i);
  for (let changed = true; changed;) {
    changed = false;
    // Flood from outside through passable doors.
    for (let grew = true; grew;) {
      grew = false;
      plan.doors.forEach((d, i) => {
        if (!passable(i)) return;
        const inA = d.a === -1 || rooms.has(d.a),
          inB = d.b === -1 || rooms.has(d.b);
        for (const [from, to] of [
          [inA, d.b],
          [inB, d.a],
        ] as const)
          if (from && to >= 0 && !rooms.has(to) && !avoid.has(to)) {
            rooms.add(to);
            order.push(to);
            grew = changed = true;
          }
      });
    }
    def.points.forEach((p, i) => {
      if (used.has(i) || !rooms.has(roomAt(plan, p.x, p.z))) return;
      if (p.kind === 'switch') {
        if (!p.needs || !held.has(p.needs) || p.opens === undefined) return;
        opened.add(p.opens);
      } else for (const g of p.gives) held.add(g.item);
      if (p.kind === 'goal') goal = true;
      used.add(i);
      changed = true;
    });
    plan.doors.forEach((d, i) => {
      const lock = def.doors[i]?.lock;
      if (!lock || opened.has(i) || !('item' in lock) || !held.has(lock.item)) return;
      if ((d.a >= 0 && rooms.has(d.a)) || (d.b >= 0 && rooms.has(d.b))) {
        opened.add(i);
        changed = true;
      }
    });
  }
  return { rooms, opened, goal, order };
}

/** Every `site` prop on a map: its options, from the kits' templates and the tiles' own props. */
function sitePropsOf(map: MapDef): Record<string, unknown>[] {
  return [...map.kits.flatMap((k) => k.props), ...map.tiles.flatMap((t) => t.props)].filter((p) => p.kind === 'site').map((p) => p.o);
}

const MARGIN = 0.4;
const inside = (plan: Plan, x: number, z: number) => {
  const r = plan.rooms[roomAt(plan, x, z)];
  return !!r && x - r.x0 >= MARGIN && r.x1 - x >= MARGIN && z - r.z0 >= MARGIN && r.z1 - z >= MARGIN;
};

/** One site against its plan: names and counts, things inside rooms, keys, switches, the route, teach before test. */
function checkSite(s: SiteDef, plan: Plan, items: ReadonlySet<string>, zombies: ReadonlySet<string>, at: string, issues: Issue[]): void {
  const file = 'balance/sites.json';
  const bad = (where: string, message: string) => issues.push({ file, where: `${at}${where}`, message });
  for (const m of planIssues(plan)) bad('', `plan: ${m}`);
  if (s.rooms.length !== plan.rooms.length) bad('.rooms', `${s.rooms.length} rooms named, the plan has ${plan.rooms.length}`);
  if (s.doors.length !== plan.doors.length) bad('.doors', `${s.doors.length} doors described, the plan has ${plan.doors.length}`);
  if (!plan.doors.some((d) => d.b === -1)) bad('', 'no door to the outside');
  const item = (where: string, id: string) => void (items.has(id) || bad(where, `unknown item "${id}"`));
  const kindOf = (x: number, z: number) => s.rooms[roomAt(plan, x, z)]?.kind;
  s.points.forEach((p, i) => {
    const w = `.points[${i}]`;
    if (!inside(plan, p.x, p.z)) bad(w, `"${p.id}" isn't inside a room`);
    p.gives.forEach((g, j) => item(`${w}.gives[${j}]`, g.item));
    if (p.needs) item(`${w}.needs`, p.needs);
    if (p.kind === 'bed' && kindOf(p.x, p.z) !== 'safe') bad(w, 'a bed belongs in the safe room');
    if (p.kind === 'switch' && (!p.needs || p.opens === undefined)) bad(w, 'a switch needs a part and a door to open');
    const shut = p.opens === undefined ? undefined : s.doors[p.opens]?.lock;
    if (p.kind === 'switch' && p.opens !== undefined && !(shut && 'switch' in shut))
      bad(`${w}.opens`, `door ${p.opens} isn't shut by a switch`);
  });
  if (s.points.filter((p) => p.kind === 'goal').length !== 1) bad('.points', 'a site has exactly one goal');
  s.residents.forEach((r, i) => {
    if (!zombies.has(r.zombie)) bad(`.residents[${i}]`, `unknown zombie "${r.zombie}"`);
    if (!inside(plan, r.x, r.z)) bad(`.residents[${i}]`, "isn't inside a room");
    else if (kindOf(r.x, r.z) === 'safe') bad(`.residents[${i}]`, 'nothing waits in a safe room');
  });
  s.doors.forEach((d, i) => {
    const lock = d.lock;
    if (lock && 'item' in lock) {
      item(`.doors[${i}].lock`, lock.item);
      if (!s.points.some((p) => p.kind === 'search' && p.gives.some((g) => g.item === lock.item)))
        bad(`.doors[${i}].lock`, `no point in the site gives "${lock.item}"`);
    }
    if (lock && 'switch' in lock && !s.points.some((p) => p.kind === 'switch' && p.opens === i))
      bad(`.doors[${i}].lock`, 'no switch opens it');
    const pd = plan.doors[i];
    if (d.bar && pd && s.rooms[pd.a]?.kind !== 'safe' && s.rooms[pd.b]?.kind !== 'safe')
      bad(`.doors[${i}].bar`, 'only a safe room door bars');
  });
  const safe = s.rooms.flatMap((r, i) => (r.kind === 'safe' ? [i] : []));
  if (safe.length === 0) bad('.rooms', 'no safe room');
  for (const i of safe) {
    if (!plan.doors.some((d, j) => (d.a === i || d.b === i) && s.doors[j]?.bar)) bad(`.rooms[${i}]`, "the safe room's door doesn't bar");
    if (!s.points.some((p) => p.kind === 'bed' && roomAt(plan, p.x, p.z) === i)) bad(`.rooms[${i}]`, 'the safe room has no bed');
  }
  // The lock-and-key route: every room and lock reachable, keys before their locks, the goal at the end.
  const route = siteRoute(plan, s);
  s.rooms.forEach((r, i) => void (route.rooms.has(i) || bad(`.rooms[${i}]`, `${r.name} can't be reached (a key behind its own lock?)`)));
  s.doors.forEach((d, i) => void (d.lock && !route.opened.has(i) && bad(`.doors[${i}]`, `${d.name ?? `door ${i}`} never opens`)));
  if (!route.goal) bad('', "the goal can't be reached");
  // Teach before test, and the refuge before both: reachable without walking into a test room.
  const tests = new Set(s.rooms.flatMap((r, i) => (r.kind === 'test' ? [i] : [])));
  const early = siteRoute(plan, s, tests).rooms;
  s.rooms.forEach((r, i) => {
    if (r.kind === 'safe' && !early.has(i)) bad(`.rooms[${i}]`, 'the safe room must be reachable before any test room');
    if (r.kind === 'teach') {
      if (!r.lesson || !zombies.has(r.lesson)) bad(`.rooms[${i}].lesson`, 'a teach room names a known zombie');
      if (!r.hint) bad(`.rooms[${i}].hint`, 'a teach room says what it teaches');
      const here = s.residents.filter((z) => roomAt(plan, z.x, z.z) === i);
      if (here.length !== 1 || here[0]?.zombie !== r.lesson) bad(`.rooms[${i}]`, 'a teach room holds its lesson alone');
    }
    if (r.kind === 'test') {
      const teach = s.rooms.findIndex((t) => t.kind === 'teach' && t.lesson === r.lesson);
      if (teach < 0) bad(`.rooms[${i}]`, `no teach room for "${r.lesson ?? '?'}"`);
      else if (!early.has(teach)) bad(`.rooms[${i}]`, `its teach room (${s.rooms[teach]?.name}) comes after it`);
      if (!s.residents.some((z) => roomAt(plan, z.x, z.z) === i && z.zombie === r.lesson))
        bad(`.rooms[${i}]`, 'a test room holds its lesson');
    }
  });
}

/**
 * Signature sites (B48): each site's plan is a `site` prop on the played map, its rooms and doors
 * match it, and a player can finish it: the lock-and-key route reaches every room and its goal
 * (no key behind its own lock), teach rooms and the safe room come before test rooms.
 */
export function checkSitesBalance(
  s: Balance['sites'] | undefined,
  items: readonly Item[],
  zombies: readonly Zombie[],
  map: MapDef | undefined,
  issues: Issue[],
): void {
  if (!s) return;
  const file = 'balance/sites.json';
  const itemIds = new Set(items.map((i) => i.id));
  const zombieIds = new Set(zombies.map((z) => z.id));
  s.armor.forEach((a, i) => {
    const it = items.find((x) => x.id === a.item);
    if (!it?.equip) issues.push({ file, where: `.armor[${i}]`, message: `"${a.item}" isn't gear Rook wears` });
  });
  s.water.forEach(
    (w, i) => void (itemIds.has(w.item) || issues.push({ file, where: `.water[${i}]`, message: `unknown item "${w.item}"` })),
  );
  if (!map) return;
  const props = sitePropsOf(map);
  s.sites.forEach((site, i) => {
    const at = `.sites[${i}]`;
    const mine = props.filter((o) => o.site === site.id);
    if (mine.length !== 1)
      return void issues.push({ file, where: at, message: `${mine.length} "site" props on the map draw "${site.id}" (one expected)` });
    const plan = mine[0] ? planOf(mine[0]) : null;
    if (!plan) return void issues.push({ file, where: at, message: `the "${site.id}" prop has no plan (w, d, rooms, doors)` });
    checkSite(site, plan, itemIds, zombieIds, at, issues);
  });
  for (const o of props)
    if (!s.sites.some((x) => x.id === o.site))
      issues.push({ file: `maps/${map.id}.json`, where: '', message: `site prop "${String(o.site)}" has no entry in balance/sites.json` });
}
