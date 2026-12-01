import type { Content } from '../../content';
import type { BaseHandle } from '../base';
import type { PlannedWave } from '../director/plan';
import type { SimContext, Simulation } from '../simulation';
import type { Zombies } from '../zombies';
import type { SiegeResult } from './simulate';

/** What the night director needs of the siege (B38). It loads just after startup; until then nights are real. */
export interface SiegeApi {
  wave(
    content: Content,
    base: BaseHandle,
    wave: PlannedWave,
    slow: (x: number, z: number) => number,
    home: (i: number) => boolean,
  ): SiegeResult;
  land(ctx: SimContext, r: SiegeResult): { damage: number; broken: number };
  hunters(sim: Simulation, zombies: Zombies, wave: PlannedWave, share: number, at: { x: number; z: number }, ring: number): number[];
}

const apis = new WeakMap<Simulation, SiegeApi>();
export const siegeOf = (sim: Simulation): SiegeApi | undefined => apis.get(sim);
export const setSiege = (sim: Simulation, api: SiegeApi): void => void apis.set(sim, api);
