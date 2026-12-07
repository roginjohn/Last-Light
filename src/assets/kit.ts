import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { hash2, valueNoise2 } from '../core/noise';
import { Rng } from '../core/rng';
import { applyLook, type LookTag } from '../render/looks';
import { addRim, RIM_STRUCTURE } from '../render/rim';

/** "world" = flat-shaded + surface grain; "char" = smooth-shaded characters (mockup-16 look, GAME_PLAN §18). */
type MaterialRole = 'world' | 'char';

export interface MatOptions {
  role?: MaterialRole;
  roughness?: number;
  metalness?: number;
  emissive?: string;
  emissiveIntensity?: number;
  doubleSide?: boolean;
  /** A look (B66): rim (outlined at night), sway (moves in the wind) or wet (glossy in rain). */
  tag?: LookTag | undefined;
}

export interface MeshOptions extends MatOptions {
  castShadow?: boolean;
  receiveShadow?: boolean;
}

/** Fills in material defaults. Characters are capped at roughness 0.8 so they read smoother than the world. */
function resolveMat(o: MatOptions): Required<Omit<MatOptions, 'tag'>> & Pick<MatOptions, 'tag'> {
  const role = o.role ?? 'world';
  const roughness = o.roughness ?? 0.9;
  return {
    role,
    roughness: role === 'char' ? Math.min(roughness, 0.8) : roughness,
    metalness: o.metalness ?? 0,
    emissive: o.emissive ?? '',
    emissiveIntensity: o.emissiveIntensity ?? 1,
    doubleSide: o.doubleSide ?? false,
    tag: o.tag,
  };
}

/**
 * Shared state for procedural builders (BUILD_PLAN.md §5.1): one seeded Rng and one material cache,
 * so a seed always produces the same models and materials are shared (fewer draw calls once batched).
 */
export class BuildKit {
  rng: Rng;
  /**
   * Rim light (B66) on every material this kit makes, not only characters' (which always have it):
   * set right after construction for kits of things that should outline at night (base pieces).
   */
  rim = false;
  private readonly materials = new Map<string, THREE.MeshStandardMaterial>();
  private grain: THREE.Texture | null | undefined;

  constructor(seed: number | string) {
    this.rng = new Rng(seed);
  }

  /**
   * Restarts the random stream from `seed` but keeps the materials (and grain texture), so models
   * built one by one stay the same each time yet still batch together (B14 gather nodes).
   */
  reseed(seed: number | string): this {
    this.rng = new Rng(seed);
    return this;
  }

  rr(min: number, max: number): number {
    return this.rng.range(min, max);
  }

  pick<T>(items: readonly T[]): T {
    return this.rng.pick(items);
  }

  mat(color: string, o: MatOptions = {}): THREE.MeshStandardMaterial {
    const r = resolveMat(o);
    const key = [color, r.role, r.roughness, r.metalness, r.emissive, r.emissiveIntensity, r.doubleSide ? 1 : 0, r.tag ?? ''].join('|');
    let m = this.materials.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color,
        roughness: r.roughness,
        metalness: r.metalness,
        flatShading: r.role === 'world',
        emissive: r.emissive || '#000000',
        emissiveIntensity: r.emissiveIntensity,
        side: r.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
      });
      if (r.role === 'world') {
        const g = this.grainTexture();
        if (g) m.map = g;
      }
      if (r.role === 'char') addRim(m);
      else if (this.rim) addRim(m, RIM_STRUCTURE);
      applyLook(m, r.tag); // B66: tags, and the night glow on emissive materials
      m.name = key;
      this.materials.set(key, m);
    }
    return m;
  }

  mesh(geo: THREE.BufferGeometry, color: string, o: MeshOptions = {}): THREE.Mesh {
    const m = new THREE.Mesh(geo, this.mat(color, o));
    m.castShadow = o.castShadow ?? true;
    m.receiveShadow = o.receiveShadow ?? true;
    return m;
  }

  /** Displaces each distinct vertex by a seeded random offset (keeps faces closed). */
  jitter<G extends THREE.BufferGeometry>(geo: G, amount: number): G {
    const p = geo.attributes.position as THREE.BufferAttribute;
    const seen = new Map<string, [number, number, number]>();
    for (let i = 0; i < p.count; i++) {
      const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
      let j = seen.get(key);
      if (!j) seen.set(key, (j = [this.rr(-amount, amount), this.rr(-amount, amount), this.rr(-amount, amount)]));
      p.setXYZ(i, p.getX(i) + j[0], p.getY(i) + j[1], p.getZ(i) + j[2]);
    }
    geo.computeVertexNormals();
    return geo;
  }

  get materialCount(): number {
    return this.materials.size;
  }

  /** Subtle grain texture for the mockup-16 surface look. Absent outside the browser (unit tests). */
  private grainTexture(): THREE.Texture | null {
    if (this.grain !== undefined) return this.grain;
    if (typeof document === 'undefined') return (this.grain = null);
    const size = 128;
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d');
    if (!ctx) return (this.grain = null);
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const x = i % size,
        y = Math.floor(i / size);
      const v = 205 + Math.floor((hash2(x, y) * 0.6 + valueNoise2(x / 9, y / 9) * 0.4) * 50);
      img.data.set([v, v, v, 255], i * 4);
    }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return (this.grain = t);
  }
}

export const box = (w: number, h: number, d: number): THREE.BoxGeometry => new THREE.BoxGeometry(w, h, d);
export const rbox = (w: number, h: number, d: number, r = 0.04, seg = 1): RoundedBoxGeometry => new RoundedBoxGeometry(w, h, d, seg, r);

/** Positions and rotates an object, returning it (for fluent composition). */
export function at<T extends THREE.Object3D>(o: T, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): T {
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  return o;
}

/** A ground footprint in the object's local space: half-width (x), half-depth (z) and centre offset. */
export interface Footprint {
  hw: number;
  hd: number;
  ox: number;
  oz: number;
}

/**
 * Marks an object as solid for the simulation (BUILD_PLAN.md §5.4): its footprint is recorded in
 * `userData.colliders` and turned into world-space boxes when the scene is loaded.
 */
export function solid<T extends THREE.Object3D>(o: T, hw: number, hd: number, ox = 0, oz = 0): T {
  const list = (o.userData.colliders ?? []) as Footprint[];
  list.push({ hw, hd, ox, oz });
  o.userData.colliders = list;
  return o;
}

export const shade = (hex: string, dl: number): string => new THREE.Color(hex).offsetHSL(0, 0, dl).getStyle();
