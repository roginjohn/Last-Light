import * as THREE from 'three';
import { armoredRig, bloaterRig, crawlerRig, screamerRig } from '../../assets/builders/roster';
import type { Content } from '../../content';
import type { Simulation } from '../../sim/simulation';
import type { RenderBridge } from '../bridge';
import { addLateZombieCrowds, type LateArchetype } from './zombies';

/** The late archetypes (B45, mockup 10): their builds, shirt tints and hero slots. */
const LATE: Record<string, LateArchetype> = {
  crawler: { build: crawlerRig, tints: ['#5A4A3E', '#4E4A40', '#5E5446'], heroes: 2 },
  screamer: { build: screamerRig, tints: ['#6B6A3E', '#5E5E3A', '#706A48'], heroes: 2 },
  bloater: { build: bloaterRig, tints: ['#7D8A55', '#6E7A4C'], heroes: 2 },
  armored: { build: armoredRig, tints: ['#5D6E80', '#6A5A4E', '#5E6A52'], heroes: 3 },
};

const MAX_RINGS = 4;
const MAX_CLOUDS = 6;
/** Seconds a shriek's ring takes to spread. */
const RING_TIME = 1.2;

interface Puff {
  mesh: THREE.Mesh;
  left: number;
  total: number;
}

/**
 * Roster visuals (B45): the crowds for the Crawler, the Screamer, the Bloater and the armored walker,
 * a ring spreading from a Screamer's shriek, and the Bloater's toxic cloud. Loads in its own chunk.
 */
export function createRosterFx(
  scene: THREE.Scene,
  bridge: RenderBridge,
  sim: Simulation,
  content: Content,
  ground: (x: number, z: number) => number,
): {
  update(dt: number): void;
  shriek(x: number, z: number, radius: number): void;
  cloud(x: number, z: number, r: number, seconds: number): void;
} {
  addLateZombieCrowds(bridge, sim, content, LATE);
  const root = new THREE.Group();
  root.name = 'roster';
  scene.add(root);

  const ringGeo = new THREE.RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2);
  const rings: (Puff & { radius: number })[] = Array.from({ length: MAX_RINGS }, () => {
    const mesh = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: '#f2e6c8', transparent: true, opacity: 0, depthWrite: false }),
    );
    mesh.visible = false;
    root.add(mesh);
    return { mesh, left: 0, total: RING_TIME, radius: 1 };
  });
  const cloudGeo = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  const clouds: Puff[] = Array.from({ length: MAX_CLOUDS }, () => {
    const mesh = new THREE.Mesh(
      cloudGeo,
      new THREE.MeshBasicMaterial({ color: '#a8c95a', transparent: true, opacity: 0, depthWrite: false }),
    );
    mesh.visible = false;
    root.add(mesh);
    return { mesh, left: 0, total: 1 };
  });
  const free = <T extends Puff>(list: T[]) => list.find((p) => p.left <= 0) ?? list.reduce((a, b) => (a.left < b.left ? a : b));

  return {
    shriek(x, z, radius) {
      const r = free(rings);
      r.left = r.total;
      r.radius = Math.min(radius, 30); // the ring shows the shriek; its full reach would leave the screen
      r.mesh.position.set(x, ground(x, z) + 0.15, z);
      r.mesh.visible = true;
    },
    cloud(x, z, radius, seconds) {
      const c = free(clouds);
      c.left = c.total = seconds;
      c.mesh.position.set(x, ground(x, z), z);
      c.mesh.scale.set(radius, radius * 0.55, radius);
      c.mesh.visible = true;
    },
    update(dt) {
      for (const r of rings) {
        if (r.left <= 0) continue;
        r.left -= dt;
        const t = 1 - Math.max(0, r.left) / r.total;
        r.mesh.scale.setScalar(1 + t * r.radius);
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - t);
        r.mesh.visible = r.left > 0;
      }
      for (const c of clouds) {
        if (c.left <= 0) continue;
        c.left -= dt;
        const k = Math.max(0, c.left) / c.total;
        (c.mesh.material as THREE.MeshBasicMaterial).opacity = 0.42 * Math.min(1, k * 3);
        c.mesh.rotation.y += dt * 0.3;
        c.mesh.visible = c.left > 0;
      }
    },
  };
}
