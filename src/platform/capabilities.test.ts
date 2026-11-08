import { describe, expect, it } from 'vitest';
import { evaluateCapabilities } from './capabilities';

describe('evaluateCapabilities', () => {
  it('accepts a capable browser', () => expect(evaluateCapabilities({ webgl2: true, indexedDB: true })).toEqual({ ok: true }));
  it('rejects missing WebGL 2 first', () => {
    const r = evaluateCapabilities({ webgl2: false, indexedDB: false });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/WebGL 2/);
  });
  it('rejects missing storage', () => expect(evaluateCapabilities({ webgl2: true, indexedDB: false }).ok).toBe(false));
});
