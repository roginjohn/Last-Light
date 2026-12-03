import * as THREE from 'three';
import { BuildKit } from '../../assets';
import { siteDoor, siteFurniture } from '../../assets/builders/siteFurniture';
import type { Sites } from '../../sim/sites';

/** Sites further than this from Rook aren't drawn (their tile isn't either). */
const RANGE = 110;

/**
 * Signature sites' insides (B48): what stands at each point (desks, cabinets, lockers, a breaker,
 * a console, the safe room's cot), turned to face its room, and what shuts each doorway (a locked
 * steel door, the plant's shutter, the safe room's bar), shown while it's shut. The building itself
 * is a map prop (walls, roof) drawn with its tile. Loads in its own chunk with the sites.
 */
export function createSitesFx(scene: THREE.Scene, sites: Sites, ground: (x: number, z: number) => number) {
  const kit = new BuildKit('sites');
  const root = new THREE.Group();
  root.name = 'sites';
  scene.add(root);
  const shown = sites.list().map((s) => {
    const g = new THREE.Group();
    g.position.set(s.at.x, ground(s.at.x, s.at.z) + 0.12, s.at.z);
    g.rotation.y = s.at.rot;
    root.add(g);
    const cx = (x: number) => x - s.plan.w / 2,
      cz = (z: number) => z - s.plan.d / 2;
    for (const p of s.def.points) {
      const m = siteFurniture(kit, p.model);
      // Back to the nearest wall of its room, front to the room.
      const r = s.plan.rooms.find((q) => p.x > q.x0 && p.x < q.x1 && p.z > q.z0 && p.z < q.z1);
      if (r) {
        const gaps = [
          [p.z - r.z0, 0],
          [r.z1 - p.z, Math.PI],
          [p.x - r.x0, Math.PI / 2],
          [r.x1 - p.x, -Math.PI / 2],
        ] as const;
        m.rotation.y = [...gaps].sort((a, b) => a[0] - b[0])[0]?.[1] ?? 0;
      }
      m.position.set(cx(p.x), 0, cz(p.z));
      g.add(m);
    }
    const leaves = s.plan.doors.map((d, i) => {
      const def = s.def.doors[i];
      const lock = def?.lock;
      if (!lock && !def?.bar) return null;
      const leaf = siteDoor(kit, lock ? ('item' in lock ? 'key' : 'shutter') : 'bar', d.w);
      leaf.position.set(cx(d.x), 0, cz(d.z));
      leaf.rotation.y = d.axis === 0 ? 0 : Math.PI / 2;
      // A bar is on the safe room's side.
      if (!lock) {
        const safe = [d.a, d.b].find((r) => s.def.rooms[r]?.kind === 'safe') ?? d.a;
        const room = s.plan.rooms[safe];
        if (room) {
          const inward = d.axis === 0 ? (room.z0 + room.z1) / 2 > d.z : (room.x0 + room.x1) / 2 > d.x;
          leaf.rotation.y += inward ? 0 : Math.PI;
        }
      }
      g.add(leaf);
      return leaf;
    });
    // The plant's console lights up once it runs.
    const lamp = new THREE.PointLight('#8fe3a0', 0, 9, 2);
    const goal = s.def.points.find((p) => p.kind === 'goal');
    if (goal) lamp.position.set(cx(goal.x), 2, cz(goal.z));
    g.add(lamp);
    return { g, leaves, lamp };
  });
  let seen = -1;

  return {
    update(focus: { x: number; z: number } | null) {
      const list = sites.list();
      list.forEach((s, i) => {
        const sh = shown[i];
        if (sh) sh.g.visible = !!focus && Math.hypot(focus.x - s.at.x, focus.z - s.at.z) < RANGE;
      });
      if (sites.version() === seen) return;
      seen = sites.version();
      list.forEach((s, i) => {
        const sh = shown[i];
        if (!sh) return;
        sh.leaves.forEach((l, d) => {
          if (l) l.visible = sites.shut(i, d);
        });
        sh.lamp.intensity = s.done && s.def.points.some((p) => p.effect === 'water') ? 6 : 0;
      });
    },
  };
}
