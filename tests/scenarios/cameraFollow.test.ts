import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { FixedStepClock } from '../../src/core/fixedStep';
import { lerp } from '../../src/core/math';
import { registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';
import { CameraRig } from '../../src/render/cameraRig';

/**
 * "No jitter at low or high fps" (B06): Rook walks at a constant speed; the camera's per-frame step
 * should be steady at 30, 60 and 144 fps (measured: no variation). Following the 20 Hz tick position
 * instead of the interpolated one leaves a ~6% stutter even through the camera's damping.
 */
function cameraSteps(fps: number, interpolate: boolean): number[] {
  const sim = new Simulation(1);
  const p = registerPlayer(sim, CONTENT.balance.player);
  const clock = new FixedStepClock();
  const rig = new CameraRig();
  const { Transform: T, Velocity: V } = sim.c;
  const dt = 1 / fps;
  const xs: number[] = [];
  for (let f = 0; f < fps * 4; f++) {
    sim.commands.push('player/input', { move: { x: 1, z: 0 }, sprint: false, crouch: false, dodge: false });
    const ticks = clock.advance(dt);
    for (let i = 0; i < ticks; i++) sim.step();
    const a = interpolate ? clock.alpha : 1;
    rig.update(lerp(T.px[p.eid]!, T.x[p.eid]!, a), lerp(T.pz[p.eid]!, T.z[p.eid]!, a), V.x[p.eid]!, V.z[p.eid]!, dt);
    xs.push(rig.camera.position.x);
  }
  const steps = xs.slice(1).map((x, i) => x - xs[i]!);
  return steps.slice(fps * 2); // after acceleration and camera settle
}

const variation = (s: number[]) => {
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  return Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / s.length) / Math.abs(mean);
};

describe('camera follow smoothness', () => {
  for (const fps of [30, 60, 144]) {
    it(`steady camera motion at ${fps} fps`, () => {
      expect(variation(cameraSteps(fps, true))).toBeLessThan(0.005);
    });
  }
  it('following the raw tick position stutters measurably (why the camera follows the interpolated one)', () => {
    expect(variation(cameraSteps(144, false))).toBeGreaterThan(0.03);
  });
});
