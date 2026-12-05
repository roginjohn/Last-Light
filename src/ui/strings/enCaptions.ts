/**
 * Subtitles for sound cues (B56, ADR 0061): what a sound tells you, by sound or by the event that
 * plays it. Sounds not listed here (footsteps, swings, clicks) aren't captioned.
 */
export const EN_CAPTIONS: Readonly<Record<string, string>> = {
  'zombie-idle': 'Zombie groaning',
  'zombie-alert': 'Zombie snarls: it saw you',
  'zombie-attack': 'Zombie attacks',
  'brute-roar': 'Brute roars',
  'wall-hit': 'Wall pounded',
  'wall-break': 'Wall breaks',
  bell: 'Bell rings',
  alarm: 'Tripwire alarm',
  trap: 'Trap snaps',
  'crate-land': 'Supply crate lands',
  static: 'Radio static',
  bark: 'Scout barks',
  growl: 'Scout growls: danger',
  whine: 'Scout whines: hurt',
  gun: 'Gunshot',
  silenced: 'Silenced shot',
  blast: 'Explosion',
  bite: 'Fish bites!',
};
