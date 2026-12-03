/**
 * Signature sites' text (B48, GAME_PLAN §4.2): prompts at points, locked doors, the safe room's bar
 * and cot, and feed lines. Loads with the sites chunk, after startup.
 */
export const EN_SITES = {
  search: (name: string) => `Search ${name}`,
  switch: (name: string) => `Fit the fuse in ${name}`,
  goal: (name: string, water: boolean) => (water ? 'Restart the plant' : `Open the ${name.toLowerCase()}`),
  bed: 'Sleep on the cot until dawn',
  unlock: (door: string, key: string) => `Unlock ${door} with the ${key}`,
  bar: (door: string) => `Bar ${door}`,
  unbar: (door: string) => `Unbar ${door}`,
  why: {
    key: (door: string, key: string) => `${cap(door)} is locked: find the ${key}`,
    power: (door: string) => `${cap(door)} is shut. No power to it`,
    part: (name: string, part: string) => `${cap(name)}: it needs a ${part}`,
    day: 'The cot is for nights: come back at dusk',
  },
  feed: {
    entered: (name: string) => `${name}. Mind what's inside`,
    found: (what: string) => `Found ${what}`,
    nothing: 'Nothing useful',
    unlocked: (door: string) => `${cap(door)} opens`,
    powered: (door: string) => `The breaker clunks: ${door} rolls up`,
    barred: (door: string) => `${cap(door)} is barred. Nothing gets in`,
    unbarred: (door: string) => `${cap(door)} is unbarred`,
    slept: 'You sleep behind a barred door',
    cleared: (name: string) => `${name}: done`,
    vest: 'The riot vest takes some of every blow while you wear it',
    water: 'The plant runs: clean water will reach the stash each dawn',
    delivered: (n: number) => `The plant sent ${n} bottles of water to the stash`,
  },
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
