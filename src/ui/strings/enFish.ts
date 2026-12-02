/** The full fishing's text (B43): the gear's prompts and feed, the fish log's hints. Loads with fishing. */
export const EN_FISH = {
  water: { lake: 'lake', river: 'river', sea: 'coast', marsh: 'marsh', flood: 'flooded streets' } as Record<string, string>,
  hint: {
    night: 'at night',
    day: 'by day',
    rare: 'dawn or dusk, with bait',
    lure: 'on a lure',
    boat: 'from a boat, deep water',
    junk: 'snagged now and then',
  },
  unknown: '???',
  trap: {
    empty: (n: number) => `Empty the trap (${n})`,
    take: 'Take up the trap',
    feed: {
      set: (n: number) => `Fish trap set (${n} in the water)`,
      emptied: (n: number) => `Emptied the trap: ${n} fish`,
      taken: 'Took the trap back up',
      refused: 'No water deep enough here for a trap (or too many set)',
    },
  },
  net: {
    hauling: 'Hauling the net…',
    feed: (n: number) => `The net came up with ${n} fish`,
    refused: 'Throw the net from a pier or a boat',
  },
  spear: { text: 'Spear', hold: 'hold', feed: { hit: 'Speared one!', miss: 'Missed: hold still and try again' } },
  lore: (title: string) => `A message in a bottle: "${title}" (fish log)`,
};
