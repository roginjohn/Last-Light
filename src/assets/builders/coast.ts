import * as THREE from 'three';
import { at, box, shade, solid, type BuildKit } from '../kit';
import { PALETTE } from '../palette';

/**
 * The coast and the wet places (B33): reeds for the marsh, the lighthouse on its isle, a wrecked
 * hull and the shipping containers it spilled. Low-poly, like the rest.
 */

/** A clump of reeds (marsh scatter): thin blades, no footprint (you wade through them). */
export function reeds(k: BuildKit, x: number, z: number, s = 1): THREE.Group {
  const g = new THREE.Group();
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + k.rr(0, 0.6),
      r = k.rr(0.05, 0.35) * s,
      h = k.rr(0.9, 1.6) * s;
    const blade = at(
      k.mesh(new THREE.ConeGeometry(0.05 * s, h, 3), k.pick(['#7E8F4E', '#8C9A55', '#6F7F45'])),
      Math.cos(a) * r,
      h / 2,
      Math.sin(a) * r,
    );
    blade.rotation.set(k.rr(-0.15, 0.15), 0, k.rr(-0.15, 0.15));
    g.add(blade);
  }
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.025 * s, 0.025 * s, 1.7 * s, 4), '#5B4A33'), 0.1 * s, 0.85 * s, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.06 * s, 0.06 * s, 0.25 * s, 5), '#6B4A2E'), 0.1 * s, 1.75 * s, 0));
  return at(g, x, 0, z);
}

/** The lighthouse (B33 landmark, the isle with Relay Mast 4): a striped tower, a lamp room, a keeper's hut. */
export function lighthouse(k: BuildKit, x: number, z: number, ry = 0): THREE.Group {
  const g = new THREE.Group();
  const h = 16;
  for (let i = 0; i < 4; i++) {
    const y0 = (h * i) / 4,
      r0 = 2.2 - (0.8 * i) / 4,
      r1 = 2.2 - (0.8 * (i + 1)) / 4;
    g.add(at(k.mesh(new THREE.CylinderGeometry(r1, r0, h / 4, 12), i % 2 ? '#B9473E' : '#EDE8DD'), 0, y0 + h / 8, 0));
  }
  g.add(at(k.mesh(new THREE.CylinderGeometry(1.8, 1.8, 0.25, 12), PALETTE.steel), 0, h + 0.1, 0));
  g.add(
    at(k.mesh(new THREE.CylinderGeometry(1.0, 1.0, 1.6, 10), '#F7E9B8', { emissive: '#FFD27A', emissiveIntensity: 0.6 }), 0, h + 1.05, 0),
  );
  g.add(at(k.mesh(new THREE.ConeGeometry(1.3, 1.1, 10), '#2E3A40'), 0, h + 2.4, 0));
  g.add(at(k.mesh(box(0.9, 2.0, 0.08), PALETTE.woodD), 0, 1.0, 2.15));
  // The keeper's hut beside it.
  g.add(at(k.mesh(box(4, 2.6, 3.2), '#DCD6C8'), 4.2, 1.3, 0.8));
  g.add(at(k.mesh(box(4.4, 0.25, 3.6), shade('#B9473E', -0.1)), 4.2, 2.7, 0.8));
  solid(g, 2.1, 2.1);
  solid(g, 2, 1.6, 4.2, 0.8);
  return at(g, x, 0, z, ry);
}

/** A wrecked fishing boat, run aground and listing (B33): its hull blocks, its cabin is open to the sky. */
export function wreck(k: BuildKit, x: number, z: number, ry = 0): THREE.Group {
  const g = new THREE.Group();
  const L = 11,
    W = 3.6;
  const hull = new THREE.Shape([
    new THREE.Vector2(-L / 2, 0.6),
    new THREE.Vector2(L / 2 - 1.5, 0),
    new THREE.Vector2(L / 2, 1.6),
    new THREE.Vector2(L / 2, 2.6),
    new THREE.Vector2(-L / 2, 2.6),
  ]);
  const body = k.mesh(new THREE.ExtrudeGeometry(hull, { depth: W, bevelEnabled: false }), '#4A5C66');
  g.add(at(body, 0, 0, -W / 2));
  g.add(at(k.mesh(box(L * 0.92, 0.18, W - 0.3), PALETTE.wood2), -0.3, 2.5, 0));
  g.add(at(k.mesh(box(L, 0.3, W + 0.04), PALETTE.rust), 0, 1.2, 0));
  g.add(at(k.mesh(box(3, 2, 2.6), '#D9D3C4'), -2.4, 3.6, 0));
  g.add(at(k.mesh(box(0.12, 4, 0.12), PALETTE.steel), 1.5, 4.6, 0));
  g.rotation.z = 0.12;
  const out = new THREE.Group();
  out.add(g);
  solid(out, L / 2, W / 2);
  return at(out, x, 0, z, ry);
}

/** A shipping container (B33): corrugated steel, doors at one end, no logos. Blocks; searched at its doors. */
export function container(k: BuildKit, x: number, z: number, ry = 0, color = '#8A4E2E', tilt = 0): THREE.Group {
  const g = new THREE.Group();
  const L = 6,
    W = 2.4,
    H = 2.6;
  g.add(at(k.mesh(box(L, H, W), color, { roughness: 0.8, metalness: 0.3 }), 0, H / 2, 0));
  for (let i = -5; i <= 5; i++) g.add(at(k.mesh(box(0.08, H - 0.2, W + 0.04), shade(color, -0.08)), (i * L) / 12, H / 2, 0));
  g.add(at(k.mesh(box(0.06, H - 0.3, W - 0.3), shade(color, -0.15)), L / 2 + 0.03, H / 2, 0));
  g.add(at(k.mesh(box(0.08, H - 0.4, 0.06), PALETTE.steel), L / 2 + 0.07, H / 2, 0));
  g.rotation.z = tilt;
  const out = new THREE.Group();
  out.add(g);
  solid(out, L / 2, W / 2);
  return at(out, x, 0, z, ry);
}
