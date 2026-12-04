import type { Part, Vehicle, VehicleStat } from '../../content/schemas';

/** A part fitted in a slot: the item, and what's left of its durability. */
export interface Fitted {
  item: string;
  durability: number;
}

/** Every stat of a vehicle, summed (B34). */
export type FullStats = Record<VehicleStat, number>;

/** Stats that wear down with a part (a worn engine pulls less, a bent ram bar hits softer, a torn sail draws less). */
const WEARS: ReadonlySet<VehicleStat> = new Set(['speed', 'ram', 'sail']);

/**
 * A vehicle's stats from its parts (B34, GAME_PLAN §13): its own base, plus what each fitted part
 * adds. Speed and ram count in full on a whole part and for `wornShare` of it at no durability left;
 * ram is a level, so it rounds down. Empty slots add nothing. A heavy body's `handling.top` caps the speed (B49).
 */
export function vehicleStats(
  def: Vehicle,
  parts: Readonly<Record<string, Fitted | undefined>>,
  partOf: (item: string) => Part | undefined,
  wornShare: number,
): FullStats {
  const out: FullStats = {
    speed: 0,
    fuel: 0,
    tank: 0,
    cargo: 0,
    seats: 0,
    noise: 0,
    ram: 0,
    armor: 0,
    light: 0,
    sail: 0,
    haul: 0,
    salvage: 0,
  };
  for (const k of Object.keys(out) as VehicleStat[]) out[k] = def.base[k] ?? 0;
  for (const slot of def.slots) {
    const f = parts[slot.id];
    const p = f && partOf(f.item);
    if (!f || !p) continue;
    const whole = Math.max(0, Math.min(1, f.durability / p.durability));
    const share = wornShare + (1 - wornShare) * whole;
    for (const [k, value] of Object.entries(p.stats) as [VehicleStat, number | undefined][])
      if (value !== undefined) out[k] += WEARS.has(k) ? value * share : value;
  }
  out.ram = Math.floor(out.ram + 1e-9);
  if (def.handling?.top !== undefined) out.speed = Math.min(out.speed, def.handling.top);
  out.armor = Math.min(0.9, out.armor);
  out.salvage = Math.min(0.9, out.salvage);
  return out;
}

/** The required slots still empty, or whose part is worn out (a vehicle drives once there are none, B34; B35). */
export function missingSlots(def: Vehicle, parts: Readonly<Record<string, Fitted | undefined>>): string[] {
  return def.slots.filter((s) => s.required && !((parts[s.id]?.durability ?? 0) > 0)).map((s) => s.id);
}

/** Why a part can't go in a slot: no such slot, the wrong kind, made for another vehicle, or its tech unknown. */
export function fitRefusal(
  def: Vehicle,
  slot: string,
  part: Part | undefined,
  knows: (tech: string) => boolean,
): 'slot' | 'kind' | 'fits' | 'tech' | null {
  const s = def.slots.find((x) => x.id === slot);
  if (!s) return 'slot';
  if (!part || part.kind !== s.kind) return 'kind';
  if (!part.fits.includes(def.id)) return 'fits';
  return s.tech && !knows(s.tech) ? 'tech' : null;
}
