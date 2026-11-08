import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type GoreLevel } from '../../core/settings';
import { CONTENT } from '../../content';
import type { HitEvent } from '../../sim/combat';
import { createCombatFx } from './combatFx';

const hit = (killed = false): HitEvent => ({
  attacker: 1,
  target: 2,
  damage: 20,
  crit: false,
  killed,
  x: 0,
  z: 0,
  dirX: 1,
  dirZ: 0,
  tier: 'medium',
  weapon: 'crowbar',
});
const fxFor = (gore: GoreLevel) => createCombatFx(new THREE.Scene(), CONTENT, { ...DEFAULT_SETTINGS, gore }, () => 0, null);
const cam = new THREE.PerspectiveCamera();

/** Runs a hit (or kill) and lets the particles fall, returning live particle colours and the decal count. */
function run(gore: GoreLevel, killed: boolean) {
  const fx = fxFor(gore);
  fx.onHit(hit(killed));
  fx.update(0.016, cam, 100, 100);
  const colors = fx.particles.mesh.instanceColor;
  if (!colors) throw new Error('particles need instance colours');
  const reds = Array.from({ length: fx.particles.liveCount }, (_, i) => colors.getX(i) > colors.getY(i) * 3);
  for (let i = 0; i < 120; i++) fx.update(0.016, cam, 100, 100); // let droplets land (splats)
  return { fx, live: reds.length, blood: reds.filter(Boolean).length, decals: fx.decals.count };
}

describe('gore setting (B08, GAME_PLAN D3)', () => {
  it('Off: dust only, never blood or decals', () => {
    const r = run('off', true);
    expect(r.live).toBeGreaterThan(0);
    expect(r.blood).toBe(0);
    expect(r.decals).toBe(0);
  });
  it('Low: a short spray and one small splat; no pool on a kill', () => {
    const r = run('low', true);
    expect(r.blood).toBeGreaterThan(0);
    expect(r.blood).toBeLessThan(run('full', true).blood);
    expect(r.decals).toBe(1);
  });
  it('Full: spray, landing splats, and a pool on a kill', () => {
    const hitOnly = run('full', false),
      kill = run('full', true);
    expect(kill.blood).toBe(Math.round(CONTENT.balance.combat.feedback.medium.particles * 1.5));
    expect(kill.decals).toBeGreaterThan(hitOnly.decals); // the pool
    expect(hitOnly.decals).toBeGreaterThan(0); // splats from droplets
  });
});

describe('effects are pooled (B08 "nothing allocates per hit")', () => {
  it('1,000 hits never grow the particle or decal pools', () => {
    const fx = fxFor('full');
    const before = { p: fx.particles.capacity, d: fx.decals.capacity };
    for (let i = 0; i < 1000; i++) {
      fx.onHit(hit(i % 3 === 0));
      fx.update(0.016, cam, 100, 100);
    }
    expect(fx.particles.capacity).toBe(before.p);
    expect(fx.particles.liveCount).toBeLessThanOrEqual(before.p);
    expect(fx.decals.count).toBeLessThanOrEqual(before.d);
    expect(fx.particles.mesh.count).toBeLessThanOrEqual(before.p);
  });
});
