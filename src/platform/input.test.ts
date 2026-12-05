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
    expect(s.keyDown('KeyZ')).toBe(false);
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
  it('touch drives the same actions: virtual holds and presses, analogue move, gesture turn and pinch (M1)', () => {
    const s = new InputState();
    s.virtualDown('attack');
    expect(s.wasPressed('attack')).toBe(true);
    expect(s.isHeld('attack')).toBe(true);
    expect(s.mode).toBe('touch');
    s.endFrame();
    s.virtualDown('attack'); // still held: no new press
    expect(s.wasPressed('attack')).toBe(false);
    s.virtualUp('attack');
    expect(s.isHeld('attack')).toBe(false);
    s.tap('quick2');
    expect(s.wasPressed('quick2')).toBe(true);
    expect(s.isHeld('quick2')).toBe(false);
    s.analog = { x: 0.3, y: -0.4 };
    s.keyDown('KeyW');
    expect(s.moveAxis()).toEqual({ x: 0.3, y: -0.4 }); // the stick wins while it's in use
    expect(s.mode).toBe('keyboard'); // the last input used
    s.analog = null;
    expect(s.moveAxis()).toEqual({ x: 0, y: 1 });
    s.addTurn(0.2);
    s.addPinch(1.5);
    s.addWheel(100);
    expect(s.turnRadians()).toBeCloseTo(0.2);
    expect(s.zoomSteps()).toBeCloseTo(2.5);
    s.endFrame();
    expect(s.turnRadians()).toBe(0);
    expect(s.zoomSteps()).toBe(0);
    s.virtualDown('sprint');
    s.releaseAll();
    expect(s.isHeld('sprint')).toBe(false);
  });
  it('P is photo mode, Esc alone pauses, Enter captures (B54)', () => {
    const s = new InputState();
    s.keyDown('KeyP');
    expect(s.wasPressed('photo')).toBe(true);
    expect(s.wasPressed('pause')).toBe(false);
    s.endFrame();
    s.keyDown('Enter');
    s.keyDown('NumpadEnter');
    expect(s.wasPressed('capture')).toBe(true);
    s.keyDown('Escape');
    expect(s.wasPressed('pause')).toBe(true);
    expect(s.wasPressed('photo')).toBe(false);
  });
});
