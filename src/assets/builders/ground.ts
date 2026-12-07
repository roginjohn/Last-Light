import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm2 } from '../../core/noise';
import { applySway } from '../../render/looks';
import { at, box, type BuildKit } from '../kit';
import { PALETTE } from '../palette';

type HeightFn = (x: number, z: number) => number;

export interface TerrainOptions {
  size?: number;
  segments?: number;
  height?: HeightFn;
  /** World position of the patch's centre (a map tile's, B22); the origin by default. */
  center?: { x: number; z: number };
  /** Paved city ground (B52): concrete tones with oil-dark patches instead of grass and dirt. */
  paved?: boolean;
}

/** Ground tones: base, light and patch (grass and dirt; concrete and oil stains, B52). */
const GRASS = ['#7A9553', '#93AA63', '#8D7552'];
const PAVED = ['#8A877F', '#A09B90', '#6B665E'];

/** Low-poly terrain with per-face vertex colours: grass tones blended by noise, with dirt patches. */
export function terrain(k: BuildKit, o: TerrainOptions = {}): THREE.Mesh {
  const size = o.size ?? 120,
    seg = o.segments ?? 110;
  const hf = o.height ?? ((x: number, z: number) => (fbm2(x * 0.05, z * 0.05) - 0.5) * 0.6);
  const indexed = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2).translate(o.center?.x ?? 0, 0, o.center?.z ?? 0);
  const ip = indexed.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < ip.count; i++) ip.setY(i, hf(ip.getX(i), ip.getZ(i)));
  const geo = indexed.toNonIndexed();
  indexed.dispose();
  const p = geo.attributes.position as THREE.BufferAttribute;
  const cols = new Float32Array(p.count * 3);
  const c = new THREE.Color(),
    [base, light, dirt] = (o.paved ? PAVED : GRASS).map((h) => new THREE.Color(h)) as [THREE.Color, THREE.Color, THREE.Color];
  for (let i = 0; i < p.count; i += 3) {
    const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3,
      z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    const n = fbm2(x * 0.07 + 3, z * 0.07),
      d = fbm2(x * 0.11 + 9, z * 0.11);
    c.copy(base).lerp(light, Math.min(1, Math.max(0, (n - 0.3) * 2)));
    if (d > 0.66) c.lerp(dirt, Math.min(1, (d - 0.66) * 6));
    c.offsetHSL(0, 0, k.rr(-0.012, 0.012));
    for (let v = 0; v < 3; v++) cols.set([c.r, c.g, c.b], (i + v) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }));
  m.receiveShadow = true;
  m.name = 'terrain';
  return m;
}

/** A thin flat strip (road, path, slab) laid on the ground. */
export function slab(k: BuildKit, x: number, z: number, w: number, d: number, color: string, y = 0.02, ry = 0, tag?: 'wet'): THREE.Mesh {
  return at(k.mesh(box(w, 0.06, d), color, { castShadow: false, tag }), x, y, z, ry);
}

export interface RoadOptions {
  lines?: boolean;
  curbs?: boolean;
}

/** Asphalt road with patches, centre dashes and curbs. `axis` is the direction it runs. */
export function road(
  k: BuildKit,
  x: number,
  z: number,
  len: number,
  width: number,
  axis: 'x' | 'z' = 'x',
  o: RoadOptions = {},
): THREE.Group {
  const g = new THREE.Group();
  const along = (a: number, b: number): [number, number] => (axis === 'x' ? [x + a, z + b] : [x + b, z + a]);
  const size = (l: number, w: number): [number, number] => (axis === 'x' ? [l, w] : [w, l]);
  g.add(slab(k, x, z, ...size(len, width), PALETTE.asphalt, 0.03, 0, 'wet')); // B66: glossy in rain
  for (let i = 0; i < len / 4; i++) {
    const [px, pz] = along(k.rr(-len / 2, len / 2), k.rr(-width / 2.6, width / 2.6));
    g.add(slab(k, px, pz, k.rr(0.8, 2.4), k.rr(0.6, 1.6), k.pick([PALETTE.asphaltL, PALETTE.asphaltD]), 0.04, k.rr(0, 3), 'wet'));
  }
  if (o.lines !== false)
    for (let a = -len / 2 + 1; a < len / 2; a += 3) g.add(slab(k, ...along(a, 0), ...size(1.4, 0.14), PALETTE.line, 0.05));
  if (o.curbs !== false)
    for (const s of [-1, 1]) g.add(slab(k, ...along(0, s * (width / 2 + 0.45)), ...size(len, 0.9), PALETTE.concrete2, 0.08));
  return g;
}

export interface GrassOptions {
  scale?: number;
  height?: HeightFn;
  avoid?: (x: number, z: number) => boolean;
}

/** Instanced grass tufts (one draw call). `area` = [minX, minZ, maxX, maxZ]. */
export function grassField(
  k: BuildKit,
  area: readonly [number, number, number, number],
  count: number,
  o: GrassOptions = {},
): THREE.InstancedMesh {
  // Open-ended cones: the base caps are never visible and would only add triangles.
  const blade = new THREE.ConeGeometry(0.05, 0.42, 3, 1, true).translate(0, 0.21, 0);
  const tuft = mergeGeometries(
    [0, 1, 2, 3].map(() =>
      blade.clone().rotateZ(k.rr(-0.35, 0.35)).rotateX(k.rr(-0.35, 0.35)).translate(k.rr(-0.08, 0.08), 0, k.rr(-0.08, 0.08)),
    ),
  );
  blade.dispose();
  const grass = new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 1 });
  applySway(grass); // B66: tips move in the wind (tiles from the worker get it again in unpackTile)
  const im = new THREE.InstancedMesh(tuft, grass, Math.max(count, 1));
  const d = new THREE.Object3D(),
    c = new THREE.Color();
  const colors = ['#7D9A52', '#8BA65A', '#6E8C47', '#99AE62', '#A3A55E'];
  let n = 0;
  for (let i = 0; i < count * 4 && n < count; i++) {
    const x = k.rr(area[0], area[2]),
      z = k.rr(area[1], area[3]);
    if (o.avoid?.(x, z)) continue;
    d.position.set(x, o.height?.(x, z) ?? 0, z);
    d.rotation.y = k.rr(0, Math.PI * 2);
    const s = k.rr(0.7, 1.4) * (o.scale ?? 1);
    d.scale.set(s, s * k.rr(0.8, 1.3), s);
    d.updateMatrix();
    im.setMatrixAt(n, d.matrix);
    im.setColorAt(n, c.set(k.pick(colors)));
    n++;
  }
  im.count = n;
  im.receiveShadow = true;
  im.castShadow = false;
  im.name = 'grass';
  return im;
}
