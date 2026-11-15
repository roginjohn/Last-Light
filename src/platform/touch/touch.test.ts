import { describe, expect, it } from 'vitest';
import { twoFinger, pinchToZoomSteps } from './gestures';
import { InputState } from '../input';
import { TouchControls, type TouchView } from './index';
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

describe('touch controls: the overlay and lost fingers (mobile pass)', () => {
  /** A window that only records listeners, enough to drive `TouchControls` without a browser. */
  function harness() {
    const listeners = new Map<string, (e: unknown) => void>();
    const add = (type: string, fn: (e: unknown) => void) => void listeners.set(type, fn);
    const doc = { visibilityState: 'visible', addEventListener: add, removeEventListener: () => {} };
    const target = { addEventListener: add, removeEventListener: () => {}, document: doc } as unknown as Window;
    (globalThis as { window?: unknown }).window = { innerWidth: 900 };
    const views: TouchView[] = [];
    const state = new InputState();
    const touch = new TouchControls(state, { leftHanded: () => false, sprintLock: () => true, scale: () => 1 }, (v) => views.push(v));
    touch.attach(target);
    const fire = (type: string, x = 0, y = 0, id = 1) =>
      listeners.get(type)?.({ pointerId: id, clientX: x, clientY: y, pointerType: 'touch', button: 0, target: null, preventDefault() {} });
    return { touch, state, views, fire, doc };
  }

  it('redraws the overlay once a frame, however many moves the finger reports', () => {
    const h = harness();
    h.fire('pointerdown', 100, 300);
    for (let i = 1; i <= 20; i++) h.fire('pointermove', 100 + i * 3, 300);
    expect(h.views).toHaveLength(0); // nothing until the frame ends
    expect(h.state.analog?.x).toBeCloseTo(1); // but the input itself is already current
    h.touch.flush();
    expect(h.views).toHaveLength(1);
    expect(h.views[0]?.stick?.kx).toBeGreaterThan(0); // the knob is out at the rim
    h.touch.flush(); // nothing changed: no redraw
    expect(h.views).toHaveLength(1);
  });

  it('lifts every finger when the page is hidden, so Rook stops when the "up" never arrives', () => {
    const h = harness();
    h.fire('pointerdown', 100, 300);
    h.fire('pointermove', 170, 300);
    expect(h.state.analog).not.toBeNull();
    h.doc.visibilityState = 'hidden';
    h.fire('visibilitychange');
    expect(h.state.analog).toBeNull();
    h.touch.flush();
    expect(h.views.at(-1)?.stick).toBeNull();
    h.touch.reset(); // with no fingers down, a reset (every frame a menu is open) costs no redraw
    h.touch.flush();
    expect(h.views).toHaveLength(1);
  });
});
