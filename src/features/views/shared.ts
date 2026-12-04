import type { Content } from '../../content';
import type { Weapon } from '../../content/schemas';
import type { Progression } from '../../sim/progression';
import type { SlotView } from '../../ui/inventory/types';
import type { LevelView } from '../../ui/progress/types';

/**
 * Small view helpers shared by features and their lazily loaded view modules (B20). Kept apart so a
 * view chunk never imports a feature module: that would pull most of the game into a shared chunk.
 */

/** A weapon's stats as the inventory and crafting show them. */
export function weaponStats(w: Weapon, durability: number, mods: readonly string[] = []): SlotView['stats'] {
  const loud = w.noise >= 40 ? 'Very high' : w.noise >= 8 ? 'High' : w.noise >= 5 ? 'Medium' : 'Low';
  return [
    { label: 'Damage', value: w.shot && w.shot.pellets > 1 ? `${w.damage} × ${w.shot.pellets}` : String(w.damage) },
    { label: 'Durability', value: `${Math.ceil(durability)}/${w.durability}` },
    { label: w.shot ? 'Shot noise' : 'Swing noise', value: loud },
    ...(w.shot ? [{ label: 'Range', value: `${w.range} m` }] : [{ label: 'Stamina', value: String(w.staminaCost) }]),
    ...(mods.length ? [{ label: 'Mods', value: mods.join(', ') }] : []),
  ];
}

/** Rook's level, XP and points. */
export const levelView = (p: Progression): LevelView => ({ level: p.level(), xp: p.xp(), need: p.need(), points: p.points() });

const KIND_ORDER = { wall: 0, gate: 1, station: 2, trap: 3, power: 4, light: 5, bed: 6, yard: 7 } as const;
/** Structures in carousel order: walls, gates, stations, traps, power and lights, then garden beds, each by tier. */
export const byTier = (content: Content) =>
  [...content.structures.all].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.tier - b.tier);
