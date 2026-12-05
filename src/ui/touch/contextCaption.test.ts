import { describe, expect, it } from 'vitest';
import { contextCaption } from './TouchOverlay';

describe('context button caption (mockup 37, B55)', () => {
  it('names what the verb acts on', () => {
    expect(contextCaption('Pry crate', 'Hold')).toBe('crate');
    expect(contextCaption('Repair Relay mast 2', 'hold: 4 scrap')).toBe('Relay mast 2');
  });
  it('falls back to the detail for a one-word action', () => {
    expect(contextCaption('Fish', 'Hold to cast')).toBe('Hold to cast');
  });
});
