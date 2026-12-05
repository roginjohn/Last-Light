import * as v from 'valibot';
import { DIFFICULTIES } from '../../core/difficulty';
import { persist } from '../persist';
import type { Simulation } from '../simulation';

/**
 * The run (B39, GAME_PLAN §3): Campaign (repair the masts, survive the Final Night, rescued), Endless
 * (no rescue; nights survived is the score) or Custom (the campaign with sliders). Chosen at New
 * game and saved with the game; the clock, the night director and scavenging read their knobs.
 */
export const RunSchema = v.object({
  mode: v.picklist(['campaign', 'endless', 'custom']),
  /** Day length (Custom): the clock's phases × this. */
  day: v.pipe(v.number(), v.minValue(0.25), v.maxValue(3)),
  /** Horde size (Custom): every wave's counts × this. */
  horde: v.pipe(v.number(), v.minValue(0.25), v.maxValue(3)),
  /** Scarcity (Custom): what searches give × this. */
  loot: v.pipe(v.number(), v.minValue(0.25), v.maxValue(3)),
  /** Going down ends the run. */
  permadeath: v.boolean(),
  /** Relay masts to repair before the rescue is called (Custom; Campaign: all of them). */
  masts: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(5)),
  /** The preset its horde and loot came from (B57; Custom and older saves: none). */
  difficulty: v.optional(v.picklist(DIFFICULTIES)),
});
export type RunSettings = v.InferOutput<typeof RunSchema>;

/** Where New game leaves its choice for the next boot to read (B39). */
export const NEXT_RUN = 'last-light:next-run';

export const CAMPAIGN: RunSettings = { mode: 'campaign', day: 1, horde: 1, loot: 1, permadeath: false, masts: 5 };

const runs = new WeakMap<Simulation, RunSettings>();
/** This simulation's run (Campaign when none was set). */
export const runOf = (sim: Simulation): RunSettings => runs.get(sim) ?? CAMPAIGN;

/** Sets the run (a new game's choice); a loaded save's run replaces it. */
export function registerRun(sim: Simulation, settings: RunSettings = CAMPAIGN): void {
  runs.set(sim, { ...settings });
  persist(sim, {
    key: 'run',
    schema: RunSchema,
    save: () => ({ ...runOf(sim) }),
    load: (d) => void runs.set(sim, { ...d }),
  });
}
