import * as THREE from 'three';
import { comfort } from '../comfort';
import { disposeObject } from '../dispose';
import { createBeamCone } from './beam';

/** What the stealth visuals read each frame. */
export interface StealthSource {
  /** Rook's position (interpolated) and facing, or null when there's no Rook. */
  rook(): { x: number; z: number; rot: number } | null;
  /** Flashlight on, and its beam length (m) and full angle (radians). */
  light(): { on: boolean; range: number; angle: number };
  /** How loud Rook is (noise radius, m). */
  loudness(): number;
  /** Zombies with something to show: position and 1 = "?" (suspicious), 2 = "!" (alerted). */
  markers(out: { x: number; z: number; level: 1 | 2 }[]): void;
}

const MAX_MARKERS = 48;
const MARKER_HEIGHT = 2.35;

function glyph(text: string, color: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = 'rgba(20, 24, 22, 0.78)';
  g.beginPath();
  g.arc(32, 32, 28, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = color;
  g.font = 'bold 44px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 32, 35);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** One instanced billboard per marker kind: every "?" is one draw, every "!" another. */
function markerBatch(text: string, color: string): THREE.InstancedMesh {
  const mat = new THREE.MeshBasicMaterial({ map: glyph(text, color), transparent: true, depthWrite: false, depthTest: false });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.55, 0.55), mat, MAX_MARKERS);
  mesh.count = 0;
  mesh.renderOrder = 10;
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * Stealth visuals (B15, GAME_PLAN §18): the flashlight (a spot light that's always in the scene, so
 * switching it never recompiles shaders, plus a faint beam), the noise ring at Rook's feet sized by
 * how loud he is, and "?" / "!" markers above zombies that are suspicious or alerted.
 */
export function createStealthVisuals(
  scene: THREE.Scene,
  src: StealthSource,
  groundHeight: (x: number, z: number) => number,
  /** The visible cone with dust (B66, Medium and up); else the faint flat beam. */
  dustyBeam = false,
): { update(dt: number, camera: THREE.Camera): { suspicious: number; alerted: number }; dispose(): void } {
  const root = new THREE.Group();
  root.name = 'stealth';
  scene.add(root);

  const spot = new THREE.SpotLight('#fff1d6', 0, 14, 0.35, 0.45, 1.4);
  spot.castShadow = false;
  root.add(spot, spot.target);
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#fff1d6',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const cone = dustyBeam ? createBeamCone() : null;
  const beam = cone?.mesh ?? new THREE.Mesh(new THREE.ConeGeometry(1, 1, 20, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2), beamMat);
  root.add(beam);

  const ringMat = new THREE.MeshBasicMaterial({ color: '#f2efe6', transparent: true, opacity: 0, depthWrite: false, depthTest: false }); // drawn on top: the ground undulates
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 48).rotateX(-Math.PI / 2), ringMat);
  ring.renderOrder = 5;
  root.add(ring);
  let ringR = 0;

  const question = markerBatch('?', '#f2c14b');
  const bang = markerBatch('!', '#ff6b3d');
  root.add(question, bang);
  const list: { x: number; z: number; level: 1 | 2 }[] = [];
  const m = new THREE.Matrix4(),
    p = new THREE.Vector3(),
    s = new THREE.Vector3(1, 1, 1);

  return {
    update(dt, camera) {
      const rook = src.rook();
      const l = src.light();
      const lit = !!rook && l.on;
      spot.intensity = lit ? 26 : 0;
      beamMat.opacity = lit ? 0.05 : 0;
      beam.visible = lit; // a faded-out beam would still cost a draw (B58)
      cone?.update(lit ? 0.16 : 0, dt, comfort.flash);
      if (rook) {
        const fx = Math.sin(rook.rot),
          fz = Math.cos(rook.rot);
        const y = groundHeight(rook.x, rook.z);
        spot.position.set(rook.x + fx * 0.3, y + 1.25, rook.z + fz * 0.3);
        spot.target.position.set(rook.x + fx * 6, y, rook.z + fz * 6);
        spot.distance = l.range;
        spot.angle = l.angle / 2;
        const len = l.range * (cone ? 0.85 : 0.7);
        beam.position.copy(spot.position);
        beam.scale.set(Math.tan(l.angle / 2) * len, Math.tan(l.angle / 2) * len, len);
        beam.lookAt(spot.target.position);
        // The noise ring eases toward how loud Rook is and fades when he's quiet.
        const target = src.loudness();
        ringR += (target - ringR) * Math.min(1, dt * (target > ringR ? 14 : 3));
        ringMat.opacity = Math.min(0.55, ringR / 6);
        ring.visible = ringR > 0.15;
        ring.position.set(rook.x, y + 0.06, rook.z);
        ring.scale.setScalar(Math.max(ringR, 0.01));
      }

      list.length = 0;
      src.markers(list);
      let q = 0,
        b = 0;
      for (const k of list) {
        const batch = k.level === 2 ? bang : question;
        const i = k.level === 2 ? b++ : q++;
        if (i >= MAX_MARKERS) continue;
        p.set(k.x, groundHeight(k.x, k.z) + MARKER_HEIGHT, k.z);
        m.compose(p, camera.quaternion, s); // faces the camera
        batch.setMatrixAt(i, m);
      }
      question.count = Math.min(q, MAX_MARKERS);
      bang.count = Math.min(b, MAX_MARKERS);
      question.instanceMatrix.needsUpdate = bang.instanceMatrix.needsUpdate = true;
      return { suspicious: question.count, alerted: bang.count };
    },
    dispose() {
      scene.remove(root);
      cone?.dispose();
      disposeObject(root);
    },
  };
}
