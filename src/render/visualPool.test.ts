import { addComponent } from 'bitecs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Simulation } from '../sim/simulation';
import { RenderBridge } from './bridge';
import { VisualPool } from './visualPool';

const CAMERA = new THREE.PerspectiveCamera();
const box = () => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
const must = <T>(v: T | null | undefined): T => {
  if (v == null) throw new Error('expected a value');
  return v;
};

describe('VisualPool', () => {
  it('reuses released visuals instead of building new ones', () => {
    const pool = new VisualPool();
    let built = 0;
    pool.register('crate', () => (built++, box()));
    const a = must(pool.acquire('crate'));
    pool.release(a);
    expect(pool.acquire('crate')).toBe(a);
    expect(built).toBe(1);
    expect(pool.acquire('unknown')).toBeNull();
  });

  it('prewarms, counts and rejects foreign objects and duplicate kinds', () => {
    const pool = new VisualPool();
    pool.register('crate', box);
    pool.prewarm('crate', 3);
    expect(pool.stats).toEqual({ created: 3, free: 3 });
    pool.acquire('crate');
    expect(pool.stats).toEqual({ created: 3, free: 2 });
    expect(() => pool.release(new THREE.Object3D())).toThrow(/did not create/);
    expect(() => pool.register('crate', box)).toThrow(/twice/);
  });

  it('release removes the visual from the scene', () => {
    const pool = new VisualPool();
    pool.register('crate', box);
    const scene = new THREE.Scene();
    const v = must(pool.acquire('crate'));
    scene.add(v);
    pool.release(v);
    expect(v.parent).toBeNull();
  });
});

describe('RenderBridge with pools', () => {
  function spawnVisual(sim: Simulation, x: number): number {
    const eid = sim.spawn(x, 0, 0);
    addComponent(sim.world, eid, sim.c.Visual);
    sim.c.Visual.kind[eid] = 'crate';
    return eid;
  }

  it('returns despawned visuals to the pool and reuses them for new entities', () => {
    const sim = new Simulation(1);
    const scene = new THREE.Scene();
    const bridge = new RenderBridge(scene, sim);
    bridge.register('crate', box);

    const a = spawnVisual(sim, 2);
    bridge.sync(1, CAMERA);
    expect(bridge.visualCount).toBe(1);
    expect(must(scene.children[0]).position.x).toBe(2);
    const first = scene.children[0];

    sim.despawn(a);
    bridge.sync(1, CAMERA);
    expect(bridge.visualCount).toBe(0);
    expect(scene.children).toHaveLength(0);
    expect(bridge.pool.stats).toEqual({ created: 1, free: 1 });

    spawnVisual(sim, -3);
    bridge.sync(1, CAMERA);
    expect(scene.children[0]).toBe(first);
    expect(must(scene.children[0]).position.x).toBe(-3);
    expect(bridge.pool.stats.created).toBe(1);
  });

  it('skips entities whose visual kind is not registered', () => {
    const sim = new Simulation(1);
    const bridge = new RenderBridge(new THREE.Scene(), sim);
    spawnVisual(sim, 0);
    bridge.sync(1, CAMERA);
    expect(bridge.visualCount).toBe(0);
  });
});
