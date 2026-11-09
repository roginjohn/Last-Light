/**
 * What the Crafting tab shows (B18, mockups 08 and 39). Built by the game from the sim's crafting,
 * inventory and base; the UI never imports the sim.
 */
export interface PartView {
  item: string;
  name: string;
  category: string;
  need: number;
  have: number;
}

export interface RecipeView {
  id: string;
  name: string;
  /** Right-hand label in the list: Weapon, Medical, Material… */
  group: string;
  /** "hand" or a station's id, and its name ("By hand", "Workbench I"). */
  station: string;
  stationName: string;
  /** Seconds of work. */
  time: number;
  output: { item: string; name: string; category: string; count: number; description: string };
  parts: readonly PartView[];
  /** Why it can't be crafted (or queued) now, or null. */
  reason: string | null;
  /** The first missing part, for "Track on map". */
  missing: string | null;
  /** The output's stats (weapons): Damage, Durability, Swing noise, Stamina. */
  stats: readonly { label: string; value: string }[];
  /** By hand: progress 0..1 kept between holds, and whether it's held now. */
  progress: number;
  holding: boolean;
}

/** A station filter chip: ✓ when one stands at home. */
interface ChipView {
  id: string;
  name: string;
  ok: boolean;
}

export interface JobView {
  station: string;
  stationName: string;
  /** Index in that station's queue (for cancelling). */
  index: number;
  name: string;
  /** 0..1 */
  progress: number;
  working: boolean;
  /** Done, waiting for room in the stash. */
  blocked: boolean;
}

export interface TechView {
  id: string;
  name: string;
  description: string;
  known: boolean;
  /** Why it can't be learned now (or null; known nodes have none). */
  reason: string | null;
  cost: readonly PartView[];
  /** Names of what it opens up (stations to build, recipes). */
  unlocks: readonly string[];
}

export interface CraftView {
  chips: readonly ChipView[];
  recipes: readonly RecipeView[];
  jobs: readonly JobView[];
  tech: readonly TechView[];
  /** Station work starts at home (the stash is reachable). */
  atHome: boolean;
}

/** The Crafting tab's buttons (B18). `track` pins an item to look for (null stops). */
export interface CraftActions {
  hold(recipe: string | null): void;
  queue(recipe: string): void;
  cancel(station: string, index: number): void;
  learn(tech: string): void;
  track(item: string | null): void;
}

/** An item being tracked (B18's "Track on map" hook; the map arrives later): where it can be found or made. */
export interface TrackView {
  item: string;
  name: string;
  have: number;
  sources: readonly string[];
}
