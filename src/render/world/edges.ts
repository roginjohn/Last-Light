import * as THREE from 'three';
import { BuildKit, car, PALETTE, sandbags, woodFence } from '../../assets';
import { edgePlan, sidePoint, type EdgeRun, type Side } from '../../world/edges';
import type { WorldMap } from '../../world';
import { bakeStatic } from '../staticBatch';

/** Metres outside the edge the barrier stands, inside the invisible wall (`boundaryWalls`, 0–2 m out). */
const OUT = 0.9;

/** The turn that lays local x along a side. */
const ALONG: Record<Side, number> = { n: 0, s: 0, w: -Math.PI / 2, e: -Math.PI / 2 };

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0: number, r1: number, h: number, n = 6) => new THREE.CylinderGeometry(r0, r1, h, n);

/**
 * The map's edge as you see it (B64): roadblocks where roads leave, fallen trees in the woods, farm
 * fences on open ground, quarantine hoarding in town and a buoy line on the sea, from `edgePlan`.
 * Loaded just after startup and baked a tile's length at a time, like the backdrop's tree line.
 */
export function buildEdges(map: WorldMap, seed: string): THREE.Group {
  const k = new BuildKit(`${seed}/edges`);
  const chunks = new Map<string, THREE.Group>();
  const size = map.def.tileSize;
  for (const run of edgePlan(map)) {
    // Places `o` (built along local x, with +z pointing out) `d` metres along the side, `out` metres past the edge.
    const put = (o: THREE.Object3D, d: number, out: number, yaw = 0, y?: number): void => {
      const p = sidePoint(map, run.side, d, -out);
      const inside = sidePoint(map, run.side, d, 1);
      o.position.set(p.x, y ?? Math.max(0, map.height(inside.x, inside.z)), p.z);
      // Turned so local +z points out of the map (the frame's own turn points it in on n and e).
      const flip = run.side === 'n' || run.side === 'e' ? Math.PI : 0;
      o.rotation.set(0, ALONG[run.side] + flip + yaw, 0);
      const key = `${run.side}${Math.floor(d / size)}`;
      let c = chunks.get(key);
      if (!c) chunks.set(key, (c = new THREE.Group()));
      c.add(o);
    };
    BUILDERS[run.style](k, run, put, map);
  }
  const out = new THREE.Group();
  out.name = 'edges';
  for (const c of chunks.values()) out.add(bakeStatic(c, { coarse: true }));
  return out;
}

type Put = (o: THREE.Object3D, d: number, out: number, yaw?: number, y?: number) => void;

const BUILDERS: Record<EdgeRun['style'], (k: BuildKit, run: EdgeRun, put: Put, map: WorldMap) => void> = {
  roadblock,
  trees: fallenTrees,
  fence: farmFence,
  quarantine,
  buoys,
};

/** A part built along local x, lifted to sit at `y` and placed at `x` along the run (local z out). */
function part(m: THREE.Object3D, x: number, y: number, z = 0, ry = 0, rz = 0): THREE.Object3D {
  m.position.set(x, y, z);
  m.rotation.set(0, ry, rz);
  return m;
}

/** Concrete barriers across the road, a car slewed behind them, sandbags and a closed sign. */
function roadblock(k: BuildKit, run: EdgeRun, put: Put): void {
  const len = run.to - run.from;
  const g = new THREE.Group();
  for (let x = -len / 2 + 1; x < len / 2; x += 2.05) {
    const j = new THREE.Group();
    j.add(part(k.mesh(box(2, 0.45, 0.62), PALETTE.concrete), 0, 0.225));
    j.add(part(k.mesh(box(2, 0.42, 0.26), PALETTE.concrete2), 0, 0.66));
    j.add(part(k.mesh(box(2.01, 0.12, 0.27), k.pick(['#C8452F', '#E9E3D3'])), 0, 0.82));
    g.add(part(j, x, 0, k.rr(-0.15, 0.15), k.rr(-0.06, 0.06)));
  }
  // A "road closed" board on legs, facing in.
  const sign = new THREE.Group();
  for (const sx of [-0.8, 0.8]) sign.add(part(k.mesh(box(0.08, 1.4, 0.08), PALETTE.woodD), sx, 0.7));
  for (let i = 0; i < 4; i++)
    sign.add(part(k.mesh(box(0.45, 0.32, 0.04), i % 2 ? '#F3EEE2' : PALETTE.orange), -0.675 + i * 0.45, 1.2, -0.06));
  g.add(part(sign, k.rr(-1, 1), 0, -0.9));
  put(g, (run.from + run.to) / 2, OUT);
  put(
    car(k, 0, 0, 0, k.pick(['#7C8B95', '#8E5B4A', '#5D6B56']), { rust: true }),
    (run.from + run.to) / 2 + k.rr(-1, 1),
    OUT + 3.5,
    k.rr(-0.4, 0.4),
  );
  put(sandbags(k, 0, 0, 2.2), run.from - 0.6, OUT + 0.3, 0.3);
  put(sandbags(k, 0, 0, 2.2), run.to + 0.6, OUT + 0.3, -0.3);
}

/** Deadfall: pines down along the edge, piled two high, root plates up, with stumps between. */
function fallenTrees(k: BuildKit, run: EdgeRun, put: Put): void {
  for (let d = run.from + k.rr(0, 3); d < run.to; d += k.rr(4.5, 7)) {
    const g = new THREE.Group();
    const n = k.rr(0, 1) < 0.6 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const len = k.rr(7, 11),
        r = k.rr(0.22, 0.36);
      const t = new THREE.Group();
      t.add(part(k.mesh(cyl(r * 0.7, r, len, 7), PALETTE.bark), 0, 0, 0, 0, Math.PI / 2));
      // The root plate at the thick end, stood on edge.
      t.add(part(k.mesh(k.jitter(cyl(r * 3, r * 3.4, 0.35, 8), 0.12), '#5B4A3A'), -len / 2, r * 1.6, 0, 0, Math.PI / 2));
      // Dead needles at the top end.
      for (let c = 0; c < 2; c++)
        t.add(
          part(
            k.mesh(k.jitter(new THREE.ConeGeometry(1.1 - c * 0.3, 2, 6), 0.15), '#6E6A3E'),
            len / 2 - 0.6 - c * 1.2,
            0.2,
            0,
            0,
            -Math.PI / 2,
          ),
        );
      g.add(part(t, k.rr(-1, 1), r + i * (r * 1.7), k.rr(-0.4, 0.4) + i * 0.2, k.rr(-0.35, 0.35) + (i ? 0.25 : 0)));
    }
    put(g, d, OUT + k.rr(0, 0.8), k.pick([0, Math.PI]));
    if (k.rr(0, 1) < 0.35) {
      const stump = k.mesh(cyl(0.3, 0.38, k.rr(0.6, 1.4)), PALETTE.bark);
      put(new THREE.Group().add(part(stump, 0, 0.5)), d + k.rr(2, 3), OUT + k.rr(0.6, 1.4));
    }
  }
}

/** A farm boundary: a picket fence, here and there broken, with a strand of wire above. */
function farmFence(k: BuildKit, run: EdgeRun, put: Put): void {
  for (let d = run.from; d < run.to; d += 10) {
    const len = Math.min(10, run.to - d);
    if (len < 1) break;
    const g = woodFence(k, 0, 0, len, 0, k.rr(0, 1) < 0.3);
    g.add(part(k.mesh(box(len, 0.03, 0.03), PALETTE.steel), 0, 1.45));
    put(g, d + len / 2, OUT);
  }
}

/** Quarantine hoarding: steel panels on posts with wire along the top, a sign now and then, blocks at the foot. */
function quarantine(k: BuildKit, run: EdgeRun, put: Put): void {
  let n = 0;
  for (let d = run.from; d < run.to; d += 3, n++) {
    const len = Math.min(3, run.to - d);
    if (len < 0.5) break;
    const g = new THREE.Group();
    g.add(part(k.mesh(cyl(0.06, 0.06, 2.9), PALETTE.steel, { metalness: 0.4 }), -len / 2, 1.45));
    if (k.rr(0, 1) > 0.06)
      g.add(part(k.mesh(box(len - 0.06, 2.3, 0.05), k.pick(['#6F7A6B', '#66705F', '#7A8273'])), 0, 1.25, 0, 0, k.rr(-0.02, 0.02)));
    for (const y of [2.55, 2.75]) g.add(part(k.mesh(box(len, 0.025, 0.025), '#3A3A3A'), 0, y, 0.12));
    if (n % 8 === 3) {
      g.add(part(k.mesh(box(1.1, 0.75, 0.04), '#E3B23C'), 0, 1.6, -0.05));
      g.add(part(k.mesh(box(1.1, 0.16, 0.045), '#222222'), 0, 1.6, -0.05));
    }
    if (n % 5 === 0) g.add(part(k.mesh(box(1.6, 0.6, 0.6), PALETTE.concrete), 0, 0.3, -0.4));
    put(g, d + len / 2, OUT);
  }
}

/** A buoy line on the water: floats every few metres, roped together. */
function buoys(k: BuildKit, run: EdgeRun, put: Put, map: WorldMap): void {
  const step = 7;
  for (let d = run.from + step / 2; d < run.to; d += step) {
    const inside = sidePoint(map, run.side, d, 4);
    const level = map.water.bodyAt(inside.x, inside.z)?.level ?? 0;
    const g = new THREE.Group();
    const big = Math.round(d / step) % 8 === 0;
    const s = big ? 1.6 : 1;
    g.add(part(k.mesh(cyl(0.32 * s, 0.38 * s, 0.8 * s, 8), '#E0662F', { metalness: 0.1 }), 0, 0.15 * s));
    g.add(part(k.mesh(cyl(0.33 * s, 0.33 * s, 0.18 * s, 8), '#F3EEE2'), 0, 0.35 * s));
    g.add(part(k.mesh(new THREE.ConeGeometry(0.26 * s, 0.5 * s, 8), '#E0662F'), 0, 0.8 * s));
    if (big) g.add(part(k.mesh(cyl(0.05, 0.05, 1.4), PALETTE.steel), 0, 1.8));
    g.add(part(k.mesh(box(step, 0.06, 0.06), '#D9C9A3'), 0, 0.05)); // the rope, half to each neighbour
    put(g, d, OUT + 0.6, 0, level - 0.1);
  }
}
