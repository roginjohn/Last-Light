/**
 * Render-side accessibility (B56, ADR 0061): how bright flashes may be and which colours mean
 * good and bad in the world (the build ghost). The game keeps it in step with the settings; effects
 * read it each frame, so a change applies at once.
 */
export const comfort = {
  /** Scale for lightning, muzzle flashes and blasts: 1, or dimmed with Reduce flashing. */
  flash: 1,
  /** Colour for "allowed" in the world (the build ghost). */
  good: '#7fd88a',
  /** Colour for "not allowed". */
  bad: '#ff6b5a',
};

const PALETTES = {
  off: { good: '#7fd88a', bad: '#ff6b5a' },
  redgreen: { good: '#4c9ae8', bad: '#e07020' },
  blueyellow: { good: '#2fbf9a', bad: '#e8508a' },
} as const;

/** Applies the player's settings: Reduce flashing and the colour-blind palette. */
export function setComfort(reduceFlashing: boolean, vision: keyof typeof PALETTES): void {
  comfort.flash = reduceFlashing ? 0.2 : 1;
  Object.assign(comfort, PALETTES[vision]);
}
