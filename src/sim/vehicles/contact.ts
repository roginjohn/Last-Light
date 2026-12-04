import { hasComponent } from 'bitecs';
import type { Vehicle } from '../../content/schemas';
import type { StrikeStats } from '../combat';
import type { OwnedVehicle } from '../garage';
import type { SimContext } from '../simulation';
import { forwardSpeed } from './handling';
import { rideOf, type CarState, type DriveWorld, type Ride } from './world';

/**
 * A ram's outcome (B35, GAME_PLAN §13: "ramming is limited"): what the zombie takes and how much
 * speed the vehicle keeps, from the speed, the masses and the ram level. Something too heavy for
 * the vehicle (a Brute, or anything for a bicycle) stops it dead and only staggers.
 */
export function ramOutcome(
  speed: number,
  vehicleMass: number,
  zombieMass: number,
  ram: number,
  rules: { ramMin: number; ramDamage: number; ramBonus: number },
  stops: boolean,
): { damage: number; keep: number; stopped: boolean } {
  if (speed < rules.ramMin) return { damage: 0, keep: 0.9, stopped: false };
  if (stops || vehicleMass < zombieMass * 3) return { damage: 0, keep: 0, stopped: true };
  const share = vehicleMass / (vehicleMass + zombieMass);
  return {
    damage: rules.ramDamage * speed * share * (1 + rules.ramBonus * ram),
    keep: Math.max(0.4, 1 - (zombieMass / (vehicleMass + zombieMass)) * 1.5),
    stopped: false,
  };
}

/** A zombie's weight for ramming: heavier the harder it is to knock back (a Brute weighs several walkers). */
export const zombieMass = (knockbackResist: number): number => 70 * (1 + 4 * knockbackResist);

/** The part a hit lands on: the ram bar while it lasts, else the engine, else the wheels. */
export function frontSlot(veh: OwnedVehicle, def: Vehicle): string | null {
  for (const kind of ['ram', 'engine', 'wheels'] as const) {
    const slot = def.slots.find((s) => s.kind === kind && (veh.parts[s.id]?.durability ?? 0) > 0);
    if (slot) return slot.id;
  }
  return null;
}

/**
 * Wears a fitted part by `amount` (never below 0). Returns true if this wore out a required part
 * (the vehicle won't drive until it's repaired or replaced).
 */
export function wear(veh: OwnedVehicle, def: Vehicle, slot: string, amount: number): boolean {
  const f = veh.parts[slot];
  if (!f || amount <= 0 || f.durability <= 0) return false;
  f.durability = Math.max(0, f.durability - amount);
  return f.durability === 0 && !!def.slots.find((s) => s.id === slot)?.required;
}

const RAM: StrikeStats = {
  id: 'vehicle',
  damage: 0,
  damageType: 'blunt',
  range: 6,
  arc: Math.PI * 2,
  knockback: 0,
  stagger: 0.8,
  critChance: 0,
  feedback: 'large',
};
/** Seconds before the same zombie can be rammed again. */
const RAM_AGAIN = 0.6;
/** Zombie blows on a vehicle: one per this many seconds per zombie touching it. */
const BLOW = 1.2;

/** Zombies in the driven vehicle's path: lighter ones are rammed, heavier ones stop it; every hit wears the front. */
export function ram(w: DriveWorld, ctx: SimContext, uid: number, hitAt: Map<number, number>, t: number): void {
  const r = rideOf(w, uid);
  const stats = w.statsOf(uid);
  if (!r || !stats) return;
  const { c, h } = r;
  const fx = Math.sin(c.heading),
    fz = Math.cos(c.heading);
  const f = forwardSpeed(c);
  for (const z of touching(w, c, h.length / 2, h.width / 2)) {
    const lz = ((w.sim.c.Transform.x[z] ?? 0) - c.x) * fx + ((w.sim.c.Transform.z[z] ?? 0) - c.z) * fz;
    if (lz * f <= 0 || (hitAt.get(z) ?? -1) > t) continue;
    hitAt.set(z, t + RAM_AGAIN);
    hit(w, ctx, r, z, Math.abs(f), stats.ram);
  }
}

/** One ram at `speed` m/s: the zombie takes the blow (or the vehicle stops dead), the vehicle slows and its front wears. */
function hit(w: DriveWorld, ctx: SimContext, r: Ride, z: number, speed: number, ramLevel: number): void {
  const { c, veh, def, h } = r;
  const type = w.content.zombies.all[w.zombies.Zombie.type[z] ?? 0];
  const o = ramOutcome(speed, h.mass, zombieMass(type?.knockbackResist ?? 0), ramLevel, w.rules, type?.behavior === 'brute');
  if (o.damage > 0) {
    const killed = (w.combat.Health.hp[z] ?? 0) <= o.damage;
    w.combat.hitOne(ctx, c.eid, z, { ...RAM, damage: o.damage, knockback: speed * 0.5, range: h.length });
    ctx.events.emit('vehicle/rammed', { uid: c.uid, zombie: z, killed });
  } else if (o.stopped) {
    w.combat.hitOne(ctx, c.eid, z, { ...RAM, damage: 1, range: h.length });
    ctx.events.emit('vehicle/stopped', { uid: c.uid, zombie: z });
  }
  c.vx *= o.keep;
  c.vz *= o.keep;
  const slot = frontSlot(veh, def);
  const amount = (speed * w.rules.wearPerHit * (o.stopped ? 2 : 1)) / (1 + ramLevel);
  if (slot && speed >= w.rules.ramMin && wear(veh, def, slot, amount)) w.broke(ctx, veh, slot);
}

/** Live zombies whose bodies overlap the vehicle's box (grown by `pad`). */
function touching(w: DriveWorld, c: CarState, halfL: number, halfW: number, pad = 0): number[] {
  const fx = Math.sin(c.heading),
    fz = Math.cos(c.heading);
  const T = w.sim.c.Transform;
  return w.combat.grid.query(c.x, c.z, halfL + 1.5 + pad).filter((z) => {
    if (!hasComponent(w.sim.world, z, w.zombies.Zombie) || w.combat.isDead(z)) return false;
    const dx = (T.x[z] ?? 0) - c.x,
      dz = (T.z[z] ?? 0) - c.z;
    const zr = (w.sim.c.Body.radius[z] ?? 0.3) + pad;
    return Math.abs(dx * fz - dz * fx) <= halfW + zr && Math.abs(dx * fx + dz * fz) <= halfL + zr;
  });
}

/** A fitted part picked from a seed (a zombie's blow lands somewhere). */
function anyPart(veh: OwnedVehicle, def: Vehicle, seed: number): string | null {
  const fitted = def.slots.filter((s) => (veh.parts[s.id]?.durability ?? 0) > 0);
  return fitted[Math.abs(Math.imul(seed, 2654435761)) % Math.max(1, fitted.length)]?.id ?? null;
}

/**
 * Zombies touching a vehicle batter it (B35); at night, each hour wears every part of vehicles
 * parked away from the Garage (GAME_PLAN §13: "a vehicle parked outside the walls can be smashed");
 * a boat tied up at a mooring is out of reach (B36). Armor lets only its share of the wear through (B49).
 */
export function batter(w: DriveWorld, ctx: SimContext, t: number, night: number | null): void {
  if (t >= w.timers.blow) {
    w.timers.blow = t + BLOW;
    for (const uid of w.cars.keys()) blows(w, ctx, uid, t);
  }
  const hour = night ?? -1;
  if (hour === w.timers.nightHour) return;
  w.timers.nightHour = hour;
  if (hour >= 0) nightWear(w, ctx);
}

/** The share of wear its armor lets through (B49: armor plates, hull plating; 1 with none). */
export const unarmored = (w: DriveWorld, uid: number): number => 1 - (w.statsOf(uid)?.armor ?? 0);

function blows(w: DriveWorld, ctx: SimContext, uid: number, t: number): void {
  const r = rideOf(w, uid);
  if (!r) return;
  const hits = touching(w, r.c, r.h.length / 2, r.h.width / 2, 0.6).filter((z) => !w.combat.isDisabled(z));
  for (const z of hits) {
    const slot = anyPart(r.veh, r.def, z + Math.floor(t));
    if (slot && wear(r.veh, r.def, slot, w.rules.wearPerBlow * unarmored(w, uid))) w.broke(ctx, r.veh, slot);
  }
  if (hits.length) w.bump();
}

function nightWear(w: DriveWorld, ctx: SimContext): void {
  const g = w.garage.garageAt();
  for (const uid of w.cars.keys()) {
    const r = rideOf(w, uid);
    if (!r || uid === w.driving || r.veh.moored || (g && Math.hypot(r.c.x - g.x, r.c.z - g.z) <= w.rules.safe)) continue;
    const k = unarmored(w, uid);
    for (const s of r.def.slots) if (wear(r.veh, r.def, s.id, w.rules.nightWear * k)) w.broke(ctx, r.veh, s.id);
  }
  w.bump();
}
