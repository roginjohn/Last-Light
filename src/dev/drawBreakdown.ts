import type * as THREE from 'three';

/**
 * Where a frame's draw calls go (B58, docs/PERFORMANCE.md): for the next frame, counts each draw by
 * the nearest named object above the mesh (a mesh drawn into a shadow map counts again, as it costs
 * again). Dev only, behind `?debug=1`.
 */
export function drawBreakdown(scene: THREE.Scene): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  const restore: (() => void)[] = [];
  scene.traverse((o) => {
    const drawable = o as THREE.Object3D & { isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
    if (!drawable.isMesh && !drawable.isPoints && !drawable.isLine && !drawable.isSprite) return;
    const key = label(o);
    const before = o.onBeforeRender;
    o.onBeforeRender = function (...a) {
      counts[key] = (counts[key] ?? 0) + 1;
      before.apply(this, a);
    };
    restore.push(() => (o.onBeforeRender = before));
  });
  return new Promise((done) =>
    requestAnimationFrame(() =>
      // One whole frame between the two callbacks: the counts are that frame's.
      requestAnimationFrame(() => {
        for (const r of restore) r();
        done(Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1])));
      }),
    ),
  );
}

/** The nearest name on the way up (the mesh's own first), with its kind when the mesh is instanced. */
function label(o: THREE.Object3D): string {
  let at: THREE.Object3D | null = o;
  while (at && !at.name) at = at.parent;
  const name = at?.name || '(unnamed)';
  return (o as THREE.InstancedMesh).isInstancedMesh ? `${name} [instanced]` : name;
}
