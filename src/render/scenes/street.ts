import * as THREE from 'three';
import { fbm2 } from '../../core/noise';
import {
  barrel,
  broadleaf,
  bush,
  car,
  crate,
  deadTree,
  debris,
  grassField,
  house,
  lampPost,
  PALETTE,
  pine,
  powerPole,
  road,
  rock,
  sandbags,
  shop,
  slab,
  terrain,
  tire,
  trash,
  wires,
  woodFence,
  type BuildKit,
} from '../../assets';

/** Ground height for the street area: flat road corridor, gentle undulation elsewhere. */
const streetHeight = (x: number, z: number): number => (Math.abs(z) < 5 ? 0 : (fbm2(x * 0.06, z * 0.06) - 0.5) * 0.5);

/** Building and road footprints where grass must not grow. [minX, minZ, maxX, maxZ] */
const NO_GRASS: [number, number, number, number][] = [
  [-15.5, -15.5, -6.5, -7.5],
  [-2.5, -15.5, 5.5, -8.5],
  [-28, -15, -20, -8],
  [19, -14.5, 31, -5.5],
];

/**
 * The mockup-16 street (Pinewood Hollow test area): road with a side street, three houses (one
 * ruined), a shop, fences, power line, wrecked cars, clutter, trees and grass. Unbaked; callers
 * pass the result through `bakeStatic`. Grass density comes from the quality tier.
 *
 * Trees, brush and rocks are gather nodes (B14): they're grouped as `gather-nodes`, and left out
 * with `{ nodes: false }` when scavenging draws them itself (they're still built, so the seeded
 * builders produce the same street either way). `content/sites/pinewood-street.json` lists them in
 * the same order and places.
 */
export function buildStreet(k: BuildKit, grassDensity: number, o: { nodes?: boolean } = {}): THREE.Group {
  const g = new THREE.Group();
  g.name = 'street';
  g.add(terrain(k, { size: 160, segments: 120, height: streetHeight }));
  g.add(road(k, 0, 0, 90, 7, 'x'), road(k, 16, 18, 30, 7, 'z'));
  g.add(slab(k, -10, -5.2, 1.4, 4, PALETTE.concrete2, 0.06), slab(k, 1.8, -5.2, 1.4, 4, PALETTE.concrete2, 0.06));
  g.add(
    house(k, -11, -11.5, 0, {
      w: 8,
      d: 6.5,
      wall: PALETTE.sidingA,
      porch: true,
      windows: ['clean', 'boarded', 'broken', 'clean'],
      doorX: 1,
    }),
  );
  g.add(
    house(k, 1.5, -12, 0, {
      w: 7.5,
      d: 6,
      wall: PALETTE.sidingD,
      roof: PALETTE.roofRust,
      ruined: true,
      windows: ['broken', 'boarded'],
      chimney: false,
    }),
  );
  g.add(house(k, -24, -11.5, 0, { w: 7, d: 6, wall: PALETTE.sidingB, roof: PALETTE.roofGrey, windows: ['boarded', 'clean'] }));
  g.add(shop(k, 25, -10, 0, { w: 11, d: 8, h: 4.2, wall: '#BDB3A2', awning: '#8C5A3C', airCon: true }));
  g.add(
    woodFence(k, -11, -6.6, 8, 0, true),
    woodFence(k, -24, -6.6, 6),
    woodFence(k, 2, -6.7, 6, 0, true),
    Object.assign(woodFence(k, -6, 6.4, 14, 0, true), { name: 'fence-near' }), // B66's contrast check reads it by name
  );
  let prev: ReturnType<typeof powerPole> | null = null;
  for (const x of [-30, -15, 0, 15]) {
    const p = powerPole(k, x, -4.6);
    g.add(p.group);
    if (prev) g.add(wires(k, prev, p, 0.9));
    prev = p;
  }
  g.add(
    car(k, -3, -1.4, 0.06, '#8A4B3A', { trunkOpen: true }),
    car(k, 9.5, 1.7, Math.PI + 0.12, '#6F7F70', { flatTire: true }),
    car(k, 19, 9, Math.PI / 2 + 0.3, '#B9B4A6'),
  );
  g.add(crate(k, 8.5, -6.4, 0, 0.8, 0.2), crate(k, 9.4, -6.2, 0, 0.8, -0.1), crate(k, 8.9, -6.3, 0.64, 0.7, 0.4));
  g.add(
    barrel(k, 10.6, -6.8, '#3F5E77'),
    barrel(k, 11.3, -6.3, PALETTE.rust, true),
    tire(k, 7.4, -5.6),
    trash(k, 21, -5.2, 4),
    trash(k, -16, -4.8, 2),
  );
  g.add(debris(k, 4, -6, 6, 1.4), sandbags(k, 13, 3.8, 2.4, 0.4));
  g.add(lampPost(k, -8, 4.4, Math.PI / 2), lampPost(k, 12, 4.4, Math.PI / 2));
  const trees: [number, number][] = [
    [-18, -20],
    [-6, -21],
    [6, -20],
    [-30, -19],
    [14, -19],
    [32, -20],
    [-12, 13],
    [2, 15],
    [-24, 10],
    [30, 6],
  ];
  const nodes = new THREE.Group();
  nodes.name = 'gather-nodes';
  trees.forEach(([x, z], i) => nodes.add((i % 3 ? pine : broadleaf)(k, x, z, 1.2 + (i % 4) * 0.12)));
  for (const [x, z] of [
    [-16, -8],
    [-5, -7.6],
    [6.4, -8.5],
    [-28, -7.5],
    [3, 9],
    [-14, 9.5],
  ] as const)
    nodes.add(bush(k, x, z, 1.1));
  nodes.add(rock(k, -2, 10, 1.2), rock(k, 24, 7, 0.9), deadTree(k, 8, 12, 1.1));
  if (o.nodes !== false) g.add(nodes);
  if (grassDensity > 0) {
    g.add(
      grassField(k, [-45, -30, 45, 30], Math.round(6500 * grassDensity), {
        height: streetHeight,
        avoid: (x, z) =>
          Math.abs(z) < 5.2 || (x > 11.5 && x < 20.5 && z > 0) || NO_GRASS.some(([a, b, c, d]) => x > a && x < c && z > b && z < d),
      }),
    );
  }
  return g;
}
