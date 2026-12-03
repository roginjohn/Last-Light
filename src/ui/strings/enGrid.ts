/**
 * Rekindle the Grid's text (B46, GAME_PLAN §15.1, mockup 29): prompts at substations, downed lines
 * and services, and feed lines. Loads with the grid chunk, after startup.
 */
export const EN_GRID = {
  repair: {
    substation: (name: string) => `Repair ${name}`,
    line: (name: string) => `Repair the line ${name}`,
  },
  needs: (what: string, cost: string) => `${what}: needs ${cost}`,
  service: {
    pump: { act: 'Pump fuel', what: 'Gas pump' },
    freezer: { act: 'Take from the freezer', what: 'Freezer' },
    charger: { act: 'Charge batteries', what: 'Charger' },
  } as Record<'pump' | 'freezer' | 'charger', { act: string; what: string }>,
  dark: (what: string, zone: string) => `${what}: no power in ${zone}`,
  empty: (what: string) => `${what}: empty until dawn`,
  left: (n: number) => `${n} left today`,
  feed: {
    repaired: (name: string) => `Repaired ${name}`,
    lit: (zone: string) => `The lights are on in ${zone}. It hums, and they will hear it`,
    dark: (zone: string) => `${zone} went dark`,
    outage: {
      storm: (line: string) => `The storm brought down the line ${line}`,
      brute: (sub: string) => `Brutes wrecked ${sub}`,
    },
    got: (n: number, item: string) => `+${n} ${item}`,
    shock: 'The fence crackles: a zombie got a shock',
  },
};
