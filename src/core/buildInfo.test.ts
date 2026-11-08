import { describe, expect, it } from 'vitest';
import { buildInfo, formatBuildLabel } from './buildInfo';

describe('formatBuildLabel', () => {
  it('includes batch, version, commit and build day', () => {
    expect(formatBuildLabel({ version: '0.1.0', commit: 'abc1234', builtAt: '2026-11-08T10:00:00.000Z' }, 'B01')).toBe(
      'Last Light · B01 · v0.1.0 · abc1234 · 2026-11-08',
    );
  });
  it('reads the values injected at build time', () => expect(buildInfo.commit).toBe('test'));
});
