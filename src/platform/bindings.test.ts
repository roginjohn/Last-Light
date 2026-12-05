import { describe, expect, it } from 'vitest';
import { actionLabel, codeLabel, codesOf, keyLabels, mergeBindings, rebind } from './bindings';
import { DEFAULT_BINDINGS } from './input';

describe('rebinding (B56)', () => {
  it('merges the overrides over the defaults, ignoring unknown actions', () => {
    const b = mergeBindings({ dodge: ['KeyQ'], nonsense: ['KeyZ'] });
    expect(b.dodge).toEqual(['KeyQ']);
    expect(b.interact).toEqual(DEFAULT_BINDINGS.interact);
    expect('nonsense' in b).toBe(false);
  });

  it('a new key replaces the action’s keys but keeps its mouse and pad buttons', () => {
    const { overrides } = rebind({}, 'attack', 'KeyJ');
    const b = mergeBindings(overrides);
    expect(codesOf(b, 'attack', 'keys')).toContain('KeyJ');
    expect(b.attack.filter((c) => c.startsWith('Mouse'))).toEqual(DEFAULT_BINDINGS.attack.filter((c) => c.startsWith('Mouse')));
    expect(b.attack.some((c) => c.startsWith('Pad'))).toBe(true);
  });

  it('a pad button replaces only the pad buttons, and leaves the action that had it', () => {
    const y = DEFAULT_BINDINGS.build.find((c) => c.startsWith('Pad')) ?? '';
    const { overrides, taken } = rebind({}, 'dodge', y);
    const b = mergeBindings(overrides);
    expect(codesOf(b, 'dodge', 'pad')).toEqual([y]);
    expect(codesOf(b, 'dodge', 'keys')).toEqual(codesOf(DEFAULT_BINDINGS, 'dodge', 'keys'));
    expect(taken).toEqual(['build']);
    expect(b.build).not.toContain(y);
    expect(actionLabel(b, 'build', 'pad')).toBe('—');
  });

  it('labels keys, mouse buttons and pad buttons', () => {
    expect(codeLabel('KeyE')).toBe('E');
    expect(codeLabel('Digit3')).toBe('3');
    expect(codeLabel('ShiftLeft')).toBe('Shift');
    expect(codeLabel('ControlRight')).toBe('Ctrl');
    expect(codeLabel('Space')).toBe('Space');
    expect(codeLabel('Mouse0')).toBe('Left click');
    expect(codeLabel('Pad0')).toBe('A');
    expect(codeLabel('Pad5')).toBe('RB');
    expect(codeLabel('Pad12')).toBe('D-pad ↑');
  });

  it('prompt labels follow the bindings and the device in use', () => {
    expect(keyLabels(DEFAULT_BINDINGS, 'keyboard')).toEqual({});
    const moved = mergeBindings(rebind({}, 'interact', 'KeyF').overrides);
    expect(keyLabels(moved, 'keyboard').E).toBe('F');
    expect(keyLabels(DEFAULT_BINDINGS, 'gamepad').E).toBe('A');
  });
});
