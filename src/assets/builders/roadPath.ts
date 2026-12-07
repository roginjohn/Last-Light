import * as THREE from 'three';
import { legs } from '../../core/roadLine';
import type { BuildKit } from '../kit';
import { PALETTE } from '../palette';
import { slab } from './ground';

// Roads that bend (B64), apart from ground.ts so they load with the tiles, not at startup.

/**
 * A flat band along a centre line (B64): `from`–`to` metres to the left of it (negative: right),
 * its top at `y`. Corners keep the band's width (mitred, capped at twice it).
 */
function band(pts: readonly { x: number; z: number }[], from: number, to: number, y: number): THREE.BufferGeometry {
  const pos: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  pts.forEach((p, i) => {
    const a = pts[i - 1] ?? p,
      b = pts[i + 1] ?? p;
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    let nx = -(b.z - a.z) / l,
      nz = (b.x - a.x) / l;
    // Mitre: the offset grows at a bend so each leg keeps its width.
    const prev = pts[i - 1],
      next = pts[i + 1];
    if (prev && next) {
      const l1 = Math.hypot(p.x - prev.x, p.z - prev.z) || 1;
      const cos = nx * (-(p.z - prev.z) / l1) + nz * ((p.x - prev.x) / l1);
      const s = 1 / Math.max(0.5, cos);
      nx *= s;
      nz *= s;
    }
    for (const o of [from, to]) {
      pos.push(p.x + nx * o, y, p.z + nz * o);
      uv.push((p.x + nx * o) / 4, (p.z + nz * o) / 4);
    }
    if (i) {
      const j = i * 2;
      idx.push(j - 2, j, j - 1, j - 1, j, j + 1);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.attributes.normal as THREE.BufferAttribute;
  if (n.count && n.getY(0) < 0) {
    for (let t = 0; t + 2 < idx.length; t += 3) [idx[t + 1], idx[t + 2]] = [idx[t + 2] ?? 0, idx[t + 1] ?? 0];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return g;
}

/**
 * A road along a centre line (B64): asphalt with patches, centre dashes and curbs, like `road`, as
 * bands that follow the line's bends. Square at its ends, so pieces in neighbouring tiles meet.
 */
export function roadPath(k: BuildKit, pts: readonly { x: number; z: number }[], width: number): THREE.Group {
  const g = new THREE.Group();
  const hw = width / 2;
  g.add(k.mesh(band(pts, -hw, hw, 0.06), PALETTE.asphalt, { castShadow: false, tag: 'wet' })); // B66: glossy in rain
  for (const s of [-1, 1]) g.add(k.mesh(band(pts, s * hw, s * (hw + 0.9), 0.11), PALETTE.concrete2, { castShadow: false }));
  // Dashes every 3 m and a patch every 4 m or so, along the line.
  let carry = 1;
  for (const [a, b] of legs(pts)) {
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const ry = -Math.atan2(b.z - a.z, b.x - a.x);
    const along = (t: number, side = 0): [number, number] => [
      a.x + ((b.x - a.x) * t) / len - ((b.z - a.z) / len) * side,
      a.z + ((b.z - a.z) * t) / len + ((b.x - a.x) / len) * side,
    ];
    for (; carry < len; carry += 3) g.add(slab(k, ...along(carry), 1.4, 0.14, PALETTE.line, 0.05, ry));
    carry -= len;
    for (let n = 0; n < len / 4; n++) {
      const [px, pz] = along(k.rr(0, len), k.rr(-width / 2.6, width / 2.6));
      g.add(
        slab(k, px, pz, k.rr(0.8, 2.4), k.rr(0.6, 1.6), k.pick([PALETTE.asphaltL, PALETTE.asphaltD]), 0.04, ry + k.rr(-0.3, 0.3), 'wet'),
      );
    }
  }
  return g;
}
