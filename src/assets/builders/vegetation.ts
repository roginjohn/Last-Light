import * as THREE from 'three';
import { at, solid, type BuildKit } from '../kit';
import { PALETTE } from '../palette';

/** Three-tier low-poly pine. */
export function pine(k: BuildKit, x: number, z: number, s = 1): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.1 * s, 0.17 * s, 1.4 * s, 6), PALETTE.bark), 0, 0.7 * s, 0));
  for (let i = 0; i < 3; i++) {
    const r = (1.25 - i * 0.3) * s,
      h = (1.9 - i * 0.25) * s;
    const cone = k.jitter(new THREE.ConeGeometry(r, h, 7, 1), 0.08 * s);
    const color = PALETTE.pine[(i + Math.floor(k.rr(0, 2))) % PALETTE.pine.length] ?? PALETTE.pine[0];
    g.add(at(k.mesh(cone, color), 0, (1.4 + i * 0.95) * s + h * 0.2, 0, k.rr(0, 3)));
  }
  return solid(at(g, x, 0, z, k.rr(0, Math.PI * 2)), 0.17 * s, 0.17 * s);
}

/** Broadleaf tree: trunk, branch and four jittered foliage blobs. */
export function broadleaf(k: BuildKit, x: number, z: number, s = 1): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.11 * s, 0.2 * s, 2.2 * s, 6), PALETTE.bark), 0, 1.1 * s, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.05 * s, 0.08 * s, 1.1 * s, 5), PALETTE.bark), 0.35 * s, 2.1 * s, 0, 0, 0, -0.6));
  for (let i = 0; i < 4; i++) {
    const r = k.rr(0.8, 1.2) * s;
    g.add(
      at(
        k.mesh(k.jitter(new THREE.IcosahedronGeometry(r, 0), 0.12 * s), k.pick(PALETTE.leaf)),
        k.rr(-0.7, 0.7) * s,
        k.rr(2.6, 3.6) * s,
        k.rr(-0.7, 0.7) * s,
      ),
    );
  }
  return solid(at(g, x, 0, z, k.rr(0, Math.PI * 2)), 0.2 * s, 0.2 * s);
}

export function deadTree(k: BuildKit, x: number, z: number, s = 1): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.07 * s, 0.16 * s, 3 * s, 5), PALETTE.deadwood), 0, 1.5 * s, 0));
  for (const [dx, y, rz] of [
    [0.6, 1.9, 0.7],
    [-0.5, 2.3, -0.8],
    [0.2, 2.7, 0.5],
  ] as const) {
    g.add(
      at(k.mesh(new THREE.CylinderGeometry(0.03 * s, 0.06 * s, 1.2 * s, 4), PALETTE.deadwood), dx * s * 0.6, y * s, 0, k.rr(0, 3), 0, rz),
    );
  }
  return solid(at(g, x, 0, z, k.rr(0, Math.PI * 2)), 0.16 * s, 0.16 * s);
}

export function bush(k: BuildKit, x: number, z: number, s = 1): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    g.add(
      at(
        k.mesh(k.jitter(new THREE.IcosahedronGeometry(k.rr(0.35, 0.55) * s, 0), 0.06), k.pick(PALETTE.leaf)),
        k.rr(-0.35, 0.35) * s,
        0.3 * s,
        k.rr(-0.35, 0.35) * s,
      ),
    );
  }
  return at(g, x, 0, z);
}

export function rock(k: BuildKit, x: number, z: number, s = 1, color: string = PALETTE.rock): THREE.Mesh {
  const geo = k.jitter(new THREE.DodecahedronGeometry(0.6 * s, 0), 0.12 * s);
  geo.scale(1, k.rr(0.5, 0.8), k.rr(0.8, 1.2));
  return solid(at(k.mesh(geo, color), x, 0.15 * s, z, k.rr(0, Math.PI * 2)), 0.5 * s, 0.45 * s);
}
