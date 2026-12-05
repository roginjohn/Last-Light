import { afterEach, describe, expect, it } from 'vitest';
import { comfort, setComfort } from './comfort';

afterEach(() => setComfort(false, 'off'));

describe('render comfort (B56)', () => {
  it('Reduce flashing dims flashes to a fifth', () => {
    setComfort(true, 'off');
    expect(comfort.flash).toBe(0.2);
    setComfort(false, 'off');
    expect(comfort.flash).toBe(1);
  });
  it('each colour-blind palette swaps the good and bad colours for a distinguishable pair', () => {
    const seen = new Set<string>();
    for (const v of ['off', 'redgreen', 'blueyellow'] as const) {
      setComfort(false, v);
      expect(comfort.good).not.toBe(comfort.bad);
      seen.add(`${comfort.good}/${comfort.bad}`);
    }
    expect(seen.size).toBe(3);
  });
});
