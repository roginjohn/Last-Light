import { describe, expect, it } from 'vitest';
import { setupOffline, UPDATE_EVERY_MS, watchForUpdate, type SwContainer, type UpdateContainer } from './register';

function container() {
  const calls: string[] = [];
  const sw: SwContainer = {
    register: async (url) => void calls.push(`register ${url}`),
    getRegistrations: async () => [{ unregister: async () => (calls.push('unregister'), true) }],
  };
  return { sw, calls };
}

describe('setupOffline (B55)', () => {
  it('registers sw.js in a production build', async () => {
    const { sw, calls } = container();
    expect(await setupOffline(sw, new URLSearchParams(), true)).toBe('registered');
    expect(calls).toEqual(['register ./sw.js']);
  });

  it('does nothing in development or where workers are missing', async () => {
    const { sw, calls } = container();
    expect(await setupOffline(sw, new URLSearchParams(), false)).toBe('off');
    expect(await setupOffline(undefined, new URLSearchParams(), true)).toBe('off');
    expect(calls).toEqual([]);
  });

  it('?nosw removes an installed worker instead', async () => {
    const { sw, calls } = container();
    expect(await setupOffline(sw, new URLSearchParams('nosw'), true)).toBe('removed');
    expect(calls).toEqual(['unregister']);
  });
});

describe('watchForUpdate (B58)', () => {
  function pad(controller: unknown) {
    const listeners: (() => void)[] = [];
    const checks: number[] = [];
    let every: { fn: () => void; ms: number } | null = null;
    const sw: UpdateContainer = {
      controller,
      ready: Promise.resolve({ update: async () => void checks.push(1) }),
      addEventListener: (_type, fn) => void listeners.push(fn),
    };
    const timer = (fn: () => void, ms: number) => void (every = { fn, ms });
    return { sw, timer, change: () => listeners.forEach((l) => l()), checks, every: () => every };
  }

  it('a new version taking over a page that had a worker is an update, told once', async () => {
    const p = pad({});
    let told = 0;
    watchForUpdate(p.sw, () => told++, p.timer);
    p.change();
    p.change();
    expect(told).toBe(1);
  });

  it('the first install (no worker before) is not an update', () => {
    const p = pad(null);
    let told = 0;
    watchForUpdate(p.sw, () => told++, p.timer);
    p.change();
    expect(told).toBe(0);
  });

  it('asks the server for a new version every hour', async () => {
    const p = pad({});
    watchForUpdate(p.sw, () => {}, p.timer);
    await Promise.resolve();
    await Promise.resolve();
    expect(p.every()?.ms).toBe(UPDATE_EVERY_MS);
    p.every()?.fn();
    await Promise.resolve();
    expect(p.checks).toEqual([1]);
  });
});
