import { describe, expect, it } from 'vitest';
import { InputState } from './input';

describe('InputState', () => {
  it('maps keys to actions and reports held state', () => {
    const s = new InputState();
    expect(s.keyDown('KeyW')).toBe(true);
    expect(s.isHeld('moveUp')).toBe(true);
    s.keyUp('KeyW');
    expect(s.isHeld('moveUp')).toBe(false);
  });
  it('reports a press only on the first frame, ignoring key repeat', () => {
    const s = new InputState();
    s.keyDown('Escape');
    expect(s.wasPressed('pause')).toBe(true);
    s.endFrame();
    s.keyDown('Escape', true);
    expect(s.wasPressed('pause')).toBe(false);
  });
  it('normalises diagonal movement', () => {
    const s = new InputState();
    s.keyDown('KeyW');
    s.keyDown('KeyD');
    const a = s.moveAxis();
    expect(Math.hypot(a.x, a.y)).toBeCloseTo(1);
    expect(a.x).toBeGreaterThan(0);
    expect(a.y).toBeGreaterThan(0);
  });
  it('opposite keys cancel; unbound keys are ignored', () => {
    const s = new InputState();
    s.keyDown('KeyA');
    s.keyDown('KeyD');
    expect(s.moveAxis()).toEqual({ x: 0, y: 0 });
    expect(s.keyDown('KeyQ')).toBe(false);
  });
  it('combines wheel and zoom keys into zoom steps, cleared each frame', () => {
    const s = new InputState();
    s.addWheel(100);
    s.addWheel(100);
    s.keyDown('Equal');
    expect(s.zoomSteps()).toBe(1);
    s.endFrame();
    expect(s.zoomSteps()).toBe(0);
  });
  it('releaseAll clears stuck keys (focus lost)', () => {
    const s = new InputState();
    s.keyDown('ArrowLeft');
    s.releaseAll();
    expect(s.isHeld('moveLeft')).toBe(false);
  });
});
