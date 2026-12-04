import type { Content } from '../../content';
import type { Role } from '../../content/schemas/survivors';
import type { BaseHandle } from '../base';
import type { DayPhase } from '../time';

/** What a survivor is doing (the label over their head says it with their role). */
export type Activity = 'work' | 'idle' | 'watch' | 'sleep' | 'rest';

type Who = { role: Role; injured: number };
type Spot = { x: number; z: number };

/** The `n`-th standing piece whose structure matches, or null. */
function pieceWhere(base: BaseHandle, match: (id: string) => boolean, n = 0): Spot | null {
  const W = base.walls;
  for (let i = 0; i < W.exists.length; i++) {
    if (!W.exists[i] || !W.active[i] || !match(W.structure[i]!)) continue;
    if (n-- > 0) continue;
    const b = W.box[i]!;
    return { x: b.x, z: b.z };
  }
  return null;
}

const modelIs =
  (content: Content, ...models: string[]) =>
  (id: string) => {
    const m = content.structures.has(id) ? content.structures.get(id).model : undefined;
    return !!m && models.includes(m);
  };

/** The most damaged wall still standing (the mechanic's work), or null when every wall is whole. */
function damagedWall(base: BaseHandle): Spot | null {
  const W = base.walls;
  let best = -1;
  for (let i = 0; i < W.exists.length; i++)
    if (
      W.exists[i] &&
      W.active[i] &&
      !W.station[i] &&
      W.hp[i]! < W.max[i]! &&
      (best < 0 || W.hp[i]! / W.max[i]! < W.hp[best]! / W.max[best]!)
    )
      best = i;
  return best < 0 ? null : { x: W.box[best]!.x, z: W.box[best]!.z };
}

/** Where a role works by day (null: nothing to do there; they idle near home). */
function workplace(base: BaseHandle, content: Content, role: Role): Spot | null {
  switch (role) {
    case 'mechanic':
      return damagedWall(base);
    case 'cook':
      return pieceWhere(base, modelIs(content, 'kitchen'));
    case 'farmer':
      return pieceWhere(base, (id) => content.structures.has(id) && content.structures.get(id).kind === 'bed');
    case 'fisher':
      return pieceWhere(base, modelIs(content, 'smoker', 'dock'));
    case 'guard':
      return guardPost(base, content);
    case 'medic':
      return pieceWhere(base, modelIs(content, 'med')) ?? { x: base.home.x, z: base.home.z }; // B51: at the med station
    case 'scavenger':
      return { x: base.home.x, z: base.home.z };
  }
}

/** The guard's post: up a watchtower if one stands (B51), else inside the walls toward the weakest one. */
function guardPost(base: BaseHandle, content: Content): Spot {
  const tower = pieceWhere(base, modelIs(content, 'watchtower'));
  if (tower) return tower;
  const w = base.weakest(true);
  const b = w >= 0 ? base.walls.box[w] : undefined;
  if (!b) return { x: base.home.x + 3, z: base.home.z - 3 };
  const dx = b.x - base.home.x,
    dz = b.z - base.home.z;
  const d = Math.hypot(dx, dz) || 1;
  return { x: b.x - (dx / d) * 2.5, z: b.z - (dz / d) * 2.5 };
}

export function activityOf(base: BaseHandle, content: Content, s: Who, _i: number, phase: DayPhase): Activity {
  if (s.injured > 0) return 'rest';
  if (phase === 'night') return s.role === 'guard' ? 'watch' : 'sleep';
  return workplace(base, content, s.role) ? 'work' : 'idle';
}

/** Where a survivor heads now: their workplace by day, their bunk at night (the guard's post), a step apart from the others. */
export function jobSpot(base: BaseHandle, content: Content, s: Who, i: number, phase: DayPhase): Spot {
  const a = activityOf(base, content, s, i, phase);
  const bunk = pieceWhere(base, modelIs(content, 'bunk', 'bunkhouse'), i);
  // Idle about the yard's south half: the safehouse stands in its north-east corner (B51).
  const home = { x: base.home.x + Math.cos(i * 1.7) * 2.2, z: base.home.z + Math.abs(Math.sin(i * 1.7)) * 2.2 };
  const at =
    a === 'sleep' || a === 'rest'
      ? bunk
      : a === 'watch'
        ? guardPost(base, content)
        : a === 'work'
          ? workplace(base, content, s.role)
          : null;
  if (!at) return home;
  return { x: at.x + Math.cos(i * 2.1) * 1.1, z: at.z + Math.sin(i * 2.1) * 1.1 };
}
