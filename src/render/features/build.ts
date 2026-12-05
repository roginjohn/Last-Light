import * as THREE from 'three';
import { comfort } from '../comfort';
import { barricade, BuildKit } from '../../assets';
import type { BoxCollider } from '../../sim/collision';
import { disposeObject } from '../dispose';

/** What the build visuals show each frame (null hides it). */
export interface BuildScene {
  /** Build mode is open. */
  open: boolean;
  /** The ghost piece's box and whether it can go there. */
  ghost: { box: BoxCollider; ok: boolean } | null;
  /** The wall under the cursor and the weakest wall (outlined). */
  target: BoxCollider | null;
  weakest: BoxCollider | null;
  /** Centre and radius of the build area (the grid is drawn inside it). */
  area: { x: number; z: number; radius: number };
}

/** A flat outline around a wall box, a little above the ground. */
function outline(color: string): THREE.LineLoop {
  const g = new THREE.BufferGeometry().setFromPoints(
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([x, z]) => new THREE.Vector3(x, 0, z)),
  );
  const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9, depthTest: false });
  const l = new THREE.LineLoop(g, m);
  l.renderOrder = 6;
  l.visible = false;
  return l;
}

const placeBox = (o: THREE.Object3D, b: BoxCollider, y: number, pad: number) => {
  o.position.set(b.x, y, b.z);
  o.rotation.set(0, b.rot, 0);
  o.scale.set(b.hw + pad, 1, b.hd + pad);
};

/**
 * Build mode visuals (B17, mockups 07 and 40): the ghost barricade (green where it fits, red where
 * it doesn't), the 1 m grid around home, and outlines on the wall under the cursor and the weakest
 * wall. Everything is hidden outside build mode.
 */
export function createBuildVisuals(
  scene: THREE.Scene,
  groundHeight: (x: number, z: number) => number,
): { update(s: BuildScene): void; dispose(): void } {
  const root = new THREE.Group();
  root.name = 'build';
  root.visible = false;
  scene.add(root);

  const ghostMat = new THREE.MeshBasicMaterial({ color: comfort.good, transparent: true, opacity: 0.45, depthWrite: false });
  const ghost = barricade(new BuildKit('build-ghost'), 2);
  ghost.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.material = ghostMat;
      o.castShadow = false;
    }
  });
  root.add(ghost);

  let grid: THREE.LineSegments | null = null;
  let gridKey = '';
  const target = outline('#f2efe6'),
    weakest = outline('#ff6b5a');
  root.add(target, weakest);

  /** Grid lines every metre inside the build area (rebuilt only if the area changes). */
  const ensureGrid = (a: BuildScene['area']) => {
    const key = `${a.x},${a.z},${a.radius}`;
    if (key === gridKey) return;
    gridKey = key;
    if (grid) {
      root.remove(grid);
      disposeObject(grid);
    }
    const pts: number[] = [];
    const r = Math.ceil(a.radius);
    for (let i = -r; i <= r; i++) {
      const w = Math.sqrt(Math.max(0, r * r - i * i));
      pts.push(a.x + i, 0, a.z - w, a.x + i, 0, a.z + w, a.x - w, 0, a.z + i, a.x + w, 0, a.z + i);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    grid = new THREE.LineSegments(
      g,
      new THREE.LineBasicMaterial({ color: '#f2efe6', transparent: true, opacity: 0.12, depthWrite: false }),
    );
    grid.position.y = groundHeight(a.x, a.z) + 0.03;
    root.add(grid);
  };

  return {
    update(s) {
      root.visible = s.open;
      if (!s.open) return;
      ensureGrid(s.area);
      ghost.visible = !!s.ghost;
      if (s.ghost) {
        const b = s.ghost.box;
        ghost.position.set(b.x, groundHeight(b.x, b.z), b.z);
        ghost.rotation.set(0, b.rot, 0);
        ghost.scale.set(b.hw, 1, Math.max(1, b.hd / 0.15)); // stations (B18) are deeper than a wall
        ghostMat.color.set(s.ghost.ok ? comfort.good : comfort.bad);
        ghostMat.wireframe = !s.ghost.ok; // a shape cue as well as the colour (B56)
      }
      for (const [line, box] of [
        [target, s.target],
        [weakest, s.weakest],
      ] as const) {
        line.visible = !!box;
        if (box) placeBox(line, box, groundHeight(box.x, box.z) + 0.05, 0.25);
      }
    },
    dispose() {
      scene.remove(root);
      disposeObject(root);
    },
  };
}
