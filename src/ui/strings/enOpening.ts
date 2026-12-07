/** The opening (B65): the title menu and the 45-second intro's captions. Loaded with the opening only. */
export const EN_OPENING = {
  title: 'Last Light',
  tagline: 'Scavenge by day. Fortify by night.',
  continue: (day: number) => `Continue · Day ${day}`,
  newGame: 'New game',
  settings: 'Settings',
  credits: 'Credits',
  back: 'Back',
  menu: 'Title menu',
  skip: 'Skip',
  skipHint: { keyboard: 'Any key skips', gamepad: 'Any button skips', touch: 'Tap to skip' },
  radio: 'Radio · Crew 7 dispatch',
  beats: {
    radio: 'This is Crew 7, Route 9… the grid’s down across the county. Rook, get to the cabin and sit tight.',
    town: 'Pinewood, the evening the grid went down.',
    dark: 'Street by street, the lights went out.',
    van: 'Rook took the Crew 7 van up the bend road.',
    cabin: 'The cabin. Sit tight, they said.',
    mast: 'On the ridge, a relay mast still blinks. Someone is listening.',
  },
  card: {
    title: 'Day 1: get through the night',
    items: ['Search the yard', 'Pick a weapon', 'Fix the gate before dusk'],
  },
} as const;
