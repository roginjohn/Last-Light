import { describe, expect, it, vi } from 'vitest';
import { ScreenStack, type Screen } from './screens';

const game: Screen = { id: 'game', pausesSim: false };
const pause = (): Screen => ({ id: 'pause', pausesSim: true, onEnter: vi.fn(), onExit: vi.fn() });

describe('ScreenStack', () => {
  it('pushes, pops and reports the top screen', () => {
    const changes: (string | undefined)[] = [];
    const s = new ScreenStack((top) => changes.push(top?.id));
    s.push(game);
    const p = pause();
    s.push(p);
    expect(s.top?.id).toBe('pause');
    expect(s.simPaused).toBe(true);
    s.pop();
    expect(s.simPaused).toBe(false);
    expect(changes).toEqual(['game', 'pause', 'game']);
    expect(p.onEnter).toHaveBeenCalledOnce();
    expect(p.onExit).toHaveBeenCalledOnce();
  });
  it('toggle opens and closes, and never duplicates', () => {
    const s = new ScreenStack();
    s.push(game);
    const p = pause();
    s.toggle(p);
    s.push(p);
    expect(s.has('pause')).toBe(true);
    s.toggle(p);
    expect(s.has('pause')).toBe(false);
    expect(s.top?.id).toBe('game');
  });
  it('remove takes a screen out from under others (B54)', () => {
    const changes: (string | undefined)[] = [];
    const s = new ScreenStack((top) => changes.push(top?.id));
    s.push(game);
    const photo: Screen = { id: 'photo', pausesSim: true, onExit: vi.fn() };
    s.push(photo);
    s.push({ id: 'dawn', pausesSim: true });
    s.remove('photo');
    expect(photo.onExit).toHaveBeenCalledOnce();
    expect(s.has('photo')).toBe(false);
    expect(s.top?.id).toBe('dawn');
    expect(changes.at(-1)).toBe('dawn');
    s.remove('photo');
    expect(changes.at(-1)).toBe('dawn');
    expect(changes).toHaveLength(4);
  });
});
