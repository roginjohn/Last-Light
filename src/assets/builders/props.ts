import * as THREE from 'three';
import { at, box, rbox, solid, type BuildKit } from '../kit';
import { PALETTE } from '../palette';

export function crate(k: BuildKit, x: number, z: number, y = 0, s = 0.8, ry = 0): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(rbox(s, s * 0.8, s, 0.03), PALETTE.wood), 0, s * 0.4, 0));
  for (const sd of [-1, 1]) {
    g.add(at(k.mesh(box(s + 0.02, 0.08, 0.08), PALETTE.woodD), 0, s * 0.4 + sd * s * 0.3, s / 2));
    g.add(at(k.mesh(box(0.08, 0.08, s + 0.02), PALETTE.woodD), s / 2, s * 0.4 + sd * s * 0.3, 0));
  }
  // Stacked crates sit on others: only ground crates block.
  return y > 0.3 ? at(g, x, y, z, ry) : solid(at(g, x, y, z, ry), s / 2, s / 2);
}

export function barrel(k: BuildKit, x: number, z: number, color: string = PALETTE.rust, tipped = false): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.9, 10), color, { roughness: 0.7, metalness: 0.3 }), 0, 0.45, 0));
  for (const h of [0.15, 0.75])
    g.add(at(k.mesh(new THREE.CylinderGeometry(0.335, 0.335, 0.05, 10), '#3D3A36', { metalness: 0.4, roughness: 0.6 }), 0, h, 0));
  if (tipped) return solid(at(g, x, 0.32, z, 0, 0, Math.PI / 2), 0.45, 0.33);
  return solid(at(g, x, 0, z), 0.32, 0.32);
}

/** A rain tank (B30, mockup 30): a dark green drum on a timber stand with a downpipe and a tap. */
export function rainTank(k: BuildKit, x: number, z: number): THREE.Group {
  const g = new THREE.Group();
  for (const [a, b] of [
    [-0.5, -0.5],
    [0.5, -0.5],
    [-0.5, 0.5],
    [0.5, 0.5],
  ] as const)
    g.add(at(k.mesh(box(0.12, 0.6, 0.12), PALETTE.woodD), a, 0.3, b));
  g.add(at(k.mesh(box(1.25, 0.08, 1.25), PALETTE.wood2), 0, 0.62, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.5, 10), '#3F5A44', { roughness: 0.6, metalness: 0.2 }), 0, 1.41, 0));
  for (const h of [1.0, 1.9]) g.add(at(k.mesh(new THREE.CylinderGeometry(0.635, 0.635, 0.05, 10, 1, true), '#2F4334'), 0, h, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.2, 6), PALETTE.steel), 0.3, 2.6, -0.3));
  g.add(at(k.mesh(box(0.1, 0.06, 0.18), PALETTE.steel), 0.55, 0.85, 0));
  return solid(at(g, x, 0, z), 0.66, 0.66);
}

/** A woodpile (B30): split logs stacked between two stakes, a chopping block beside it. */
export function woodpile(k: BuildKit, x: number, z: number, ry = 0): THREE.Group {
  const g = new THREE.Group();
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 5 - row; i++)
      g.add(
        at(
          k.mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.9, 5, 1, true), k.pick([PALETTE.wood, PALETTE.wood2, PALETTE.woodD])),
          -0.62 + i * 0.24 + row * 0.12,
          0.11 + row * 0.2,
          0,
          Math.PI / 2,
        ),
      );
  for (const sx of [-0.85, 0.85]) g.add(at(k.mesh(box(0.08, 1.0, 0.08), PALETTE.woodD), sx, 0.5, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.25, 0.27, 0.45, 8), PALETTE.wood2), 1.4, 0.23, 0.2));
  return solid(at(g, x, 0, z, ry), 1.0, 0.5);
}

export function tire(k: BuildKit, x: number, z: number): THREE.Mesh {
  return at(k.mesh(new THREE.TorusGeometry(0.32, 0.13, 6, 10), PALETTE.tire), x, 0.12, z, 0, Math.PI / 2);
}

export function sandbags(k: BuildKit, x: number, z: number, len = 2, ry = 0): THREE.Group {
  const g = new THREE.Group();
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < len / 0.55; i++)
      g.add(at(k.mesh(rbox(0.55, 0.22, 0.35, 0.08, 2), '#A99A74'), -len / 2 + i * 0.55 + (row ? 0.27 : 0), 0.11 + row * 0.22, 0));
  }
  return solid(at(g, x, 0, z, ry), len / 2 + 0.15, 0.18);
}

export function debris(k: BuildKit, x: number, z: number, n = 6, spread = 1.5): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const plank = k.mesh(box(k.rr(0.6, 1.6), 0.06, k.rr(0.1, 0.18)), k.pick([PALETTE.wood, PALETTE.woodD, PALETTE.woodGrey]));
    g.add(at(plank, x + k.rr(-spread, spread), 0.05 + k.rr(0, 0.12), z + k.rr(-spread, spread), k.rr(0, 6), 0, k.rr(-0.2, 0.2)));
  }
  return g;
}

export function trash(k: BuildKit, x: number, z: number, n = 3): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++)
    g.add(
      at(
        k.mesh(k.jitter(new THREE.IcosahedronGeometry(0.25, 0), 0.05), '#2E3231', { roughness: 0.4 }),
        x + k.rr(-0.5, 0.5),
        0.2,
        z + k.rr(-0.5, 0.5),
      ),
    );
  return g;
}

export function lampPost(k: BuildKit, x: number, z: number, ry = 0, h = 4.2): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.07, 0.1, h, 6), PALETTE.steel, { metalness: 0.5, roughness: 0.5 }), 0, h / 2, 0));
  g.add(at(k.mesh(box(1.0, 0.07, 0.07), PALETTE.steel, { metalness: 0.5 }), 0.45, h - 0.05, 0));
  g.add(at(k.mesh(box(0.42, 0.14, 0.26), '#34383A'), 0.9, h - 0.12, 0));
  g.add(at(k.mesh(box(0.34, 0.03, 0.2), '#9A9A90'), 0.9, h - 0.2, 0));
  return solid(at(g, x, 0, z, ry), 0.12, 0.12);
}

export interface PowerPole {
  group: THREE.Group;
  /** World positions of the three insulators, for stringing wires. */
  tops: THREE.Vector3[];
}

export function powerPole(k: BuildKit, x: number, z: number, ry = 0, h = 7.5): PowerPole {
  const g = new THREE.Group();
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.11, 0.15, h, 6), PALETTE.pole), 0, h / 2, 0));
  g.add(at(k.mesh(box(2.0, 0.12, 0.12), PALETTE.pole), 0, h - 0.5, 0));
  for (const dx of [-0.85, 0, 0.85])
    g.add(at(k.mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.18, 6), '#A9B4AE', { roughness: 0.4 }), dx, h - 0.35, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.6, 8), '#7E8286', { metalness: 0.4 }), 0, h - 1.4, 0.25));
  solid(at(g, x, 0, z, ry), 0.16, 0.16);
  const tops = [-0.85, 0, 0.85].map((dx) => new THREE.Vector3(dx, h - 0.27, 0).applyEuler(g.rotation).add(g.position));
  return { group: g, tops };
}

/** Sagging wires between two poles' insulators. */
export function wires(k: BuildKit, a: PowerPole, b: PowerPole, sag = 0.9): THREE.Group {
  const g = new THREE.Group();
  a.tops.forEach((from, i) => {
    const to = b.tops[i];
    if (!to) return;
    const mid = from.clone().lerp(to, 0.5);
    mid.y -= sag;
    g.add(k.mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(from, mid, to), 16, 0.018, 4), PALETTE.wire));
  });
  return g;
}

export interface CarOptions {
  flatTire?: boolean;
  trunkOpen?: boolean;
  rust?: boolean;
}

/** Abandoned sedan (4.2 m). Length runs along local x. */
export function car(k: BuildKit, x: number, z: number, ry = 0, color = '#7C8B95', o: CarOptions = {}): THREE.Group {
  const g = new THREE.Group(),
    L = 4.2,
    W = 1.8;
  const paint = { roughness: 0.55, metalness: 0.25 };
  const extrude = (pts: [number, number][], depth: number, bevel = false): THREE.ExtrudeGeometry => {
    const s = new THREE.Shape();
    pts.forEach(([px, py], i) => (i ? s.lineTo(px, py) : s.moveTo(px, py)));
    s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1 }).translate(
      0,
      0,
      -depth / 2,
    );
  };
  g.add(
    k.mesh(
      extrude(
        [
          [-L / 2, 0.35],
          [L / 2, 0.35],
          [L / 2, 0.85],
          [L / 2 - 0.9, 0.95],
          [-L / 2 + 0.3, 0.95],
          [-L / 2, 0.8],
        ],
        W,
        true,
      ),
      color,
      paint,
    ),
  );
  g.add(
    k.mesh(
      extrude(
        [
          [-1.15, 0.95],
          [0.85, 0.95],
          [0.35, 1.5],
          [-0.95, 1.5],
        ],
        W - 0.24,
      ),
      PALETTE.glass,
      { roughness: 0.25, metalness: 0.3 },
    ),
  );
  g.add(
    k.mesh(
      extrude(
        [
          [-0.97, 1.47],
          [0.37, 1.47],
          [0.35, 1.56],
          [-0.95, 1.56],
        ],
        W - 0.2,
      ),
      color,
      paint,
    ),
  );
  [
    [-1.3, 1],
    [1.3, 1],
    [-1.3, -1],
    [1.3, -1],
  ].forEach(([dx, dz], i) => {
    const wheel = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 10).rotateX(Math.PI / 2);
    g.add(at(k.mesh(wheel, '#232323'), dx ?? 0, o.flatTire && i === 1 ? 0.28 : 0.36, (dz ?? 0) * (W / 2 - 0.05)));
  });
  for (const sz of [0.55, -0.55]) g.add(at(k.mesh(box(0.06, 0.12, 0.35), '#E8E2C8'), L / 2 + 0.02, 0.7, sz));
  for (const sz of [0.6, -0.6]) g.add(at(k.mesh(box(0.06, 0.12, 0.3), '#8E2E26'), -L / 2 - 0.02, 0.72, sz));
  if (o.rust !== false)
    for (let i = 0; i < 4; i++)
      g.add(
        at(
          k.mesh(box(k.rr(0.3, 0.7), k.rr(0.15, 0.3), 0.02), PALETTE.rust, { roughness: 1 }),
          k.rr(-1.6, 1.6),
          k.rr(0.45, 0.75),
          W / 2 + 0.055,
        ),
      );
  if (o.trunkOpen) g.add(at(k.mesh(box(0.9, 0.05, W - 0.1), color, paint), -L / 2 + 0.2, 1.3, 0, 0, 0, -1.2));
  return solid(at(g, x, 0, z, ry), L / 2, W / 2);
}
