import * as THREE from 'three';
import { compostBin, fieldPlot, greenhouse, oilPress, scarecrow, seedStore, sprinkler } from '../../assets/builders/farm';
import { gardenBed } from '../../assets/builders/stations';
import type { BaseHandle } from '../../sim/base';
import type { Farming } from '../../sim/farming';
import { addPieceModels } from './base';

/** Plants a plot can show (a field's 18, B42). */
const SPOTS = 18;
/** Beds drawn at most (instances are allocated for this many). */
const MAX_BEDS = 24;
/** Each stage's size (sprout, young, grown, ready). */
const SCALE = [0.32, 0.6, 0.88, 1];
/** Raindrops on Medium and High (none on Low and phones). */
const DROPS = 700;
/** The box of rain around the camera's focus, metres. */
const RAIN_W = 34,
  RAIN_H = 16;

/** One low-poly plant per crop, about 1 m tall at full size; the ready colour tints it at stage 3. */
function plantGeometry(crop: string): THREE.BufferGeometry {
  if (crop === 'corn') return new THREE.ConeGeometry(0.16, 1.5, 5, 1).translate(0, 0.75, 0);
  if (crop === 'pumpkin') return new THREE.SphereGeometry(0.24, 7, 5).scale(1, 0.75, 1).translate(0, 0.18, 0);
  if (crop === 'potato') return new THREE.IcosahedronGeometry(0.2, 0).scale(1, 1.1, 1).translate(0, 0.2, 0);
  if (crop === 'sunflower') return new THREE.CylinderGeometry(0.2, 0.03, 1.7, 6).translate(0, 0.85, 0); // a stalk under a broad head
  if (crop === 'wheat') return new THREE.ConeGeometry(0.1, 0.9, 4, 1).translate(0, 0.45, 0);
  if (crop === 'flax') return new THREE.ConeGeometry(0.08, 0.8, 4, 1).translate(0, 0.4, 0);
  if (crop === 'herbs') return new THREE.DodecahedronGeometry(0.16, 0).scale(1, 0.8, 1).translate(0, 0.14, 0);
  return new THREE.IcosahedronGeometry(0.17, 0).scale(1, 0.7, 1).translate(0, 0.12, 0); // lettuce
}
const GREEN = new THREE.Color('#5d9a3a');
const RIPE: Record<string, string> = {
  lettuce: '#7fc24e',
  potato: '#4e7f34',
  corn: '#d8b04a',
  pumpkin: '#e0782a',
  sunflower: '#e8b92a',
  wheat: '#d9b45a',
  flax: '#7f8fc8',
  herbs: '#6f9a5a',
};

/**
 * Farming visuals (B28, mockup 27): the crops in every plot, one instanced mesh per crop (a bed's six
 * in two rows, a field's eighteen in three, B42; sized by stage, green until ready), and rain falling
 * around the camera on rainy days (Medium and High only). The farm's piece models (B42) come with it.
 * Loads in its own chunk.
 */
export function createFarmingFx(
  scene: THREE.Scene,
  base: BaseHandle,
  farm: Farming,
  ground: (x: number, z: number) => number,
  focus: () => { x: number; z: number } | null,
  rainOn: boolean,
): { update(dt: number): void } {
  // The farm's pieces (B42) are drawn by the base's renderer once they're here.
  addPieceModels({
    bed: gardenBed,
    field: fieldPlot,
    greenhouse,
    compost: compostBin,
    'oil-press': oilPress,
    'seed-store': seedStore,
    scarecrow: (k) => scarecrow(k),
    sprinkler: (k) => sprinkler(k),
  });
  const root = new THREE.Group();
  root.name = 'farming';
  scene.add(root);
  const meshes = new Map<string, THREE.InstancedMesh>();
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true });
  const meshFor = (crop: string) => {
    let m = meshes.get(crop);
    if (!m) {
      m = new THREE.InstancedMesh(plantGeometry(crop), mat, SPOTS * MAX_BEDS);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(SPOTS * MAX_BEDS * 3), 3);
      m.castShadow = true;
      m.name = `crops:${crop}`;
      m.frustumCulled = false;
      root.add(m);
      meshes.set(crop, m);
    }
    return m;
  };
  const m4 = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    p = new THREE.Vector3(),
    s = new THREE.Vector3(),
    up = new THREE.Vector3(0, 1, 0),
    c = new THREE.Color();
  let version = -1;

  /** Rebuilds every crop's instances (only when the beds change: planted, stage, harvest). */
  const rebuild = () => {
    const counts = new Map<string, number>();
    for (const i of farm.beds().slice(0, MAX_BEDS)) {
      const b = farm.bed(i);
      if (!b?.crop) continue;
      const box = base.walls.box[i];
      if (!box) continue;
      const m = meshFor(b.crop.id);
      let n = counts.get(b.crop.id) ?? 0;
      const k = SCALE[b.stage] ?? 1;
      c.copy(GREEN);
      if (b.stage === 3) c.set(RIPE[b.crop.id] ?? '#7fc24e');
      else if (b.water <= 0) c.lerp(new THREE.Color('#9a8a4a'), 0.5); // dry: yellowing
      // A bed: two rows of three; a field (B42): three rows of six.
      const perRow = b.plot.spots > 6 ? 6 : 3,
        rows = Math.ceil(b.plot.spots / perRow);
      for (let j = 0; j < Math.min(SPOTS, b.plants); j++) {
        const along = (((j % perRow) - (perRow - 1) / 2) * box.hw * 2) / perRow,
          across = ((Math.floor(j / perRow) - (rows - 1) / 2) * box.hd * 2) / rows;
        const x = box.x + Math.cos(box.rot) * along + Math.sin(box.rot) * across,
          z = box.z - Math.sin(box.rot) * along + Math.cos(box.rot) * across;
        p.set(x, ground(box.x, box.z) + 0.2, z);
        q.setFromAxisAngle(up, (i * 7 + j * 2.3) % (Math.PI * 2));
        s.setScalar(k);
        m.setMatrixAt(n, m4.compose(p, q, s));
        m.setColorAt(n, c);
        n++;
      }
      counts.set(b.crop.id, n);
    }
    for (const [crop, m] of meshes) {
      m.count = counts.get(crop) ?? 0;
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  };

  // Rain: short streaks falling in a box that follows the camera's focus.
  const drops = new Float32Array(DROPS * 6);
  const rainGeo = new THREE.BufferGeometry();
  const rainAttr = new THREE.BufferAttribute(drops, 3);
  rainGeo.setAttribute('position', rainAttr);
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: '#b8c8d8', transparent: true, opacity: 0.45 }));
  rain.frustumCulled = false;
  rain.visible = false;
  root.add(rain);
  const seedRain = () => {
    for (let i = 0; i < DROPS; i++) {
      const x = (Math.random() - 0.5) * RAIN_W,
        y = Math.random() * RAIN_H,
        z = (Math.random() - 0.5) * RAIN_W;
      drops.set([x, y, z, x - 0.05, y + 0.6, z], i * 6);
    }
  };
  seedRain();

  return {
    update(dt) {
      if (farm.version() !== version) [version] = [farm.version(), rebuild()];
      const raining = rainOn && farm.raining();
      rain.visible = raining;
      if (!raining) return;
      const f = focus();
      if (f) rain.position.set(f.x, ground(f.x, f.z), f.z);
      const fall = dt * 14;
      for (let i = 0; i < DROPS; i++) {
        const o = i * 6;
        let y = (drops[o + 1] ?? 0) - fall;
        if (y < 0) y += RAIN_H;
        drops[o + 1] = y;
        drops[o + 4] = y + 0.6;
      }
      rainAttr.needsUpdate = true;
    },
  };
}
