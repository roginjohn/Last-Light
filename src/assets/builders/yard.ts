import * as THREE from 'three';
import { at, box, shade, solid, type BuildKit } from '../kit';
import { PALETTE } from '../palette';

/**
 * The shipyard (B49): the slipway the trawler's hulk stands on (a concrete ramp into the sea with
 * rails, a timber cradle and a gantry crane over it) and an open boat shed. Low-poly, like the rest.
 */

/**
 * The slipway: `pts` is its profile, local [x, y] pairs from the top of the ramp down into the water
 * (it follows the shore's fall); `cradle` [x0, x1] is where the hulk's blocks stand, their tops at
 * `deck`; the crane straddles the ramp at `crane` (local x). Only the crane's legs block.
 */
export function slipway(
  k: BuildKit,
  x: number,
  z: number,
  ry: number,
  pts: readonly number[],
  cradle: readonly number[],
  deck: number,
  crane: number,
): THREE.Group {
  const g = new THREE.Group();
  const W = 6;
  const yAt = (lx: number) => {
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = pts.slice(i, i + 4);
      if (lx <= x1 || i + 4 >= pts.length) return y0 + ((y1 - y0) * (lx - x0)) / (x1 - x0 || 1);
    }
    return 0;
  };
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = pts.slice(i, i + 4);
    const len = Math.hypot(x1 - x0, y1 - y0),
      pitch = Math.atan2(y1 - y0, x1 - x0);
    const seg = new THREE.Group();
    seg.add(at(k.mesh(box(len + 0.05, 0.3, W), i % 4 ? PALETTE.concrete2 : PALETTE.concreteD), 0, -0.15, 0));
    for (const rz of [-1.1, 1.1]) seg.add(at(k.mesh(box(len, 0.12, 0.16), PALETTE.steel, { metalness: 0.5, roughness: 0.4 }), 0, 0.06, rz));
    seg.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0);
    seg.rotation.z = pitch;
    g.add(seg);
  }
  // The cradle: timber blocks under the keel, every couple of metres.
  const [c0 = 0, c1 = 0] = cradle;
  for (let cx = c0; cx <= c1; cx += 2.5) {
    const base = yAt(cx),
      h = Math.max(0.2, deck - base);
    for (const rz of [-0.9, 0.9]) g.add(at(k.mesh(box(0.5, h, 0.6), shade(PALETTE.wood2, -0.08)), cx, base + h / 2, rz));
  }
  // The gantry crane over the hulk: two legs, a beam, a chain and a hook.
  const top = yAt(crane) + 8;
  for (const rz of [-4.6, 4.6]) {
    const leg = yAt(crane);
    g.add(at(k.mesh(box(0.45, top - leg, 0.45), '#C98E2B', { metalness: 0.3 }), crane, (top + leg) / 2, rz));
    g.add(at(k.mesh(box(1.6, 0.3, 1.2), PALETTE.concreteD), crane, leg + 0.15, rz));
    solid(g, 0.4, 0.4, crane, rz);
  }
  g.add(at(k.mesh(box(0.5, 0.6, 9.8), '#C98E2B', { metalness: 0.3 }), crane, top + 0.3, 0));
  g.add(at(k.mesh(box(0.06, 2.4, 0.06), PALETTE.steel), crane, top - 1.2, 0.8));
  g.add(at(k.mesh(box(0.3, 0.35, 0.2), '#3b3f42'), crane, top - 2.5, 0.8));
  return at(g, x, 0, z, ry);
}

/** An open-fronted boat shed (B49): three walls and a pitched roof, a bench and a hull mould inside. */
export function boatShed(k: BuildKit, x: number, z: number, ry = 0): THREE.Group {
  const g = new THREE.Group();
  const W = 9,
    D = 7,
    H = 4;
  const wall = '#7C8A8F';
  g.add(at(k.mesh(box(0.25, H, W), wall), -D / 2, H / 2, 0));
  for (const s of [-1, 1]) g.add(at(k.mesh(box(D, H, 0.25), wall), 0, H / 2, (s * W) / 2));
  for (const s of [-1, 1]) {
    const roof = at(k.mesh(box(D + 0.6, 0.15, W / 2 + 0.6), '#5B4D44'), 0, H + 0.85, (s * W) / 4);
    roof.rotation.x = s * 0.36;
    g.add(roof);
  }
  g.add(at(k.mesh(box(D, 1.8, 0.2), wall), 0, H + 0.6, 0));
  g.add(at(k.mesh(box(1.2, 0.9, 3), PALETTE.wood2), -D / 2 + 1, 0.45, -2));
  g.add(at(k.mesh(box(4, 0.7, 1.5), '#E0DCCF'), 0.5, 0.6, 1.8));
  solid(g, 0.2, W / 2, -D / 2, 0);
  for (const s of [-1, 1]) solid(g, D / 2, 0.2, 0, (s * W) / 2);
  return at(g, x, 0, z, ry);
}
