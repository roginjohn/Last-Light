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
    days: ['Today', 'Tomorrow', 'Day after'] as const,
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
