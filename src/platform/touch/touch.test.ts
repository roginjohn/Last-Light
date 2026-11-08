import { describe, expect, it } from 'vitest';
import { twoFinger, pinchToZoomSteps } from './gestures';
import { FloatingStick } from './stick';

describe('floating stick (M1)', () => {
  it('appears where the thumb lands; the dead zone gives nothing; full deflection is length 1', () => {
    const s = new FloatingStick();
    s.start(100, 300);
    s.move(105, 300, 0);
    expect(s.axis()).toEqual({ x: 0, y: 0 });
    s.move(160, 300, 0.1);
    expect(s.axis().x).toBeCloseTo(1);
    s.move(100, 240, 0.2); // up on screen = +y
    expect(s.axis().y).toBeCloseTo(1);
    expect(Math.abs(s.axis().x)).toBeLessThan(1e-9);
  });

  it('sprints past the rim, locks after 0.6 s there, and unlocks when the thumb lifts', () => {
    const s = new FloatingStick();
    s.start(100, 300);
    s.move(150, 300, 0);
    expect(s.sprinting).toBe(false);
    s.move(170, 300, 1);
    expect(s.sprinting).toBe(true);
    s.move(171, 300, 1.7);
    expect(s.locked).toBe(true);
    s.move(130, 300, 1.8); // back inside the rim: still sprinting (locked)
    expect(s.sprinting).toBe(true);
    s.end();
    expect(s.sprinting).toBe(false);
  });

  it('far past the rim the base follows the thumb, and the knob is drawn at the rim', () => {
    const s = new FloatingStick();
    s.start(100, 300);
    s.move(400, 300, 0);
    expect(s.ox).toBeCloseTo(400 - 96);
    expect(s.knob()).toEqual({ x: 60, y: 0 });
  });
});

describe('two-finger gestures (M1)', () => {
  it('pinch out zooms in; twist is the change of angle', () => {
    const g = twoFinger({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 200 });
    expect(g.pinch).toBeCloseTo(Math.log(2));
    expect(g.twist).toBeCloseTo(Math.PI / 2);
    expect(pinchToZoomSteps(g.pinch)).toBeLessThan(0); // apart = zoom in = negative wheel steps
  });
});
