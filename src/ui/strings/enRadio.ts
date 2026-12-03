/** The Radio tab's text (B25, mockup 19). Its own module: it loads with the menus, not at startup. */
export const EN_RADIO = {
  heading: (day: number, time: string) => `Radio bench · Day ${day} · ${time}`,
  tuned: 'Tuned',
  signal: 'Signal',
  danger: 'Danger',
  noBench: "Build a radio bench at home to hear the morning messages. It's a station in build mode, and needs the Electrics tech.",
  quiet: 'Nothing on the air yet. The radio wakes at 06:00.',
  weather: {
    title: 'Weather report',
    whenLabel: 'today',
    days: ['Today'] as const,
    day: (n: number) => `Day ${n}`,
    effectsTitle: 'Weather effects',
    effect: {
      noise: 'Your noise',
      sight: 'Zombie sight range',
      water: 'Thirst',
      tank: 'Rain tank filling',
      tankRate: (hours: number) => `+1 / ${hours} h`,
      fire: 'Fire spread',
      blocked: 'blocked',
      spark: 'Generators may spark',
      risk: 'risk',
      wet: 'Wet: warmth drains faster',
      hot: 'Heat: warmth rises by day',
      lightning: 'Lightning',
      strikes: 'strikes',
    },
    note: {
      storm: 'Storm: lightning can knock out an unprotected floodlight or set wood alight. A lightning rod nearby takes the strike.',
      fog: 'Fog: hordes creep in closer before you see them.',
      rain: 'Rain: it covers your steps and puts out fires, but a wet night away from home is a cold one.',
      heat: 'Heat: you drink more, and a running generator can start a fire.',
    } as Record<string, string>,
    body: (name: string, effect: string) => `${name} today.${effect ? ` ${effect}.` : ''}`,
  },
  drop: {
    title: (where: string) => `Supply drop: ${where}`,
    body: (hour: string, dir: string) =>
      `A crate is coming down at ${hour}, ${dir}. It might hold something rare, but the noise will draw every zombie nearby.`,
    landed: (dir: string) => `The crate is down, ${dir}. Hold E beside it to open it.`,
    opened: (dir: string) => `The crate is open, ${dir}: what didn't fit is still in it.`,
    emptied: 'You emptied the crate.',
    in: 'in',
    down: 'landed',
    now: 'now',
  },
  distress: {
    title: 'Distress call',
    body: (where: string) => `"Anyone out there? I'm holed up by ${where}. I can work: please." Find them before dark.`,
    whenLabel: 'until',
    when: 'Dusk',
  },
  rescue: {
    title: 'Rescue frequency',
    body: (night: number) => `"Pinewood Hollow, we hear you. Hold out through night ${night}: we land at your base at first light."`,
    whenLabel: 'final night',
    when: (night: number) => `Night ${night}`,
  },
  trader: {
    title: (site: string) => `Trader at ${site}`,
    today: (site: string) => `"Mack here. The cart's at ${site} today, and I move on at first light. Bring your surplus."`,
    tomorrow: (site: string) => `"Mack here. I'll have the cart at ${site} tomorrow, for a day. Bring your surplus."`,
    whenLabel: 'there',
    now: 'Today',
    next: 'Tomorrow',
  },
  outage: {
    title: 'Power outage',
    body: {
      storm: (line: string) => `"Lineman, the storm took down the ${line} line overnight. Everything past it is dark until it's fixed."`,
      brute: (sub: string) => `"Brutes tore into the ${sub} overnight. It's down, and everything it fed has gone dark."`,
    },
    whenLabel: 'repair',
    when: 'Wire and parts',
  },
  tide: {
    title: (size: number) => `Horde tide · ~${size}`,
    coming: (dir: string, metres: number, days: number) =>
      days <= 0
        ? `"It's at your door. The tide from the ${dir} is camped round your place: tonight, it's coming over the walls. Lure it off before dark."`
        : `"A tide's moving your way from the ${dir}, ${metres} m out, two tiles a day. Turn it with noise, or cut it off at a bridge."`,
    elsewhere: (dir: string, metres: number) => `"A tide's drifting ${metres} m to your ${dir}. Not heading your way. Yet."`,
    whenLabel: 'reaches you',
    when: (days: number | null) => (days === null ? 'Not coming' : days <= 0 ? 'Tonight' : days === 1 ? '1 day' : `${days} days`),
  },
  horde: {
    title: 'Horde warning',
    body: (side: string) => `A large horde is moving in from the ${side}. Expect a heavy night from that side.`,
    whenLabel: 'tonight',
    heavy: 'Heavy night',
  },
  locked: {
    title: 'Static… (repair a relay mast)',
    body: 'Fixing relay masts will open more channels: distress calls, the trader, rare signals and the rescue frequency.',
  },
  away: (m: number, dir: string) => `${m} m ${dir} of home`,
};
