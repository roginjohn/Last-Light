/**
 * Difficulty presets (B57, ADR 0062): Campaign and Endless at Easy, Normal or Hard set the run's horde
 * size and what searches give. Tuned with the campaign harness (`sim/tuning`) so a typical player's
 * clean-win rate lands in each preset's band (docs/BALANCE.md).
 */
export const DIFFICULTIES = ['easy', 'normal', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const DIFFICULTY: Readonly<Record<Difficulty, { horde: number; loot: number }>> = {
  easy: { horde: 0.85, loot: 1.1 },
  normal: { horde: 1, loot: 1 },
  hard: { horde: 1.1, loot: 0.95 },
};
