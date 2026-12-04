/**
 * The combat toolkit's text (B50): feed lines for a dry click, a broken weapon, a worn-out silencer,
 * a fitted mod and the first gunshot's warning. Loads with the arsenal chunk, after startup.
 */
export const EN_ARSENAL = {
  empty: (ammo: string) => `Out of ${ammo.toLowerCase()}`,
  broke: (weapon: string) => `${weapon} broke`,
  worn: (mod: string, weapon: string) => `The ${mod.toLowerCase()} on the ${weapon.toLowerCase()} is worn out`,
  fitted: (mod: string, weapon: string) => `${mod} fitted to the ${weapon.toLowerCase()}`,
  noFit: (mod: string) => `${mod}: hold a weapon it fits`,
  firstShot: 'That shot carried for blocks: anything out there heard it',
} as const;
