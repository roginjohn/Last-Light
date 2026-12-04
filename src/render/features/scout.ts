import * as THREE from 'three';
import type { DogRig } from '../../assets/builders/dog';
import { DOG_MODE_CLIP } from '../../assets/clips/dog';
import type { Content } from '../../content';
import type { Scavenge } from '../../sim/scavenge';
import type { Scout } from '../../sim/scout';
import type { Simulation } from '../../sim/simulation';
import { DogPoser } from '../anim/dogPose';
import type { VisualUpdate } from '../bridge';
import { skinRig } from '../skinnedRig';

interface ScoutAnim {
  rig: DogRig;
  poser: DogPoser;
  time: number;
}

/**
 * Scout's model (B24): the segmented dog (built by `build`, from the startup bundle, so this chunk
 * shares nothing with it but three.js), posed by his clips.
 */
export function scoutVisual(build: () => DogRig): () => THREE.Object3D {
  return () => {
    const rig = build();
    skinRig(rig.root);
    rig.root.userData.anim = { rig, poser: new DogPoser(rig), time: -1 } satisfies ScoutAnim;
    rig.root.userData.character = 'scout';
    return rig.root;
  };
}

/** Plays the clip for what Scout is doing; gaits run faster as he does. */
export function scoutAnimation(sim: Simulation, scout: Scout, content: Content): VisualUpdate {
  const rules = content.balance.scout;
  return (obj, eid, time) => {
    const a = obj.userData.anim as ScoutAnim | undefined;
    if (!a) return;
    const dt = a.time < 0 ? 0 : Math.min(0.1, Math.max(0, time - a.time));
    a.time = time;
    const mode = scout.mode();
    a.poser.play(DOG_MODE_CLIP[mode] ?? 'stand');
    const speed = Math.hypot(sim.c.Velocity.x[eid] ?? 0, sim.c.Velocity.z[eid] ?? 0);
    const gait = mode === 'run' ? speed / rules.run : mode === 'walk' || mode === 'limp' ? speed / rules.walk : 1;
    a.poser.update(dt, Math.max(0.4, Math.min(1.6, gait || 1)));
  };
}

const MAX_MARKS = 32;
const MAX_BARKS = 4;

export interface ScoutFx {
  update(dt: number): void;
  dispose(): void;
}

/**
 * What Scout tells you on screen (B24, mockup 17): a bobbing amber marker over each site his nose
 * marks, and a "WOOF!" over him when he barks.
 */
export function createScoutFx(
  scene: THREE.Scene,
  sim: Simulation,
  scout: Scout,
  scavenge: () => Scavenge | undefined,
  groundHeight: (x: number, z: number) => number,
): ScoutFx {
  const root = new THREE.Group();
  root.name = 'scout-fx';
  scene.add(root);
  const markers = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.16, 0).scale(1, 1.5, 1),
    new THREE.MeshBasicMaterial({ color: '#F2B544', transparent: true, opacity: 0.9, depthWrite: false }),
    MAX_MARKS,
  );
  markers.count = 0;
  markers.renderOrder = 3;
  root.add(markers);

  // "WOOF!": a few sprites sharing one canvas texture.
  const tex = woofTexture();
  const barks = Array.from({ length: MAX_BARKS }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }));
    s.scale.set(1.1, 0.45, 1);
    s.visible = false;
    s.renderOrder = 4;
    root.add(s);
    return { s, life: 0 };
  });
  let next = 0;
  sim.events.on('scout/bark', (e) => {
    const b = barks[next++ % MAX_BARKS];
    if (!b) return;
    b.life = 0.8;
    b.s.position.set(e.x, groundHeight(e.x, e.z) + 1.2, e.z);
    b.s.visible = true;
  });

  const m = new THREE.Matrix4(),
    p = new THREE.Vector3(),
    q = new THREE.Quaternion(),
    one = new THREE.Vector3(1, 1, 1);
  let t = 0;
  return {
    update(dt) {
      t += dt;
      const sites = scavenge()?.sites ?? [];
      const list = scout.found() ? scout.marks() : [];
      markers.count = Math.min(list.length, MAX_MARKS);
      list.slice(0, MAX_MARKS).forEach((i, k) => {
        const s = sites[i];
        if (!s) return;
        p.set(s.x, groundHeight(s.x, s.z) + 1.6 + Math.sin(t * 3 + i) * 0.1, s.z);
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, t * 1.5);
        markers.setMatrixAt(k, m.compose(p, q, one));
      });
      markers.instanceMatrix.needsUpdate = true;
      for (const b of barks) {
        if (b.life <= 0) continue;
        b.life -= dt;
        b.s.position.y += dt * 0.6;
        (b.s.material as THREE.SpriteMaterial).opacity = Math.min(1, b.life * 2);
        b.s.visible = b.life > 0;
      }
    },
    dispose() {
      scene.remove(root);
      markers.geometry.dispose();
      (markers.material as THREE.Material).dispose();
      markers.dispose();
      for (const b of barks) b.s.material.dispose();
      tex?.dispose();
    },
  };
}

/** "WOOF!" in the HUD's amber, drawn once (absent outside the browser). */
function woofTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.font = '800 64px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(20, 22, 20, 0.8)';
  ctx.strokeText('WOOF!', 128, 50);
  ctx.fillStyle = '#F2C35A';
  ctx.fillText('WOOF!', 128, 50);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
