import * as THREE from 'three';
import { BuildKit, box } from '../../assets/kit';
import { PALETTE as P } from '../../assets/palette';
import type { Simulation } from '../../sim/simulation';
import { CABLE, type Ziplines } from '../../sim/ziplines';
import { bakeStatic } from '../staticBatch';

/**
 * Ziplines on screen (B52): a steel post at each end, the cable sagging between them, and the trolley
 * Rook hangs from while he rides. Loads in its own chunk with the ziplines.
 */
export function createZiplineFx(scene: THREE.Scene, lines: Ziplines, rook: number, sim: Simulation): { update(): void } {
  const k = new BuildKit('ziplines');
  const g = new THREE.Group();
  g.name = 'ziplines';
  for (const l of lines.lines) {
    for (const [x, y, z] of [
      [l.ax, l.ay, l.az],
      [l.bx, l.by, l.bz],
    ] as const) {
      const post = k.mesh(box(0.16, CABLE + 0.4, 0.16), P.rust);
      post.position.set(x, y + (CABLE + 0.4) / 2, z);
      g.add(post);
      const arm = k.mesh(box(0.6, 0.1, 0.1), P.rust);
      arm.position.set(x, y + CABLE + 0.1, z);
      arm.rotation.y = Math.atan2(l.bx - l.ax, l.bz - l.az) + Math.PI / 2;
      g.add(arm);
    }
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      pts.push(new THREE.Vector3(l.ax + (l.bx - l.ax) * t, lines.cableAt(l, t), l.az + (l.bz - l.az) * t));
    }
    g.add(k.mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.025, 4), P.asphaltD, { castShadow: false }));
  }
  const baked = bakeStatic(g);
  scene.add(baked);
  const trolley = new THREE.Group();
  trolley.add(k.mesh(box(0.3, 0.18, 0.12), P.orange, { castShadow: false }));
  const strap = k.mesh(box(0.04, 0.5, 0.04), P.asphaltD, { castShadow: false });
  strap.position.y = -0.34;
  trolley.add(strap);
  trolley.visible = false;
  scene.add(trolley);
  const T = sim.c.Transform;
  return {
    update() {
      const r = lines.riding();
      trolley.visible = !!r;
      if (!r) return;
      trolley.position.set(T.x[rook] ?? 0, lines.cableAt(r.line, r.t), T.z[rook] ?? 0);
      trolley.rotation.y = Math.atan2(r.line.bx - r.line.ax, r.line.bz - r.line.az) + Math.PI / 2;
    },
  };
}
