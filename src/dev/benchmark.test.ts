import { describe, expect, it } from 'vitest';
import { summarizeFrames } from './benchmark';

describe('benchmark summary', () => {
  it('reports average fps, median and 1% low', () => {
    const frames = [...Array<number>(99).fill(16), 50];
    const r = summarizeFrames(frames);
    expect(r.avgFps).toBeCloseTo(1000 / ((99 * 16 + 50) / 100), 5);
    expect(r.medianMs).toBe(16);
    expect(r.low1Fps).toBeCloseTo(20);
  });
  it('handles no frames', () => {
    expect(summarizeFrames([])).toEqual({ avgFps: 0, medianMs: 0, low1Fps: 0 });
  });
});
