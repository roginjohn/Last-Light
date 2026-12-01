import type { Content } from '../../content';
import { WorldMap } from '../../world';
import { addGroundField, getNoise } from '../ai/senses';
import type { BaseHandle } from '../base';
import { getCombat } from '../combat';
import type { Garage, OwnedVehicle } from '../garage';
import type { Inventory } from '../inventory';
import { PlayerState, type PlayerHandle } from '../player';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { getClock } from '../time';
import { getZombies } from '../zombies';
import { getRadio } from '../radio';
import type { Container } from '../inventory/containers';
import { boatsTick, boatY, isBoat, landing, launchSpot, moor } from './boats';
import { cargoSide } from './cargo';
import { batter, ram } from './contact';
import { forwardSpeed } from './handling';
import { driveTick, type HeldInput } from './motion';
import { keep, nearest, park, rideOf, syncCars, towCandidate, towerOf, unpark, type CarState, type DriveWorld, type Ride } from './world';

export type { CarState } from './world';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** The driver's input this frame (B35): where to go, the brake (held), the horn and lights (pressed). */
    'vehicle/drive': { mx: number; mz: number; brake: boolean; horn: boolean; lights: boolean };
    /** Hauls a boat, not in use, to a launch spot (B36, from the Garage tab). */
    'vehicle/haul': { uid: number; launch: string };
    /** Debug only (`?debug=1`, tests): a vehicle of that kind with its best parts and a full tank, beside Rook. */
    'vehicle/debugReady': { vehicle: string };
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    'vehicle/entered': { uid: number; name: string };
    'vehicle/exited': { uid: number };
    'vehicle/rammed': { uid: number; zombie: number; killed: boolean };
    'vehicle/stopped': { uid: number; zombie: number };
    'vehicle/crashed': { uid: number; impact: number };
    'vehicle/empty': { uid: number; name: string };
    'vehicle/refuelled': { uid: number; litres: number };
    'vehicle/hitched': { uid: number; trailer: number; on: boolean };
    'vehicle/broke': { uid: number; name: string; slot: string };
    'vehicle/horn': { x: number; z: number };
    /** Out on open water there's nowhere to step out (B36). */
    'vehicle/noLand': { uid: number };
    'vehicle/moored': { uid: number; moored: boolean };
    'vehicle/hauled': { uid: number; launch: string };
  }
}

/** What E does beside a vehicle, and why it can't (the prompt). */
export interface VehicleAction {
  uid: number;
  name: string;
  action: 'enter' | 'hitch' | 'unhitch';
  /** Its tank isn't full and Rook carries fuel: holding E pours it. */
  refuel: boolean;
  /** Why it won't go: the required slots still empty or worn out (ids). */
  missing: string[];
}

export interface Driving {
  /** The vehicle Rook drives, or null. */
  driving(): number | null;
  car(uid: number): Readonly<CarState> | null;
  /** Forward speed of a vehicle, m/s. */
  speed(uid: number): number;
  /** What interact would do at (x, z) on foot, or null. */
  actionAt(x: number, z: number): VehicleAction | null;
  /** 0..1 toward pouring the next litre while E is held. */
  pouring(): number;
  version(): number;
}

/** Held this long, E pours fuel instead of getting in (s). */
const TAP = 0.3;
/** Getting out is only allowed below this speed (m/s). */
const EXIT_BELOW = 1.5;

const drivings = new WeakMap<Simulation, Driving>();
export function getDriving(sim: Simulation): Driving | undefined {
  return drivings.get(sim);
}

/**
 * Driving (B35, GAME_PLAN §13, ADR 0040). A vehicle whose required slots are all filled is got into
 * with E; the stick points where to go (`handling.ts`). It burns fuel and is loud, rams lighter
 * zombies (heavier ones stop it dead; every hit wears its front parts), collides with the world,
 * wears its engine and wheels as it goes, and lights the way with headlights that slow zombies caught
 * in them (`motion.ts`, `contact.ts`). A pickup tows a trailer. Parked away from the Garage, vehicles
 * are battered at night. Positions and fuel live in the garage's save part.
 */
export function registerDriving(
  sim: Simulation,
  content: Content,
  garage: Garage,
  inventory: Inventory,
  base: BaseHandle,
  player: PlayerHandle,
): Driving {
  const rules = content.balance.vehicles.drive;
  const clock = getClock(sim);
  const { Transform: T, Velocity: V } = sim.c;
  const e = player.eid;
  let version = 0;
  const w: DriveWorld = {
    sim,
    content,
    rules,
    map: new WorldMap(content.maps.get(content.balance.world.map)),
    combat: getCombat(sim, content),
    zombies: getZombies(sim, content),
    noise: getNoise(sim),
    garage,
    base,
    cars: new Map(),
    driving: null,
    timers: { noise: 0, horn: -1e9, blow: 0, nightHour: -1 },
    statsOf: (uid) => garage.stats(uid),
    stamina: {
      get: () => player.Player.stamina[e] ?? 0,
      spend: (n) => {
        player.Player.stamina[e] = Math.max(0, (player.Player.stamina[e] ?? 0) - n);
        player.Player.regenWait[e] = content.balance.player.regenDelay;
      },
    },
    bump: () => {
      version++;
      garage.changed();
    },
    broke: (ctx, veh, slot) => {
      w.bump();
      ctx.events.emit('vehicle/broke', { uid: veh.uid, name: veh.name, slot });
    },
  };
  const input: HeldInput = { mx: 0, mz: 0, brake: false, horn: false, lights: false };
  const hitAt = new Map<number, number>();
  const boxes = new Map<number, Container>();
  /** How hard the driven boat turns (rad/s), for its lean. */
  let lastHeading = 0;
  const turnOf = () => {
    const c = w.driving !== null ? w.cars.get(w.driving) : undefined;
    if (!c) return 0;
    const d = Math.atan2(Math.sin(c.heading - lastHeading), Math.cos(c.heading - lastHeading));
    lastHeading = c.heading;
    return d * 20;
  };
  let wasHeld = false,
    held = 0,
    pourLeft = 0;
  const speedOf = (uid: number) => {
    const c = w.cars.get(uid);
    return c ? forwardSpeed(c) : 0;
  };

  const actionAt = (x: number, z: number): VehicleAction | null => {
    const r = nearest(w, x, z);
    if (!r) return null;
    const base = { uid: r.c.uid, name: r.veh.name, refuel: false, missing: [] as string[] };
    if (r.def.towed) {
      if (towerOf(w, r.c.uid)) return { ...base, action: 'unhitch' };
      return towCandidate(w, r) ? { ...base, action: 'hitch' } : null;
    }
    const stats = garage.stats(r.c.uid);
    const refuel = !!stats && stats.fuel > 0 && r.veh.fuel < stats.tank - 0.01 && inventory.backpack.count(rules.fuel) > 0;
    return { ...base, action: 'enter', refuel, missing: garage.missing(r.c.uid) };
  };
  base.claim((x, z) => w.driving === null && !!actionAt(x, z));

  const trailerOf = (veh: OwnedVehicle): Ride | null => (veh.tow !== undefined ? rideOf(w, veh.tow) : null);
  const enter = (ctx: SimContext, r: Ride) => {
    if (garage.missing(r.c.uid).length > 0 || garage.job()?.uid === r.c.uid) return;
    w.driving = r.c.uid;
    unpark(w, r.c);
    const t = trailerOf(r.veh);
    if (t) unpark(w, t.c);
    player.Player.seated[e] = r.h.exposed ? 1 : 2;
    if (r.veh.moored) r.veh.moored = false;
    w.bump();
    ctx.events.emit('vehicle/entered', { uid: r.c.uid, name: r.veh.name });
  };

  /** Out on the left, the right, behind or in front: wherever there's room. */
  const stepOut = (r: Ride) => {
    const out = { x: 0, z: 0 };
    const sw = r.h.width / 2 + 0.7,
      sl = r.h.length / 2 + 0.7;
    const s = Math.sin(r.c.heading),
      c = Math.cos(r.c.heading);
    for (const [ax, az] of [
      [-sw, 0],
      [sw, 0],
      [0, -sl],
      [0, sl],
    ] as const) {
      const x = r.c.x + c * ax + s * az,
        z = r.c.z - s * ax + c * az;
      if (w.sim.collision.resolve(x, z, 0.35, out, true)) continue;
      T.x[e] = T.px[e] = x;
      T.z[e] = T.pz[e] = z;
      return;
    }
  };
  const free = (x: number, z: number) => !w.sim.collision.resolve(x, z, 0.35, { x: 0, z: 0 }, true);
  /** Out of a boat only onto land (or a pier); `force` (he died) drops him where it is. */
  const exit = (ctx: SimContext, force = false) => {
    const r = w.driving !== null ? rideOf(w, w.driving) : null;
    const land = r && isBoat(r.h) ? landing(w, r, free) : null;
    if (r && isBoat(r.h) && !land && !force) return void ctx.events.emit('vehicle/noLand', { uid: r.c.uid });
    w.driving = null;
    player.Player.seated[e] = 0;
    if (!r) return;
    r.c.vx = r.c.vz = 0;
    r.c.lights = false;
    if (land) {
      T.x[e] = T.px[e] = land.x;
      T.z[e] = T.pz[e] = land.z;
      moor(w, r);
      ctx.events.emit('vehicle/moored', { uid: r.c.uid, moored: !!r.veh.moored });
    } else if (!isBoat(r.h)) stepOut(r);
    keep(r.c, r.veh);
    park(w, r.c, r.h);
    const t = trailerOf(r.veh);
    if (t) {
      keep(t.c, t.veh);
      park(w, t.c, t.h);
    }
    w.bump();
    ctx.events.emit('vehicle/exited', { uid: r.c.uid });
  };

  const pour = (ctx: SimContext, uid: number) => {
    const veh = garage.vehicles().find((x) => x.uid === uid),
      stats = garage.stats(uid);
    if (!veh || !stats || (pourLeft += ctx.dt) < rules.pour) return;
    pourLeft = 0;
    if (inventory.backpack.remove(rules.fuel, 1) < 1) return;
    inventory.bump();
    veh.fuel = Math.min(stats.tank, veh.fuel + rules.litres);
    w.bump();
    ctx.events.emit('vehicle/refuelled', { uid, litres: veh.fuel });
  };

  const hitch = (ctx: SimContext, t: Ride, on: boolean) => {
    const tower = on ? towCandidate(w, t) : towerOf(w, t.c.uid);
    if (!tower) return;
    if (on) tower.tow = t.c.uid;
    else delete tower.tow;
    w.bump();
    ctx.events.emit('vehicle/hitched', { uid: tower.uid, trailer: t.c.uid, on });
  };

  /** E: on foot a tap gets in (or hitches), holding pours fuel; driving, a tap gets out once nearly stopped. */
  const interact = (ctx: SimContext) => {
    const on = player.Player.interact[e] === 1;
    const pressed = on && !wasHeld,
      released = !on && wasHeld;
    wasHeld = on;
    held = on ? held + ctx.dt : held;
    const press = held;
    if (!on) held = 0;
    if (w.driving !== null) return whileDriving(ctx, pressed);
    onFoot(ctx, on, released, press);
  };
  const whileDriving = (ctx: SimContext, pressed: boolean) => {
    const dead = w.combat.isDead(e);
    if (w.driving === null || !(dead || (pressed && Math.abs(speedOf(w.driving)) < EXIT_BELOW))) return;
    exit(ctx, dead);
    held = Infinity; // this press got him out: letting go mustn't get him back in
  };
  const onFoot = (ctx: SimContext, on: boolean, released: boolean, press: number) => {
    if (!on && !released) return;
    const a = actionAt(T.x[e] ?? 0, T.z[e] ?? 0);
    if (on) return void (a?.refuel && press >= TAP && pour(ctx, a.uid));
    pourLeft = 0;
    const r = a && press < TAP ? rideOf(w, a.uid) : null;
    if (!r || !a) return;
    if (a.action === 'enter') enter(ctx, r);
    else hitch(ctx, r, a.action === 'hitch');
  };

  // Headlights: a cone ahead of a vehicle with its lights on lights the ground and slows zombies in it.
  const lit = (x: number, z: number) => {
    for (const c of w.cars.values()) {
      const reach = c.lights ? (garage.stats(c.uid)?.light ?? 0) : 0;
      const dx = x - c.x,
        dz = z - c.z;
      const d = Math.hypot(dx, dz);
      if (d > reach || d < 0.5) continue;
      if ((dx * Math.sin(c.heading) + dz * Math.cos(c.heading)) / d >= Math.cos(rules.lightAngle)) return true;
    }
    return false;
  };
  addGroundField(sim, { lit, slow: (x, z) => (lit(x, z) ? rules.lightSlow : 1) });

  /** Debug: a vehicle with the best part for every slot, a full tank, parked beside Rook. */
  const debugReady = (id: string) => {
    const def = garage.defOf(id);
    if (!def) return;
    const parts = Object.fromEntries(
      def.slots.flatMap((s) => {
        const best = content.items.all
          .filter((i) => i.part?.kind === s.kind && i.part.fits.includes(id))
          .sort((a, b) => (b.part?.quality ?? 0) - (a.part?.quality ?? 0))[0];
        return best?.part ? [[s.id, { item: best.id, durability: best.part.durability }]] : [];
      }),
    );
    const veh = garage.adopt(id, def.name, parts);
    if (!veh) return;
    veh.fuel = garage.stats(veh.uid)?.tank ?? 0;
    veh.at = (isBoat(def.handling) ? launchSpot(w, 0) : null) ?? { x: (T.x[e] ?? 0) + 2.5, z: T.z[e] ?? 0, rot: 0 };
  };
  /** A boat not in use is hauled to a launch spot (beside any boat already there). */
  const haul = (ctx: SimContext, uid: number, launch: string) => {
    const r = rideOf(w, uid);
    if (!r || !isBoat(r.h) || w.driving === uid) return;
    for (let i = 0; i < 6; i++) {
      const at = launchSpot(w, i, launch);
      if (!at) return;
      if ([...w.cars.values()].some((c) => c.uid !== uid && Math.hypot(c.x - at.x, c.z - at.z) < 2)) continue;
      r.veh.at = at;
      r.veh.moored = true;
      delete r.c.float;
      w.bump();
      return void ctx.events.emit('vehicle/hauled', { uid, launch });
    }
  };
  const readInput = (ctx: SimContext) => {
    for (const cmd of ctx.commands) {
      if (cmd.type === 'vehicle/debugReady') debugReady(cmd.payload.vehicle);
      if (cmd.type === 'vehicle/haul') haul(ctx, cmd.payload.uid, cmd.payload.launch);
      if (cmd.type !== 'vehicle/drive') continue;
      const p = cmd.payload;
      Object.assign(input, { mx: p.mx, mz: p.mz, brake: p.brake, horn: input.horn || p.horn, lights: input.lights || p.lights });
    }
  };
  sim.addSystem(
    'vehicles',
    (ctx) => {
      syncCars(w);
      readInput(ctx);
      interact(ctx);
      const t = sim.tick * ctx.dt;
      if (w.driving !== null) {
        if (!driveTick(w, ctx, w.driving, input, t)) exit(ctx);
        else ram(w, ctx, w.driving, hitAt, t);
        const r = w.driving !== null ? rideOf(w, w.driving) : null;
        if (r && sim.tick % 20 === 0) {
          keep(r.c, r.veh);
          w.bump();
        }
      }
      batter(w, ctx, t, clock?.phase() === 'night' ? Math.floor(clock.hour()) : null);
      boatsTick(w, ctx, t, getRadio(sim)?.weather().waves ?? 0, turnOf());
      cargoSide(w, boxes, inventory, T.x[e] ?? 0, T.z[e] ?? 0);
      for (const c of w.cars.values()) {
        const h = rideOf(w, c.uid)?.h;
        T.x[c.eid] = c.x;
        T.z[c.eid] = c.z;
        T.y[c.eid] = h && isBoat(h) ? boatY(w, c, h.draft ?? 0) : w.map.heightAt(c.x, c.z);
        T.rot[c.eid] = c.heading;
      }
    },
    MOVEMENT_ORDER - 2,
  );
  // After movement and the water's heights: Rook sits where the vehicle is (on a boat, on the water).
  sim.addSystem(
    'vehicles/seat',
    () => {
      const c = w.driving !== null ? w.cars.get(w.driving) : undefined;
      if (!c) return;
      T.x[e] = c.x;
      T.z[e] = c.z;
      if (c.float) T.y[e] = T.y[c.eid] ?? 0;
      T.rot[e] = c.heading;
      V.x[e] = V.z[e] = 0;
      player.Player.state[e] = PlayerState.Seated;
    },
    MOVEMENT_ORDER + 3,
  );

  const handle: Driving = {
    driving: () => w.driving,
    car: (uid) => w.cars.get(uid) ?? null,
    speed: speedOf,
    actionAt: (x, z) => (w.driving === null ? actionAt(x, z) : null),
    pouring: () => (held >= TAP ? Math.min(1, pourLeft / rules.pour) : 0),
    version: () => version,
  };
  drivings.set(sim, handle);
  return handle;
}
