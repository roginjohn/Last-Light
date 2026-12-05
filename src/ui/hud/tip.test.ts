import { describe, expect, it } from 'vitest';
import { createHudStore } from '../store';
import { tip } from './tip';

describe('HUD tooltips (B59)', () => {
  it('name the action and the key it is on now', () => {
    const hud = createHudStore();
    expect(tip(hud, 'Build', 'B')).toEqual({ 'data-tip': 'Build · B' });
    hud.keyLabels.value = { B: 'N' }; // rebound (B56)
    expect(tip(hud, 'Build', 'B')).toEqual({ 'data-tip': 'Build · N' });
  });

  it('show no key by touch, or when there is none', () => {
    const hud = createHudStore();
    hud.inputMode.value = 'touch';
    expect(tip(hud, 'Build', 'B')).toEqual({ 'data-tip': 'Build' });
    hud.inputMode.value = 'keyboard';
    expect(tip(hud, 'Flashlight')).toEqual({ 'data-tip': 'Flashlight' });
  });
});
