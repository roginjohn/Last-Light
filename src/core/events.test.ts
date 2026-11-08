import { describe, expect, it, vi } from 'vitest';
import { EventBus } from './events';

interface TestEvents {
  ping: { n: number };
  pong: undefined;
}

describe('EventBus', () => {
  it('delivers typed payloads to subscribers', () => {
    const bus = new EventBus<TestEvents>();
    const got: number[] = [];
    bus.on('ping', (p) => got.push(p.n));
    bus.emit('ping', { n: 1 });
    bus.emit('ping', { n: 2 });
    expect(got).toEqual([1, 2]);
  });
  it('unsubscribes via the returned function', () => {
    const bus = new EventBus<TestEvents>();
    const h = vi.fn();
    const off = bus.on('pong', h);
    off();
    bus.emit('pong', undefined);
    expect(h).not.toHaveBeenCalled();
    expect(bus.listenerCount('pong')).toBe(0);
  });
  it('isolates a failing handler', () => {
    const bus = new EventBus<TestEvents>();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ok = vi.fn();
    bus.on('ping', () => {
      throw new Error('boom');
    });
    bus.on('ping', ok);
    bus.emit('ping', { n: 1 });
    expect(ok).toHaveBeenCalledOnce();
    expect(err).toHaveBeenCalledOnce();
    err.mockRestore();
  });
});
