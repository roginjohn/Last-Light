import type * as THREE from 'three';

/**
 * Where a frame's draw calls go (B58, docs/PERFORMANCE.md): over the next few rendered frames,
 * counts each draw by the nearest named object above the mesh, the main pass and the shadow passes
 * apart ("name · shadow"), and returns the average per frame. An empty instanced mesh is counted
 * though it draws nothing. Dev only, behind `?debug=1`.
 */
export function drawBreakdown(scene: THREE.Scene, frame: () => number, frames = 4): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  const restore: (() => void)[] = [];
  const count = (key: string) => (counts[key] = (counts[key] ?? 0) + 1);
  scene.traverse((o) => {
    const drawable = o as THREE.Object3D & { isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
    if (!drawable.isMesh && !drawable.isPoints && !drawable.isLine && !drawable.isSprite) return;
    const key = label(o);
    const { onBeforeRender, onBeforeShadow } = o;
    o.onBeforeRender = function (...a) {
      count(key);
      onBeforeRender.apply(this, a);
    };
    o.onBeforeShadow = function (...a) {
      count(`${key} · shadow`);
      onBeforeShadow.apply(this, a);
    };
    restore.push(() => Object.assign(o, { onBeforeRender, onBeforeShadow }));
  });
  // Counting starts between frames; it stops in an animation frame once `frames` more have rendered,
  // and divides by however many did (the game's frame counter says).
  const f0 = frame();
  return new Promise((done) => {
    const tick = () => {
      const n = frame() - f0;
      if (n < frames) return void requestAnimationFrame(tick);
      for (const r of restore) r();
      const avg = Object.entries(counts).map(([k, c]) => [k, Math.round((c / n) * 10) / 10] as const);
      done(Object.fromEntries(avg.sort((a, b) => b[1] - a[1])));
    };
    requestAnimationFrame(tick);
  });
}

/** The nearest name on the way up (the mesh's own first), with its kind when the mesh is instanced. */
function label(o: THREE.Object3D): string {
  let at: THREE.Object3D | null = o;
  while (at && !at.name) at = at.parent;
  const name = at?.name || '(unnamed)';
  return (o as THREE.InstancedMesh).isInstancedMesh ? `${name} [instanced]` : name;
}
