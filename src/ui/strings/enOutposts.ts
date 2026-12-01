/** Text for outposts, fast travel and the siege report (B38). Its own module: it loads with them, not at startup. */
export const EN_OUTPOSTS = {
  claim: (name: string) => `Claim ${name}`,
  cost: (list: string) => `hold: ${list}`,
  why: {
    cost: (name: string, list: string) => `${name}: claiming it takes ${list}`,
    boat: (name: string) => `${name}: you need a boat of your own first`,
  },
  sleep: 'Sleep until dawn',
  sleepDetail: 'the home defends itself',
  camp: (name: string) => `${name} · its stash is in your bag`,
  travel: {
    go: (minutes: number) => `Fast travel · ~${minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`}`,
    why: {
      night: 'Fast travel is by day only',
      late: 'Too late in the day to get there before dusk',
      here: 'You are here',
      away: 'Fast travel starts from home or an outpost',
      seated: 'Get out of the vehicle first',
      unknown: 'Not yours yet',
      cost: '',
      boat: '',
    } as Record<string, string>,
  },
  feed: {
    claimed: (name: string) => `${name} is yours: a bed, a stash, room for a few walls`,
    slept: 'You slept through the night',
    travelled: (name: string) => `You travelled to ${name}`,
    report: (broken: number, damage: number, stations: number) =>
      broken === 0 && damage === 0
        ? 'While you were away, the home held: not a scratch'
        : `While you were away: ${broken} wall${broken === 1 ? '' : 's'} broke, ${Math.round(damage)} damage to the walls${stations ? `, ${stations} station${stations === 1 ? '' : 's'} hit` : ''}`,
  },
};
