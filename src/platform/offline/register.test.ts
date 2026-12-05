import { describe, expect, it } from 'vitest';
import { setupOffline, type SwContainer } from './register';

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
