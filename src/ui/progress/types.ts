/**
 * Progression as the UI sees it (B20, mockup 11): Rook's level, the skill trees and the dawn
 * report. Built by the game from the sim; the UI never imports the sim.
 */
export interface LevelView {
  level: number;
  /** XP into this level, and what the next level needs. */
  xp: number;
  need: number;
  /** Skill points to spend. */
  points: number;
}

export interface PerkView {
  id: string;
  name: string;
  effect: string;
  tier: number;
  taken: boolean;
  /** Can be taken now (a point, and the tiers below it in this tree). */
  open: boolean;
}

export interface TreeView {
  id: string;
  name: string;
  description: string;
  perks: readonly PerkView[];
}

export interface SkillsView extends LevelView {
  trees: readonly TreeView[];
}

export interface DawnView {
  /** The day starting. */
  day: number;
  night: number;
  big: boolean;
  /** One line under the title ("The walls held." / "The east wall gave way twice."). */
  verdict: string;
  /** Rows: label, value, and a tone for the value (good, bad, plain). */
  rows: readonly { label: string; value: string; tone: 'good' | 'bad' | '' }[];
  /** The XP earned, and its breakdown. */
  xp: number;
  breakdown: string;
  level: LevelView;
  /** Levels gained at this dawn (skill points to spend). */
  levelsGained: number;
  /** Blueprints learned since the last dawn (recipe names). */
  blueprints: readonly string[];
  /** Tonight: the next night's number, and whether it's a Big Night. */
  next: { night: number; big: boolean };
}

/** Progression's buttons (B20). */
export interface ProgressActions {
  perk(id: string): void;
  /** Close the dawn report: the day starts. */
  startDay(): void;
}
