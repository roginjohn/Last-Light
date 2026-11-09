import type { Balance } from '../../content';

/** The stamina parts of the player stores. */
export interface StaminaStores {
  stamina: Float32Array;
  /** Regeneration multiplier (B16: hunger and thirst can stop it). */
  regenScale: Float32Array;
  /** Seconds until stamina starts regenerating. */
  regenWait: Float32Array;
}

type Tuning = Balance['player'];

export function spend(e: number, P: StaminaStores, t: Tuning, amount: number): void {
  P.stamina[e] = Math.max(0, P.stamina[e]! - amount);
  P.regenWait[e] = t.regenDelay;
}

export function regen(e: number, P: StaminaStores, t: Tuning, dt: number): void {
  if (P.regenWait[e]! > 0) P.regenWait[e] = Math.max(0, P.regenWait[e]! - dt);
  else P.stamina[e] = Math.min(t.staminaMax, P.stamina[e]! + t.staminaRegen * dt * P.regenScale[e]!);
}
