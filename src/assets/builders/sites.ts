import * as THREE from 'three';
import { wallRuns, type Plan } from '../../core/siteLayout';
import { at, box, shade, solid, type BuildKit } from '../kit';
import { PALETTE } from '../palette';

export interface SiteOptions {
  wall?: string;
  trim?: string;
}

/** Wall height and thickness of a signature site (B48), metres. */
const H = 3.4;
const T = 0.26;
const LINTEL = 2.3;

/**
 * A signature site's building (B48, GAME_PLAN §4.2): the plan's walls (each room's sides, shared
 * sides once, door gaps cut out) on a concrete floor, lintels over the doorways, windows along the
 * outside, and a flat roof with a parapet in its own group marked `userData.cutaway`, hidden while
 * Rook is inside. Every wall run is a collider, so Rook and zombies only pass through doorways;
 * locked doors and bars are the simulation's (B48 sites), added and removed as they open.
 */
export function siteBuilding(k: BuildKit, x: number, z: number, ry: number, plan: Plan, o: SiteOptions = {}): THREE.Group {
  const { w, d } = plan;
  const wall = o.wall ?? PALETTE.concrete,
    trim = o.trim ?? PALETTE.trim;
  const inner = shade(wall, 0.1);
  const g = new THREE.Group();
  const cx = (lx: number) => lx - w / 2,
    cz = (lz: number) => lz - d / 2;
  const outer = (axis: 0 | 1, at0: number) => (axis === 0 ? at0 < 0.01 || at0 > d - 0.01 : at0 < 0.01 || at0 > w - 0.01);
  g.add(at(k.mesh(box(w + 0.6, 0.12, d + 0.6), PALETTE.concrete2, { roughness: 0.95 }), 0, 0.04, 0));
  g.add(at(k.mesh(box(w - 0.1, 0.03, d - 0.1), shade(PALETTE.concrete2, 0.12), { roughness: 0.9 }), 0, 0.11, 0));
  for (const r of wallRuns(plan)) {
    const len = r.to - r.from;
    if (len < 0.05) continue;
    const mid = (r.from + r.to) / 2;
    const px = r.axis === 0 ? cx(mid) : cx(r.at),
      pz = r.axis === 0 ? cz(r.at) : cz(mid);
    const ext = outer(r.axis, r.at);
    const sx = r.axis === 0 ? len + T : T,
      sz = r.axis === 0 ? T : len + T;
    g.add(at(k.mesh(box(sx, H, sz), ext ? wall : inner, { roughness: 0.95 }), px, H / 2, pz));
    if (ext) {
      g.add(at(k.mesh(box(sx + 0.04, 0.3, sz + 0.04), trim), px, 0.25, pz));
      windows(k, g, r.axis, r.at === 0 ? -1 : 1, cx, cz, r.at, r.from, r.to);
    }
    solid(g, sx / 2, sz / 2, px, pz);
  }
  for (const dr of plan.doors) {
    const sx = dr.axis === 0 ? dr.w : T,
      sz = dr.axis === 0 ? T : dr.w;
    g.add(at(k.mesh(box(sx, H - LINTEL, sz), dr.b === -1 ? wall : inner), cx(dr.x), LINTEL + (H - LINTEL) / 2, cz(dr.z)));
    if (dr.b === -1) {
      // The way in: a trim frame and a step.
      g.add(at(k.mesh(box(sx + 0.3, 0.16, sz + 0.3), trim), cx(dr.x), LINTEL + 0.08, cz(dr.z)));
      g.add(
        at(
          k.mesh(box(dr.axis === 0 ? dr.w + 0.6 : 0.9, 0.12, dr.axis === 0 ? 0.9 : dr.w + 0.6), PALETTE.concrete),
          cx(dr.x),
          0.06,
          cz(dr.z),
        ),
      );
    }
  }
  // The roof, in its own group: hidden while Rook is inside.
  const top = new THREE.Group();
  top.name = 'roof';
  top.add(at(k.mesh(box(w + 0.4, 0.3, d + 0.4), shade(wall, -0.18), { roughness: 1 }), 0, H + 0.15, 0));
  for (const [sx, sz, px, pz] of [
    [w + 0.5, 0.25, 0, -d / 2 - 0.1],
    [w + 0.5, 0.25, 0, d / 2 + 0.1],
    [0.25, d + 0.5, -w / 2 - 0.1, 0],
    [0.25, d + 0.5, w / 2 + 0.1, 0],
  ] as const)
    top.add(at(k.mesh(box(sx, 0.5, sz), trim), px, H + 0.5, pz));
  top.add(at(k.mesh(box(1.6, 0.9, 1.1), PALETTE.steel, { metalness: 0.4 }), w * 0.22, H + 0.75, -d * 0.18));
  top.userData.cutaway = { hw: w / 2, hd: d / 2 };
  g.add(top);
  g.userData.noGrass = { hw: w / 2 + 0.5, hd: d / 2 + 0.5 };
  return at(g, x, 0, z, ry);
}

/** Windows along an outside wall run, every 3 m where the run leaves room for one. */
function windows(
  k: BuildKit,
  g: THREE.Group,
  axis: 0 | 1,
  side: -1 | 1,
  cx: (n: number) => number,
  cz: (n: number) => number,
  at0: number,
  from: number,
  to: number,
): void {
  const n = Math.floor((to - from - 0.8) / 3);
  if (n < 1) return;
  const step = (to - from) / (n + 1);
  for (let i = 1; i <= n; i++) {
    const s = from + step * i;
    const off = (T / 2 + 0.02) * side;
    const px = axis === 0 ? cx(s) : cx(at0) + off,
      pz = axis === 0 ? cz(at0) + off : cz(s);
    g.add(
      at(
        k.mesh(box(axis === 0 ? 1.2 : 0.05, 0.9, axis === 0 ? 0.05 : 1.2), PALETTE.glass, { roughness: 0.25, metalness: 0.3 }),
        px,
        1.8,
        pz,
      ),
    );
  }
}
