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
import { weatherToday } from '../radio';
import { seatFishing } from '../fishing/seat';
import { getScavenge } from '../scavenge';
import type { Container } from '../inventory/containers';
import { boatsTick, boatY, haul, landing, moor } from './boats';
import { aboardOf, type AboardAction, type WinchRefusal } from './aboard';
import { modifiersOf } from '../progression/modifiers';
import { debugReady } from './ready';
import { cargoSide } from './cargo';
import { batter, ram } from './contact';
import { forwardSpeed } from './handling';
import { driveTick, type HeldInput } from './motion';
import {
  isBoat,
  keep,
  nearest,
  park,
  rideOf,
  syncCars,
  towCandidate,
  towerOf,
  unpark,
  type CarState,
  type DriveWorld,
  type Ride,
} from './world';

export type { CarState } from './world';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** The driver's input this frame (B35): where to go, the brake (held), the horn and lights (pressed). */
    'vehicle/drive': { mx: number; mz: number; brake: boolean; horn: boolean; lights: boolean; sail?: boolean };
    /** Hauls a boat, not in use, to a launch spot (B36, from the Garage tab). */
    'vehicle/haul': { uid: number; launch: string };
    /** Debug only (`?debug=1`, tests): a vehicle of that kind with its best parts and a full tank, beside Rook. */
    'vehicle/debugReady': { vehicle: string };
    /**
     * Fast travel and a mobile outpost (B49): Rook goes aboard (at the wheel of) that vehicle wherever it
     * is, or (`uid` null) leaves what he drives where it is, a boat at anchor, and stands at (x, z).
     */
    'vehicle/board': { uid: number | null; x?: number; z?: number };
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
  /** Whether Rook could step out of what he's in now: a boat (B36) only beside land. */
  canExit(): boolean;
  /**
   * Aboard what he drives (B49): what holding E would do (sleep, haul the net) and how far along it
   * is; why the net can't be hauled (undefined: no winch), hauls left today, and whether its sail is up
   * (undefined: no sail).
   */
  aboard(): {
    action: AboardAction | null;
    progress: number;
    winch: WinchRefusal | null | undefined;
    hauls: number;
    sail: boolean | undefined;
  } | null;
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
  /** The first fuel in the backpack: fuel, or what pours in like it (B42: biodiesel). */
  const fuelItem = () => [rules.fuel, ...rules.also].find((f) => inventory.backpack.count(f) > 0) ?? null;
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
    waves: () => weatherToday(sim)?.waves ?? 1,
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
  const input: HeldInput = { mx: 0, mz: 0, brake: false, horn: false, lights: false, sail: false };
  const hitAt = new Map<number, number>();
  const boxes = new Map<number, Container>();
  const board = aboardOf(w, inventory, (uid) => boxes.get(uid) ?? null);
  // A salvage hook (B49) speeds searching from the boat's seat: a modifier while aboard one.
  const mods = modifiersOf(sim);
  let hooked = 0;
  const hook = () => {
    const k = w.driving !== null ? (garage.stats(w.driving)?.salvage ?? 0) : 0;
    if (k === hooked) return;
    hooked = k;
    mods.set('vehicle:hook', k > 0 ? [{ stat: 'loot.time', op: 'mul', value: 1 - k }] : []);
    sim.events.emit('progress/modifiers', {});
  };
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
    const refuel = !!stats && stats.fuel > 0 && r.veh.fuel < stats.tank - 0.01 && fuelItem() !== null;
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
  /**
   * Out of a boat only onto land (or a pier); `force` (he died) drops him where it is; `to` (fast
   * travel away, B49) leaves it where it is, a boat at anchor, and puts him there.
   */
  const exit = (ctx: SimContext, force = false, to?: { x: number; z: number }) => {
    const r = w.driving !== null ? rideOf(w, w.driving) : null;
    const land = r && isBoat(r.h) && !to ? landing(w, r, free) : null;
    if (r && isBoat(r.h) && !land && !force && !to) return void ctx.events.emit('vehicle/noLand', { uid: r.c.uid });
    w.driving = null;
    player.Player.seated[e] = 0;
    if (!r) return;
    r.c.vx = r.c.vz = 0;
    r.c.lights = false;
    r.c.sail = false;
    if (to) {
      T.x[e] = T.px[e] = to.x;
      T.z[e] = T.pz[e] = to.z;
      if (isBoat(r.h)) r.veh.moored = true;
    } else if (land) {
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
    const f = fuelItem();
    if (!f || inventory.backpack.remove(f, 1) < 1) return;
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
    if (w.driving !== null) return whileDriving(ctx, { on, pressed, released, press });
    onFoot(ctx, on, released, press);
  };
  const whileDriving = (ctx: SimContext, k: { on: boolean; pressed: boolean; released: boolean; press: number }) => {
    const r = w.driving !== null ? rideOf(w, w.driving) : null;
    if (!r) return;
    if (w.combat.isDead(e)) {
      exit(ctx, true);
      held = Infinity;
      return;
    }
    // Beside something to search from the seat (a wreck, from a boat: B37), E salvages instead.
    // From a boat out on the water, E with a rod casts (B43).
    const busy = (getScavenge(sim)?.target() ?? -1) >= 0 || seatFishing(sim);
    // Aboard with a bunk or a net winch (B49), holding E sleeps or hauls; a tap still gets out.
    const mine = !busy && board.action(r) !== null;
    if (busy) board.reset();
    else board.step(ctx, r, k.on, e);
    const go = mine ? k.released && k.press < TAP : k.pressed;
    if (!go || busy || w.driving === null || Math.abs(speedOf(w.driving)) >= EXIT_BELOW) return;
    exit(ctx);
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

  /** Fast travel to or from a mobile outpost (B49): aboard it where it lies, or off what he drives. */
  const goAboard = (ctx: SimContext, p: { uid: number | null; x?: number; z?: number }) => {
    if (p.uid === null) return void (w.driving !== null && exit(ctx, false, { x: p.x ?? T.x[e] ?? 0, z: p.z ?? T.z[e] ?? 0 }));
    const r = w.driving === null ? rideOf(w, p.uid) : null;
    if (!r) return;
    T.x[e] = T.px[e] = r.c.x;
    T.z[e] = T.pz[e] = r.c.z;
    enter(ctx, r);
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
  const readInput = (ctx: SimContext) => {
    for (const cmd of ctx.commands) {
      if (cmd.type === 'vehicle/debugReady') debugReady(w, cmd.payload.vehicle, T.x[e] ?? 0, T.z[e] ?? 0);
      if (cmd.type === 'vehicle/haul') haul(w, ctx, cmd.payload.uid, cmd.payload.launch);
      if (cmd.type === 'vehicle/board') goAboard(ctx, cmd.payload);
      if (cmd.type !== 'vehicle/drive') continue;
      const p = cmd.payload;
      Object.assign(input, {
        mx: p.mx,
        mz: p.mz,
        brake: p.brake,
        horn: input.horn || p.horn,
        lights: input.lights || p.lights,
        sail: input.sail || !!p.sail,
      });
    }
  };
  sim.addSystem(
    'vehicles',
    (ctx) => {
      syncCars(w);
      readInput(ctx);
      interact(ctx);
      hook();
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
      boatsTick(w, ctx, t, w.waves(), turnOf());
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
    canExit: () => {
      const r = w.driving !== null ? rideOf(w, w.driving) : null;
      return !r || !isBoat(r.h) || !!landing(w, r, free);
    },
    aboard: () => {
      const r = w.driving !== null ? rideOf(w, w.driving) : null;
      if (!r) return null;
      const stats = garage.stats(r.c.uid);
      return {
        action: board.action(r),
        progress: board.progress()?.progress ?? 0,
        winch: board.winchWhy(r),
        hauls: board.haulsLeft(r),
        sail: (stats?.sail ?? 0) > 0 ? !!r.c.sail : undefined,
      };
    },
    version: () => version,
  };
  drivings.set(sim, handle);
  return handle;
}
