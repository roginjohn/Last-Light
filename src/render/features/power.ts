import * as THREE from 'three';
import {
  barbedWire,
  batteryBank,
  floodlight,
  FLOODLIGHT_HEIGHT,
  generator,
  solarPanel,
  spikeStrip,
  tripwire,
} from '../../assets/builders/power';
import { addPieceModels } from './base';
import type { BaseHandle } from '../../sim/base';
import type { Power } from '../../sim/power';
import type { Traps } from '../../sim/traps';
import type { QualityPreset } from '../quality';

const CABLE = new THREE.Color('#1E1F20');
const SPENT = new THREE.Color('#D0643C');
const MAX_GLOWS = 64;

export interface PowerVisuals {
  /** Per frame, with the camera's focus (the nearest lit floodlights get the real spot lights). */
  update(focus: { x: number; z: number } | null): void;
  dispose(): void;
}

/**
 * Draws power and traps (B23): cables on the ground between wired pieces, a pool of spot lights for
 * the lit floodlights nearest the camera (a pool per quality tier, grown as floodlights are built,
 * `floodShadows` of them shadowed, so nightfall never recompiles the lighting), a warm glow on the ground under every lit
 * floodlight (the ones without a spot still read as lit), and an orange ring around each trap that
 * needs rearming.
 */
export function createPowerVisuals(
  scene: THREE.Scene,
  base: BaseHandle,
  power: Power,
  traps: Traps,
  preset: QualityPreset,
  groundHeight: (x: number, z: number) => number,
  radius: (wall: number) => number,
): PowerVisuals {
  // The power and trap pieces' models come with this chunk (B63: out of startup).
  addPieceModels({
    generator,
    solar: solarPanel,
    battery: batteryBank,
    floodlight,
    spikes: spikeStrip,
    barbed: barbedWire,
    tripwire,
  });
  const lampHeight = FLOODLIGHT_HEIGHT;
  const W = base.walls;
  const root = new THREE.Group();
  root.name = 'power';
  scene.add(root);

  // Cables: one merged strip mesh, rebuilt when the wiring changes.
  const cableMat = new THREE.MeshStandardMaterial({ color: CABLE, roughness: 0.8 });
  let cables: THREE.Mesh | null = null;

  // Spot lights: a pool that grows (never shrinks) with the floodlights built, up to the tier's cap.
  // Lights cost every pixel even when dark, so a base without floodlights has none; adding one
  // recompiles the lighting once, while building, never at nightfall.
  const spots: THREE.SpotLight[] = [];
  const growSpots = (floodlights: number) => {
    while (spots.length < Math.min(preset.floodSpots, floodlights)) {
      const s = new THREE.SpotLight('#FFE7B0', 0, 14, 1.0, 0.55, 1.4);
      s.castShadow = preset.shadows && spots.length < preset.floodShadows;
      if (s.castShadow) {
        s.shadow.mapSize.set(512, 512);
        s.shadow.autoUpdate = false;
      }
      root.add(s, s.target);
      spots.push(s);
    }
  };

  // Ground glows (every lit floodlight) and spent-trap rings: instanced, additive / flat.
  const glow = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: '#FFE2A0',
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    MAX_GLOWS,
  );
  glow.count = 0;
  glow.renderOrder = 2;
  const rings = new THREE.InstancedMesh(
    new THREE.RingGeometry(0.9, 1.05, 28).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: SPENT, transparent: true, opacity: 0.85, depthWrite: false }),
    64,
  );
  rings.count = 0;
  root.add(glow, rings);

  const m = new THREE.Matrix4(),
    p = new THREE.Vector3(),
    q = new THREE.Quaternion(),
    s = new THREE.Vector3();
  let seenPower = -1,
    seenTraps = -1;

  const buildCables = () => {
    if (cables) {
      root.remove(cables);
      cables.geometry.dispose();
      cables = null;
    }
    const pairs = power.cables();
    if (pairs.length === 0) return;
    const pos: number[] = [];
    for (const [a, b] of pairs) {
      const A = W.box[a],
        B = W.box[b];
      if (!A || !B) continue;
      const dx = B.x - A.x,
        dz = B.z - A.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * 0.025,
        nz = (dx / len) * 0.025;
      const y0 = groundHeight(A.x, A.z) + 0.03,
        y1 = groundHeight(B.x, B.z) + 0.03;
      pos.push(A.x + nx, y0, A.z + nz, B.x + nx, y1, B.z + nz, B.x - nx, y1, B.z - nz);
      pos.push(A.x + nx, y0, A.z + nz, B.x - nx, y1, B.z - nz, A.x - nx, y0, A.z - nz);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    cables = new THREE.Mesh(g, cableMat);
    cables.receiveShadow = true;
    root.add(cables);
  };

  const buildRings = () => {
    let n = 0;
    for (let i = 0; i < W.box.length && n < rings.instanceMatrix.count; i++) {
      const b = W.box[i];
      if (!b || !W.exists[i] || !W.active[i] || base.kindOf(i) !== 'trap' || traps.uses(i) > 0) continue;
      p.set(b.x, groundHeight(b.x, b.z) + 0.04, b.z);
      m.compose(p, q.identity(), s.set(b.hw + 0.3, 1, b.hw + 0.3));
      rings.setMatrixAt(n++, m);
    }
    rings.count = n;
    rings.instanceMatrix.needsUpdate = true;
  };

  const lights = () => {
    const out: number[] = [];
    for (let i = 0; i < W.box.length; i++) if (power.lit(i)) out.push(i);
    return out;
  };

  return {
    update(focus) {
      if (power.version() !== seenPower) {
        seenPower = power.version();
        buildCables();
        let floods = 0;
        for (let i = 0; i < W.box.length; i++) if (W.exists[i] && base.kindOf(i) === 'light') floods++;
        growSpots(floods);
        for (const sp of spots) if (sp.castShadow) sp.shadow.needsUpdate = true;
      }
      if (traps.version() !== seenTraps) {
        seenTraps = traps.version();
        buildRings();
      }
      const lit = lights();
      // Ground glows under every lit floodlight.
      glow.count = Math.min(lit.length, MAX_GLOWS);
      lit.slice(0, MAX_GLOWS).forEach((w, k) => {
        const b = W.box[w];
        if (!b) return;
        const r = radius(w);
        p.set(b.x, groundHeight(b.x, b.z) + 0.05, b.z);
        m.compose(p, q.identity(), s.set(r, 1, r));
        glow.setMatrixAt(k, m);
      });
      glow.instanceMatrix.needsUpdate = true;
      // Real spots for the nearest ones.
      const fx = focus?.x ?? base.home.x,
        fz = focus?.z ?? base.home.z;
      const near = lit
        .map((w) => ({ w, d: Math.hypot((W.box[w]?.x ?? 0) - fx, (W.box[w]?.z ?? 0) - fz) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, spots.length);
      spots.forEach((sp, k) => {
        const n = near[k];
        const b = n ? W.box[n.w] : undefined;
        if (!n || !b) {
          sp.intensity = 0;
          return;
        }
        if (sp.castShadow && sp.userData.wall !== n.w) sp.shadow.needsUpdate = true; // moved: redraw its (static) shadows
        sp.userData.wall = n.w;
        const gy = groundHeight(b.x, b.z);
        sp.position.set(b.x, gy + lampHeight, b.z);
        sp.target.position.set(b.x, gy, b.z);
        sp.distance = lampHeight + radius(n.w) + 2;
        sp.angle = Math.atan(radius(n.w) / lampHeight);
        sp.intensity = 60;
        sp.target.updateMatrixWorld();
      });
    },
    dispose() {
      scene.remove(root);
      cables?.geometry.dispose();
      cableMat.dispose();
      for (const im of [glow, rings]) {
        im.geometry.dispose();
        (im.material as THREE.Material).dispose();
        im.dispose();
      }
      for (const sp of spots) sp.dispose();
    },
  };
}
