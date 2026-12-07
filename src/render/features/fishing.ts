import * as THREE from 'three';
import type { Fishing } from '../../sim/fishing';
import type { Simulation } from '../../sim/simulation';
import { BuildKit } from '../../assets';
import { cleaningTable, fishTrap } from '../../assets/builders/farm';
import { smoker } from '../../assets/builders/stations';
import { addPieceModels } from './base';
import { rodTip } from './player';

/** Points along the line (it sags between the rod tip and the bobber). */
const SEGMENTS = 12;

/**
 * Fishing visuals (B27, mockup 28): the rod in Rook's hand (the player visual draws it), the line
 * from its tip to a red-and-white bobber that bobs on the surface, dips on a bite and jerks while
 * a fish fights; a ring spreads where it lands and on a bite. Loads in its own chunk.
 */
export function createFishingFx(
  scene: THREE.Scene,
  sim: Simulation,
  fishing: Fishing,
  rook: number,
  surface: (x: number, z: number) => number,
): { update(dt: number): void } {
  // The cleaning table's model comes with fishing (B43).
  addPieceModels({ 'cleaning-table': cleaningTable, smoker });
  const root = new THREE.Group();
  root.name = 'fishing';
  root.visible = false;
  scene.add(root);
  // Fish traps (B43): a float over a cage where each is set, bobbing; rebuilt when they change.
  const kit = new BuildKit('fish-traps');
  const traps = new THREE.Group();
  traps.name = 'fish-traps';
  scene.add(traps);
  let trapsKey = '';
  const drawTraps = (t: number) => {
    const list = fishing.gear.traps();
    const key = list.map((x) => `${x.x.toFixed(1)},${x.z.toFixed(1)}`).join('|');
    if (key !== trapsKey) {
      trapsKey = key;
      traps.clear();
      for (let i = 0; i < list.length; i++) traps.add(fishTrap(kit));
    }
    list.forEach((x, i) => traps.children[i]?.position.set(x.x, surface(x.x, x.z) + Math.sin(t * 1.7 + i) * 0.04, x.z));
  };
  const pts = new Float32Array((SEGMENTS + 1) * 3);
  const lineGeo = new THREE.BufferGeometry();
  const attr = new THREE.BufferAttribute(pts, 3);
  lineGeo.setAttribute('position', attr);
  const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: '#e8e2d0', transparent: true, opacity: 0.8 }));
  line.frustumCulled = false;
  const bobber = new THREE.Group();
  const top = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#d8352a' }),
  );
  const bottom = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#f2f0ea' }),
  );
  bobber.add(top, bottom);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.85, 1, 24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }),
  );
  ring.renderOrder = 3;
  root.add(line, bobber, ring);

  let t = 0,
    splash = 0;
  const splashAt = () => (splash = 1);
  sim.events.on('fishing/cast', splashAt);
  sim.events.on('fishing/bite', splashAt);
  const T = sim.c.Transform;
  const tip = new THREE.Vector3(),
    end = new THREE.Vector3();

  return {
    update(dt) {
      const b = fishing.bobber();
      const state = fishing.state();
      t += dt;
      drawTraps(t);
      root.visible = b !== null;
      if (!b) return;
      // The rod's tip: in front of Rook, up high.
      const rx = T.x[rook] ?? 0,
        rz = T.z[rook] ?? 0,
        rot = T.rot[rook] ?? 0;
      if (!rodTip(sim, tip)) tip.set(rx + Math.sin(rot) * 1.5, (T.y[rook] ?? 0) + 2.3, rz + Math.cos(rot) * 1.5);
      const y = surface(b.x, b.z);
      const fight = fishing.fight();
      const jerk = fight ? Math.sin(t * 22) * 0.04 * (0.5 + fight.tension) : 0;
      const dip = state === 'bite' ? -0.08 + Math.sin(t * 18) * 0.05 : state === 'fight' ? -0.06 : Math.sin(t * 2.4) * 0.025;
      end.set(b.x + jerk, y + dip, b.z + jerk * 0.5);
      bobber.position.copy(end);
      // The line: a sagging curve, tighter while a fish pulls.
      const sag = fight ? 0.3 * (1 - fight.tension) : 0.6;
      for (let i = 0; i <= SEGMENTS; i++) {
        const k = i / SEGMENTS;
        pts[i * 3] = tip.x + (end.x - tip.x) * k;
        pts[i * 3 + 1] = tip.y + (end.y - tip.y) * k - Math.sin(k * Math.PI) * sag;
        pts[i * 3 + 2] = tip.z + (end.z - tip.z) * k;
      }
      attr.needsUpdate = true;
      splash = Math.max(0, splash - dt * 1.2);
      ring.position.set(b.x, y + 0.02, b.z);
      ring.scale.setScalar(0.2 + (1 - splash) * 0.8);
      (ring.material as THREE.MeshBasicMaterial).opacity = splash * 0.6;
    },
  };
}
