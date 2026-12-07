import type { FeatureModule } from '../app/featureModule';
import { player } from './player';
import { zombies } from './zombies';
import { combatFx } from './combatFx';
import { clock } from './clock';
import { inventory } from './inventory';
import { night } from './night';
import { scavenge } from './scavenge';
import { stealth } from './stealth';
import { survival } from './survival';
import { build } from './build';
import { power } from './power';
import { radio } from './radio';
import { garage } from './garage';
import { driving } from './driving';
import { map } from './map';
import { outposts } from './outposts';
import { campaign } from './campaign';
import { survivors } from './survivors';
import { trader } from './trader';
import { water } from './water';
import { fishing } from './fishing';
import { farming } from './farming';
import { hazards } from './hazards';
import { roster } from './roster';
import { grid } from './grid';
import { tides } from './tides';
import { sites } from './sites';
import { shipyard } from './shipyard';
import { levels } from './levels';
import { journal } from './journal';
import { ziplines } from './ziplines';
import { arsenal } from './arsenal';
import { scout } from './scout';
import { crafting } from './crafting';
import { progression } from './progression';
import { audio } from './audio';
import { tutorial } from './tutorial';
import { hints } from './hints';
import { opening } from './opening';

/**
 * Every feature module in the game, in install order (BUILD_PLAN.md §3.4). One file per feature.
 * Each id is also its feature flag; override from the URL with `?flags=-zombies`.
 */
export const FEATURES: readonly FeatureModule[] = [
  player,
  zombies,
  combatFx,
  clock,
  night,
  inventory,
  scavenge,
  stealth,
  survival,
  build,
  power,
  scout,
  radio,
  garage,
  driving,
  map,
  outposts,
  campaign,
  survivors,
  trader,
  water,
  fishing,
  farming,
  hazards,
  roster,
  grid,
  tides,
  sites,
  shipyard,
  levels,
  journal,
  ziplines,
  arsenal,
  crafting,
  progression,
  audio,
  tutorial,
  hints,
  opening,
];
