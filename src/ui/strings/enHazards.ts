/** Hazards' text (B44): prompts, feed lines and HUD chips. Loads with the hazards chunk. */
export const EN_HAZARDS = {
  douse: 'Put out the fire',
  douseDetail: (water: string) => `Uses 1 ${water}`,
  chip: {
    cold: (pct: number) => `Cold ${pct}%`,
    hot: (pct: number) => `Hot ${pct}%`,
    toxin: (pct: number) => `Toxin ${pct}%`,
    filter: (s: number) => `Filter ${Math.ceil(s)} s`,
    noFilter: 'Mask: no filter',
  },
  feed: {
    lightning: {
      rod: 'Lightning struck the rod. No harm done',
      light: 'Lightning knocked out a floodlight',
      fire: 'Lightning! Something at home is on fire',
      ground: 'Lightning struck nearby',
    } as Record<string, string>,
    fire: {
      lit: (what: string) => `Fire! The ${what} is burning`,
      spread: (what: string) => `The fire spread to the ${what}`,
      out: (what: string) => `The ${what} burned out`,
      doused: (what: string) => `Put out the fire on the ${what}`,
    },
    warmth: {
      cold: 'You are getting cold. Get home, or put on a jacket',
      hot: 'You are overheating. Find shade and water',
      ok: 'Warmth back to normal',
    } as Record<string, string>,
    toxicIn: (zone: string, masked: boolean) =>
      masked ? `${zone}: the mask is filtering the air` : `${zone}: toxic air. A gas mask with a filter protects you`,
    toxicOut: 'Out of the toxic air',
    tank: (n: number) => `The rain tank collected water (${n} in the stash)`,
  },
};
