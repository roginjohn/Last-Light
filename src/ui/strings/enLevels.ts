/**
 * Base levels' text (B51): the safehouse door's prompt (the next level, what it asks, ✓ or ✗, and
 * what it costs), why it can't be raised, and feed lines. Loads with the levels chunk, after startup.
 */
export const EN_LEVELS = {
  raise: (name: string, n: number) => `Raise the base: ${name} (level ${n})`,
  cost: (list: string) => `Costs ${list}`,
  top: (name: string) => `The safehouse: ${name}, the top level`,
  night: 'The safehouse: not at night. Raise the base by day',
  need: {
    tech: (name: string) => name,
    piece: (name: string, have: number, need: number) => (need > 1 ? `${name} ${Math.min(have, need)}/${need}` : name),
    walls: (tier: string, have: number, need: number) => `${tier} walls ${Math.min(have, need)}/${need}`,
    survivors: (have: number, need: number) => `survivors ${Math.min(have, need)}/${need}`,
  },
  tiers: { '1': 'Plank', '2': 'Scrap', '3': 'Concrete', '4': 'Reinforced' } as Record<string, string>,
  short: (list: string) => `Short of ${list}`,
  feed: {
    raised: (name: string, n: number) => `The base is now ${name} (level ${n}). The build area and the wall cap grow`,
    adds: (line: string) => `· ${line}`,
    warning: (count: number, dir: string) =>
      count === 1 ? `Watchtower: one coming from the ${dir}` : `Watchtower: ${count} coming from the ${dir}`,
    refused: {
      needs: 'The next level asks more first (see the safehouse door)',
      cost: "You don't have what the next level costs (backpack and stash)",
      night: 'Not at night. Raise the base by day',
      top: '',
    },
  },
} as const;
