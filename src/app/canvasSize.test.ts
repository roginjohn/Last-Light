import { describe, expect, it } from 'vitest';
import { DeferredSize, type SizeTarget } from './canvasSize';

const target = () => {
  const calls: string[] = [];
  const t: SizeTarget = {
    setPixelRatio: (r) => calls.push(`ratio ${r}`),
    resize: (w, h) => calls.push(`resize ${w}x${h}`),
    setRenderScale: (s) => calls.push(`scale ${s}`),
  };
  return { t, calls };
};

describe('deferred canvas size (audit, ADR 0066)', () => {
  it('applies only when asked, once per frame however many asks', () => {
    const { t, calls } = target();
    const s = new DeferredSize();
    s.apply(t, 2, 800, 400, 1); // the first frame
    expect(calls).toEqual(['ratio 2', 'resize 800x400', 'scale 1']);
    calls.length = 0;
    s.apply(t, 2, 800, 400, 1);
    expect(calls).toEqual([]); // nothing asked
    s.request();
    s.request();
    s.request();
    expect(s.pending).toBe(true);
    s.apply(t, 2, 800, 400, 1);
    expect(s.pending).toBe(false);
    expect(calls).toEqual(['scale 1']); // same size: the canvas is left alone
    expect(s.resizes).toBe(1);
  });

  it('resizes the canvas for a real size or ratio change, never for a scale change', () => {
    const { t, calls } = target();
    const s = new DeferredSize();
    s.apply(t, 2, 800, 400, 1);
    for (const scale of [0.9, 0.8, 0.6, 1]) {
      s.request();
      s.apply(t, 2, 800, 400, scale);
    }
    expect(s.resizes).toBe(1);
    expect(calls.filter((c) => c.startsWith('scale'))).toEqual(['scale 1', 'scale 0.9', 'scale 0.8', 'scale 0.6', 'scale 1']);
    s.request();
    s.apply(t, 2, 800, 360, 1); // a toolbar showing
    s.request();
    s.apply(t, 3, 800, 360, 1); // photo mode's bigger ratio
    expect(s.resizes).toBe(3);
  });
});

describe('a pinned scale (debug hook)', () => {
  it('clamps to 0.5..1, asks for a frame, and unpins with null', () => {
    const s = new DeferredSize();
    s.apply(target().t, 1, 10, 10, 1);
    s.pin(0.2);
    expect([s.pinned, s.pending]).toEqual([0.5, true]);
    s.pin(null);
    expect(s.pinned).toBeNull();
  });
});
