import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../content';
import { gripOf, wieldables } from '../../sim/player/held';
import { BuildKit } from '../kit';
import { heldModel } from './held';

/** Triangles drawn by a model. */
function triangles(o: THREE.Object3D): number {
  let n = 0;
  o.traverse((m) => {
    if (!(m instanceof THREE.Mesh)) return;
    const g = m.geometry as THREE.BufferGeometry;
    n += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  });
  return n;
}

describe('held-item models (B63)', () => {
  const kit = new BuildKit('held-test');

  it('every wieldable item has a grip and a model under 150 triangles', () => {
    const ids = wieldables(CONTENT);
    expect(ids.length).toBeGreaterThan(15);
    const sizes: Record<string, number> = {};
    for (const id of ids) {
      const grip = gripOf(CONTENT, id);
      expect(grip, id).not.toBeNull();
      const model = heldModel(kit, id, grip ?? 'blunt');
      expect(model, `${id} has no model`).not.toBeNull();
      if (model) sizes[id] = triangles(model);
    }
    for (const [id, n] of Object.entries(sizes)) expect(n, id).toBeLessThan(150);
  });

  it('a rod knows where its line starts; nothing else has one', () => {
    for (const id of ['improvised-rod', 'fiberglass-rod', 'carbon-rod']) expect(heldModel(kit, id, 'rod')?.userData.rodLength).toBe(1.9);
    expect(heldModel(kit, 'machete', 'blade')?.userData.rodLength).toBeUndefined();
    expect(heldModel(kit, 'no-such-item', 'blunt')).toBeNull();
  });
});
