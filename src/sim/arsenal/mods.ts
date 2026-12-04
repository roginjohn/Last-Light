import type { Content } from '../../content';
import type { Weapon } from '../../content/schemas';
import type { Stack } from '../inventory/containers';

/** A ranged weapon's numbers once its mods are counted (B50). */
export interface Effective {
  damage: number;
  range: number;
  crit: number;
  noise: number;
  stamina: number;
}

/** What a weapon's mods add up to: factors multiply, crit adds (one of each mod per weapon). */
export function effective(content: Content, w: Weapon, s: Stack | null): Effective {
  const out: Effective = { damage: w.damage, range: w.range, crit: w.critChance, noise: w.noise, stamina: w.staminaCost };
  for (const m of s?.mods ?? []) {
    const mod = content.items.has(m.id) ? content.items.get(m.id).mod : undefined;
    if (!mod) continue;
    out.damage *= mod.damage ?? 1;
    out.range *= mod.range ?? 1;
    out.crit = Math.min(1, out.crit + (mod.crit ?? 0));
    out.noise *= mod.noise ?? 1;
    out.stamina *= mod.stamina ?? 1;
  }
  return out;
}

/** Fits a mod to a weapon's stack: one of each, so it replaces the same mod (a fresh silencer). */
export function fit(content: Content, s: Stack, modId: string): void {
  const mod = content.items.get(modId).mod;
  s.mods = [...(s.mods ?? []).filter((m) => m.id !== modId), mod?.shots ? { id: modId, left: mod.shots } : { id: modId }];
}

/**
 * A shot wears the mods that count shots (a silencer). Returns the ids worn out by it; they come off.
 */
export function wearShot(s: Stack): string[] {
  if (!s.mods) return [];
  const gone: string[] = [];
  for (const m of s.mods) if (m.left !== undefined && --m.left <= 0) gone.push(m.id);
  if (gone.length) s.mods = s.mods.filter((m) => !gone.includes(m.id));
  return gone;
}
