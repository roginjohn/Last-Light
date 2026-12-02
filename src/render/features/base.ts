import * as THREE from 'three';
import {
  barbedWire,
  barricade,
  barricadeRubble,
  batteryBank,
  BuildKit,
  floodlight,
  gardenBed,
  garageLift,
  dockSlip,
  bunk,
  generator,
  kitchen,
  radioBench,
  smoker,
  sawhorse,
  solarPanel,
  spikeStrip,
  tripwire,
  workbench,
} from '../../assets';
import type { Structure } from '../../content/schemas';
import { Rng } from '../../core/rng';
import { MAX_WALLS, type BaseHandle } from '../../sim/base';
import type { BoxCollider } from '../../sim/collision';
import type { Simulation } from '../../sim/simulation';
import { disposeObject } from '../dispose';
import { addDither, ditherAll } from '../dither';
import { bakeStatic } from '../staticBatch';
import { ParticlePool } from '../vfx/particles';

const SPLINTER = [0.66, 0.48, 0.32] as const;
const DAMAGED = new THREE.Color('#5A4636');
/** Gates are tinted warmer, so the way out reads at a glance (B14). */
const GATE = new THREE.Color('#F2C38E');
const WHITE = new THREE.Color('#ffffff');
const SHAKE_TIME = 0.18;
type PieceModel = NonNullable<Structure['model']>;
type PieceBuilder = (k: BuildKit, depth: number) => THREE.Object3D;
/**
 * Every piece that isn't a wall or gate draws its own model (stations B18; power, lights and traps
 * B23). The farm's pieces (B42) come with the farming chunk after startup (`addPieceModels`); until
 * then such a piece shows as a plain slab.
 */
const PIECE_MODELS: Partial<Record<PieceModel, PieceBuilder>> = {
  workbench,
  sawhorse,
  kitchen,
  radio: radioBench,
  smoker,
  generator,
  solar: solarPanel,
  battery: batteryBank,
  floodlight,
  spikes: spikeStrip,
  barbed: barbedWire,
  tripwire,
  bed: gardenBed,
  garage: garageLift,
  dock: dockSlip,
  bunk,
};

let modelsAdded = 0;
/** More piece models, loaded after startup (B42). Emit `base/changed` after, so pieces rebuild. */
export function addPieceModels(models: Partial<Record<PieceModel, PieceBuilder>>): void {
  Object.assign(PIECE_MODELS, models);
  modelsAdded++;
}
const slab: PieceBuilder = (k, depth) => k.mesh(new THREE.BoxGeometry(1.8, 0.25, depth * 0.9).translate(0, 0.125, 0), '#7a6a52');

/** One baked model drawn once per wall segment (a few instanced draws for every wall). */
class SegmentBatch {
  readonly group = new THREE.Group();
  private readonly meshes: THREE.InstancedMesh[] = [];

  constructor(model: THREE.Object3D, count: number) {
    bakeStatic(model).traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      addDither(o.material as THREE.Material); // see-through when between Rook and the camera (B30)
      const m = new THREE.InstancedMesh(o.geometry, o.material, count);
      m.castShadow = o.castShadow;
      m.receiveShadow = o.receiveShadow;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.setColorAt(0, WHITE);
      this.meshes.push(m);
      this.group.add(m);
    });
  }

  set(i: number, matrix: THREE.Matrix4, color: THREE.Color): void {
    for (const m of this.meshes) {
      m.setMatrixAt(i, matrix);
      m.setColorAt(i, color);
    }
  }

  /** Draw only the first `n` instances (the walls that exist so far). */
  setCount(n: number): void {
    for (const m of this.meshes) m.count = n;
  }

  flush(): void {
    for (const m of this.meshes) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
    }
  }
}

export interface BaseVisuals {
  update(dt: number): void;
  dispose(): void;
}

/**
 * Draws the base (B10): barricades darken as they take damage and shudder when hit, break into
 * rubble with a burst of splinters, and stand again when rebuilt. Walls are two instanced batches (standing and broken), so 18 segments cost a
 * handful of draws.
 */
export function createBaseVisuals(
  scene: THREE.Scene,
  sim: Simulation,
  base: BaseHandle,
  groundHeight: (x: number, z: number) => number,
  /** Tint per structure id (the tier's colour, B17). */
  tints: Readonly<Record<string, string>> = {},
  /** Pieces and their models (stations B18; power, lights, traps B23): drawn as themselves, not as barricades. */
  stations: Readonly<Record<string, { model: PieceModel; depth: number }>> = {},
): BaseVisuals {
  const kit = new BuildKit('base-visuals');
  const { walls } = base;
  const n = MAX_WALLS;
  const standing = new SegmentBatch(barricade(kit, 2), n);
  const rubble = new SegmentBatch(barricadeRubble(kit, 2), n);
  const tint = new Map(Object.entries(tints).map(([id, hex]) => [id, new THREE.Color(hex)]));
  const splinters = new ParticlePool(160, groundHeight);
  const root = new THREE.Group();
  root.name = 'base';
  root.add(standing.group, rubble.group, splinters.mesh);
  /**
   * Every standing piece (stations, power, lights, traps) in one batch, rebuilt only when the set
   * changes (B23: a base with a dozen pieces would cost a few draws each otherwise).
   */
  let pieces: THREE.Group | null = null;
  let piecesKey = '';
  const rebuildPieces = () => {
    const shown: number[] = [];
    for (let i = 0; i < walls.box.length; i++)
      if (walls.station[i] === 1 && walls.exists[i] === 1 && walls.active[i] === 1 && stations[walls.structure[i] ?? '']) shown.push(i);
    const key = `${modelsAdded}|${shown.map((i) => `${i}:${walls.structure[i]}`).join(',')}`;
    if (key === piecesKey) return;
    piecesKey = key;
    if (pieces) {
      root.remove(pieces);
      // Geometries and the batch's own materials; the grain texture is shared with the walls.
      pieces.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      });
      pieces = null;
    }
    if (shown.length === 0) return;
    const g = new THREE.Group();
    for (const i of shown) {
      const def = stations[walls.structure[i] ?? ''],
        b = walls.box[i];
      if (!def || !b) continue;
      kit.reseed(`piece-${walls.structure[i]}`); // the same piece always looks the same
      const o = (PIECE_MODELS[def.model] ?? slab)(kit, def.depth);
      o.position.set(b.x, groundHeight(b.x, b.z), b.z);
      o.rotation.y = b.rot;
      g.add(o);
    }
    pieces = bakeStatic(g, { coarse: true });
    ditherAll(pieces);
    pieces.name = 'base-pieces';
    root.add(pieces);
  };
  scene.add(root);

  const rng = new Rng('base-fx');
  const shake = new Float32Array(n);
  const m = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    p = new THREE.Vector3(),
    s = new THREE.Vector3(),
    zero = new THREE.Matrix4().makeScale(0, 0, 0),
    up = new THREE.Vector3(0, 1, 0),
    side = new THREE.Vector3(1, 0, 0),
    tilt = new THREE.Quaternion(),
    c = new THREE.Color();
  let dirty = true;

  const burst = (x: number, z: number, count: number, speed: number) => {
    for (let i = 0; i < count; i++) {
      const a = rng.range(-Math.PI, Math.PI),
        v = rng.range(0.4, speed);
      const shadeK = rng.range(0.8, 1.15);
      splinters.spawn(
        x,
        rng.range(0.4, 1.3),
        z,
        Math.sin(a) * v,
        rng.range(0.8, 2.6),
        Math.cos(a) * v,
        rng.range(0.6, 1.1),
        rng.range(0.04, 0.09),
        SPLINTER[0] * shadeK,
        SPLINTER[1] * shadeK,
        SPLINTER[2] * shadeK,
      );
    }
  };
  sim.events.on('base/wallHit', (e) => {
    shake[e.wall] = SHAKE_TIME;
    const b = walls.box[e.wall];
    if (b) burst((b.x * 2 + e.x) / 3, (b.z * 2 + e.z) / 3, 5, 1.6);
    dirty = true;
  });
  sim.events.on('base/wallBroken', (e) => {
    burst(e.x, e.z, 28, 3);
    dirty = true;
  });
  sim.events.on('base/wallRebuilt', () => (dirty = true));
  sim.events.on('base/changed', () => (dirty = true));

  const place = (i: number, b: BoxCollider) => {
    const t = shake[i] ?? 0;
    const k = t > 0 ? Math.sin(t * 70) * t * 0.35 : 0;
    p.set(b.x - Math.sin(b.rot) * k * 0.3, groundHeight(b.x, b.z), b.z - Math.cos(b.rot) * k * 0.3);
    q.setFromAxisAngle(up, b.rot).multiply(tilt.setFromAxisAngle(side, k * 0.25));
    m.compose(p, q, s.set(b.hw, 1, 1));
    const health = (walls.hp[i] ?? 0) / (walls.max[i] ?? 1);
    c.copy(DAMAGED).lerp(WHITE, 0.35 + 0.65 * health);
    c.multiply(tint.get(walls.structure[i] ?? '') ?? (walls.gate[i] ? GATE : WHITE));
    const station = walls.station[i] === 1;
    if (!walls.exists[i] || (station && walls.active[i])) {
      standing.set(i, zero, WHITE);
      rubble.set(i, zero, WHITE);
    } else if (walls.active[i]) {
      standing.set(i, m, c);
      rubble.set(i, zero, WHITE);
    } else {
      standing.set(i, zero, WHITE);
      rubble.set(i, m, WHITE);
    }
  };

  return {
    update(dt) {
      for (let i = 0; i < walls.box.length; i++) {
        const t = shake[i] ?? 0;
        if (t <= 0) continue;
        shake[i] = Math.max(0, t - dt);
        dirty = true;
      }
      // Repair raises HP every tick: cheap enough to re-place every segment while it happens.
      if (dirty || base.repairing() >= 0) {
        const count = Math.min(walls.box.length, MAX_WALLS);
        walls.box.slice(0, count).forEach((b, i) => place(i, b));
        standing.setCount(count);
        rubble.setCount(count);
        standing.flush();
        rubble.flush();
        rebuildPieces();
        dirty = false;
      }
      splinters.update(dt);
    },
    dispose() {
      scene.remove(root);
      disposeObject(root);
      splinters.dispose();
    },
  };
}
