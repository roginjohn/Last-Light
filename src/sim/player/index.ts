import { addComponent, query } from 'bitecs';
import * as v from 'valibot';
import { persist, S } from '../persist';
import type { Balance, Content } from '../../content';
import { f32 } from '../components';
import { modifiersOf } from '../progression/modifiers';
import { readInput, type Input } from './input';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { claimHand, initHands } from './held';
import { PlayerAttack, type AttackStores } from './attack';
import { regen, spend } from './stamina';
import { waterBand } from '../water';

/**
 * Rook's controller (B06, BUILD_PLAN.md §5.6): walk, sprint, crouch and dodge on a stamina budget,
 * with dodge invulnerability frames and ~120 ms input buffering; melee swings from B08 (`attack.ts`).
 * Every number comes from content. Collision and sliding happen in the core movement system.
 */
declare module '../../core/events' {
  interface GameEventMap {
    'player/respawned': { eid: number };
    /** Rook just went down at (x, z) (B10: the backpack drops here). */
    'player/down': { eid: number; x: number; z: number };
  }
}

declare module '../../core/commands' {
  interface GameCommandMap {
    /**
     * One frame of player input. `move` is world-space (length ≤ 1), `sprint` is held, and
     * `crouch`/`dodge`/`attack` are presses (edges). `aim` is the world-space direction toward the
     * cursor (0,0 = none). Several may arrive in one tick; presses are never lost.
     */
    'player/input': {
      move: { x: number; z: number };
      sprint: boolean;
      crouch: boolean;
      dodge: boolean;
      attack?: boolean;
      aim?: { x: number; z: number };
      /** Interact/repair key, held (B10). */
      interact?: boolean;
    };
  }
}

export const PLAYER_VISUAL = 'player/rook';

/** What Rook is doing; the renderer and (later) noise, animation and the HUD read it. */
/** `Player.seated` while hanging from a zipline (B52); 1 is a boat or open seat, 2 a cab. */
export const ZIPLINE_SEAT = 3;

export const PlayerState = {
  Idle: 0,
  Walk: 1,
  Sprint: 2,
  Crouch: 3,
  CrouchWalk: 4,
  Dodge: 5,
  Attack: 6,
  Down: 7,
  Repair: 8,
  Swim: 9,
  /** In a vehicle (B35): the vehicle moves him; he doesn't walk, swing or dodge. */
  Seated: 10,
} as const;
type PlayerStateId = (typeof PlayerState)[keyof typeof PlayerState];

interface PlayerStores {
  state: Uint8Array;
  stamina: Float32Array;
  /** Stamina regeneration multiplier: 1 normally, 0 when starving or parched (B16 survival sets it). */
  regenScale: Float32Array;
  /** Seconds until stamina starts regenerating. */
  regenWait: Float32Array;
  /** 1 after stamina ran dry, until it's back above sprintMinStamina. */
  exhausted: Uint8Array;
  crouched: Uint8Array;
  /** Seconds left in the current dodge (0 = not dodging). */
  dodgeLeft: Float32Array;
  dodgeCooldown: Float32Array;
  dodgeX: Float32Array;
  dodgeZ: Float32Array;
  /** Seconds a buffered dodge press stays valid. */
  dodgeBuffer: Float32Array;
  /** 1 while the interact key is held (B10: the base module repairs walls with it). */
  interact: Uint8Array;
  /** Water band under Rook (B26): 0 dry, 1 wading, 2 swimming. */
  water: Uint8Array;
  /** 0..1: how full the backpack is (the inventory sets it; a full pack slows swimming, B26). */
  load: Float32Array;
  /** In a vehicle (B35): 0 on foot, 1 riding in the open (bicycle, motorbike), 2 shut inside (pickup: hits can't reach him). */
  seated: Uint8Array;
}

type Tuning = Balance['player'];

export interface PlayerHandle {
  eid: number;
  Player: PlayerStores;
  /** Weapon, durability and swing state. */
  Attack: AttackStores;
  attack: PlayerAttack;
  /** True during the dodge's invulnerability window (combat checks this from B08). */
  isInvulnerable(eid: number): boolean;
  /** Where Rook gets back up; the base module moves it to its home (B10). */
  home: { x: number; z: number };
}

const players = new WeakMap<Simulation, PlayerHandle>();

/** The simulation's player, if one was registered (other modules, e.g. the base, act on him). */
export function playerOf(sim: Simulation): PlayerHandle | undefined {
  return players.get(sim);
}

export function registerPlayer(sim: Simulation, content: Content, spawn = { x: 0, z: 0 }): PlayerHandle {
  const tuning = content.balance.player;
  const water = content.balance.water;
  const attack = new PlayerAttack(sim, content);
  const { Velocity, Visual, Body, Prey, Transform } = sim.c;
  const n = f32().length;
  const Player: PlayerStores = {
    state: new Uint8Array(n),
    stamina: f32(),
    water: new Uint8Array(n),
    load: f32(),
    regenScale: f32().fill(1),
    regenWait: f32(),
    exhausted: new Uint8Array(n),
    crouched: new Uint8Array(n),
    dodgeLeft: f32(),
    dodgeCooldown: f32(),
    dodgeX: f32(),
    dodgeZ: f32(),
    dodgeBuffer: f32(),
    interact: new Uint8Array(n),
    seated: new Uint8Array(n),
  };
  const home = { x: spawn.x, z: spawn.z };
  const eid = sim.spawn(spawn.x, 0, spawn.z);
  addComponent(sim.world, eid, Velocity);
  addComponent(sim.world, eid, Visual);
  addComponent(sim.world, eid, Body);
  addComponent(sim.world, eid, Player);
  addComponent(sim.world, eid, Prey); // zombies hunt Rook
  Visual.kind[eid] = PLAYER_VISUAL;
  Body.radius[eid] = tuning.radius;
  Body.gates[eid] = 1; // Rook opens the base's gate (zombies have to break it)
  Player.stamina[eid] = tuning.staminaMax;
  attack.equip(eid, tuning.startWeapon);
  const combat = attack.combat;
  combat.makeHittable(eid, tuning.maxHealth);
  let downFor = 0,
    grace = 0;

  const P_down = (ctx: SimContext, e: number) => {
    if (Player.state[e] !== PlayerState.Down) {
      const T = ctx.world.components.Transform;
      ctx.events.emit('player/down', { eid: e, x: T.x[e]!, z: T.z[e]! });
    }
    Player.state[e] = PlayerState.Down;
    Player.interact[e] = 0;
    Player.dodgeLeft[e] = 0;
  };
  // Perks (B20) change sprint speed, dodge cost, stamina regen and armor: a tuned copy, rebuilt when they change.
  const mods = modifiersOf(sim);
  let tuned = tuning,
    seen = -1;
  const effective = (e: number): Tuning => {
    if (mods.version === seen) return tuned;
    seen = mods.version;
    tuned = {
      ...tuning,
      sprintSpeed: mods.apply('sprint.speed', tuning.sprintSpeed),
      dodgeCost: mods.apply('dodge.stamina', tuning.dodgeCost),
      staminaRegen: mods.apply('stamina.regen', tuning.staminaRegen),
    };
    combat.Defense.armor[e] = Math.min(0.9, mods.bonus('armor'));
    return tuned;
  };
  // Held input carries over ticks that get no command (e.g. several ticks in one slow frame).
  const held: Input = { mx: 0, mz: 0, sprint: false, crouchPresses: 0, dodge: false, attack: false, aimX: 0, aimZ: 0, interact: false };
  sim.addSystem(
    'player/control',
    (ctx) => {
      const input = readInput(ctx, held);
      for (const e of query(ctx.world, [Player, Velocity])) {
        // Down (GAME_PLAN §5 death rule): lie still, then wake at home; the inventory drops the bag, survival lifts low needs.
        if (combat.isDead(e)) {
          P_down(ctx, e);
          if ((downFor += ctx.dt) >= tuning.respawnTime) {
            downFor = 0;
            combat.revive(e, tuning.maxHealth);
            const T = ctx.world.components.Transform;
            T.x[e] = T.px[e] = home.x;
            T.z[e] = T.pz[e] = home.z;
            Player.stamina[e] = tuning.staminaMax;
            grace = tuning.respawnGrace;
            attack.cancel(e);
            ctx.events.emit('player/respawned', { eid: e });
          }
          continue;
        }
        Player.interact[e] = input.interact ? 1 : 0;
        // In a vehicle (B35): the driving module moves him; shut inside, nothing reaches him.
        if (Player.seated[e]) {
          Velocity.x[e] = Velocity.z[e] = 0;
          Player.state[e] = PlayerState.Seated;
          attack.cancel(e);
          combat.Defense.immune[e] = Player.seated[e] === 2 ? 1 : 0;
          regen(e, Player, effective(e), ctx.dt);
          continue;
        }
        const T = ctx.world.components.Transform;
        const band = waterBand(sim, T.x[e]!, T.z[e]!);
        Player.water[e] = band;
        stepPlayer(ctx, e, band === 2 ? swimming(input) : input, Player, effective(e), attack, band, water);
        // Out of breath in deep water: he loses health slowly (never at once; B26).
        if (band === 2 && Player.stamina[e]! <= 0) combat.hurt(ctx, e, water.drown * ctx.dt, 'internal');
        // Dodge invulnerability frames make hits miss; crouching makes Rook harder to see.
        grace = Math.max(0, grace - ctx.dt);
        const iframes = Player.dodgeLeft[e]! > 0 && tuning.dodgeDuration - Player.dodgeLeft[e]! < tuning.dodgeIframes - 1e-6;
        combat.Defense.immune[e] = iframes || grace > 0 ? 1 : 0;
        Prey.crouched[e] = Player.crouched[e]!;
      }
    },
    MOVEMENT_ORDER - 10,
  );
  // After movement turns Rook to face where he walks: hold the swing direction while swinging.
  sim.addSystem(
    'player/face',
    (ctx) => {
      const { Transform } = ctx.world.components;
      for (const e of query(ctx.world, [Player]))
        if (attack.swinging(e)) Transform.rot[e] = Math.atan2(attack.A.dirX[e]!, attack.A.dirZ[e]!);
    },
    MOVEMENT_ORDER + 1,
  );

  const handle: PlayerHandle = {
    eid,
    Player,
    Attack: attack.A,
    attack,
    home,
    isInvulnerable: (e) => Player.dodgeLeft[e]! > 0 && tuning.dodgeDuration - Player.dodgeLeft[e]! < tuning.dodgeIframes - 1e-6,
  };
  // Saves (B21): where Rook stands, his health and stamina (the weapon's wear is the inventory's).
  persist(sim, {
    key: 'player',
    schema: v.object({ x: S.num, z: S.num, rot: S.num, health: S.num, stamina: S.num }),
    save: () => ({
      x: Transform.x[eid]!,
      z: Transform.z[eid]!,
      rot: Transform.rot[eid]!,
      health: combat.Health.hp[eid]!,
      stamina: Player.stamina[eid]!,
    }),
    load: (d) => {
      Transform.x[eid] = Transform.px[eid] = d.x;
      Transform.z[eid] = Transform.pz[eid] = d.z;
      Transform.rot[eid] = d.rot;
      combat.Health.hp[eid] = Math.max(1, Math.min(combat.Health.max[eid]!, d.health));
      Player.stamina[eid] = Math.max(0, Math.min(tuning.staminaMax, d.stamina));
    },
  });
  // The hand (B63): riding takes it, a swing shows the weapon swung, else the melee weapon in hand.
  initHands(sim, content);
  claimHand(sim, 100, (e) => (Player.seated[e] ? { kind: 'vehicle', item: '' } : null));
  claimHand(sim, 90, (e) => (attack.swinging(e) ? { kind: 'melee', item: attack.weaponId(e) ?? '' } : null));
  claimHand(sim, 0, (e) => {
    const id = attack.weaponId(e);
    return id ? { kind: 'melee', item: id } : null;
  });
  players.set(sim, handle);
  return handle;
}

type WaterTuning = Balance['water'];

/** What a swimmer can do (B26): move, nothing else (no swings, dodges, sprinting or crouching). */
const swimInput: Input = { mx: 0, mz: 0, sprint: false, crouchPresses: 0, dodge: false, attack: false, aimX: 0, aimZ: 0, interact: false };
function swimming(input: Input): Input {
  swimInput.mx = input.mx;
  swimInput.mz = input.mz;
  swimInput.aimX = input.aimX;
  swimInput.aimZ = input.aimZ;
  return swimInput;
}

function stepPlayer(
  ctx: SimContext,
  e: number,
  input: Input,
  P: PlayerStores,
  t: Tuning,
  attack: PlayerAttack,
  band = 0,
  w?: WaterTuning,
): void {
  const dt = ctx.dt;
  if (band === 2 && w) return stepSwim(ctx, e, input, P, t, attack, w);
  if (input.crouchPresses % 2 === 1) P.crouched[e] = P.crouched[e] ? 0 : 1;
  if (input.dodge) P.dodgeBuffer[e] = t.inputBuffer + dt; // counts this tick too
  P.dodgeCooldown[e] = Math.max(0, P.dodgeCooldown[e]! - dt);
  if (attack.canDodge(e) && tryStartDodge(ctx, e, input, P, t)) attack.cancel(e);
  P.dodgeBuffer[e] = Math.max(0, P.dodgeBuffer[e]! - dt);
  attack.step(ctx, e, input, P, t, ctx.world.components.Transform.rot[e]!, P.dodgeLeft[e]! > 0);
  if (P.dodgeLeft[e]! > 0) stepDodge(ctx, e, P, t);
  else stepLocomotion(ctx, e, input, P, t, attack.moveScaleOf(e) * (band === 1 && w ? w.wadeSpeed : 1));
  if (attack.swinging(e) && P.dodgeLeft[e]! <= 0) P.state[e] = PlayerState.Attack;
}

/** Swimming (B26): slower (a full pack more so), stamina drains, no weapons, dodges or crouching. */
function stepSwim(ctx: SimContext, e: number, input: Input, P: PlayerStores, t: Tuning, attack: PlayerAttack, w: WaterTuning): void {
  P.crouched[e] = 0;
  if (attack.swinging(e)) attack.cancel(e);
  P.dodgeLeft[e] = 0;
  const speed = t.walkSpeed * w.swimSpeed * (1 - w.packSlow * (P.load[e] ?? 0));
  accelerate(e, ctx.world.components.Velocity, input.mx * speed, input.mz * speed, t, ctx.dt);
  spend(e, P, t, w.swimDrain * ctx.dt);
  P.exhausted[e] = 1;
  P.state[e] = PlayerState.Swim;
}

/** Starts a buffered dodge when it's allowed: not mid-dodge, off cooldown, and enough stamina. */
function tryStartDodge(ctx: SimContext, e: number, input: Input, P: PlayerStores, t: Tuning): boolean {
  if (P.dodgeLeft[e]! > 0 || P.dodgeBuffer[e]! <= 0 || P.dodgeCooldown[e]! > 0 || P.stamina[e]! < t.dodgeCost) return false;
  // Dodge where the stick points, or straight ahead when standing still.
  const len = Math.hypot(input.mx, input.mz);
  const rot = ctx.world.components.Transform.rot[e]!;
  P.dodgeX[e] = len > 0.1 ? input.mx / len : Math.sin(rot);
  P.dodgeZ[e] = len > 0.1 ? input.mz / len : Math.cos(rot);
  P.dodgeLeft[e] = t.dodgeDuration;
  P.dodgeBuffer[e] = 0;
  P.crouched[e] = 0;
  spend(e, P, t, t.dodgeCost);
  return true;
}

function stepDodge(ctx: SimContext, e: number, P: PlayerStores, t: Tuning): void {
  const V = ctx.world.components.Velocity;
  V.x[e] = P.dodgeX[e]! * t.dodgeSpeed;
  V.z[e] = P.dodgeZ[e]! * t.dodgeSpeed;
  P.dodgeLeft[e] = Math.max(0, P.dodgeLeft[e]! - ctx.dt);
  if (P.dodgeLeft[e]! === 0) P.dodgeCooldown[e] = t.dodgeCooldown;
  P.state[e] = PlayerState.Dodge;
  regen(e, P, t, ctx.dt);
}

function stepLocomotion(ctx: SimContext, e: number, input: Input, P: PlayerStores, t: Tuning, speedScale: number): void {
  const moving = Math.hypot(input.mx, input.mz) > 0.05;
  if (P.exhausted[e] && P.stamina[e]! >= t.sprintMinStamina) P.exhausted[e] = 0;
  const sprinting = input.sprint && moving && !P.exhausted[e];
  if (sprinting) P.crouched[e] = 0;
  const crouched = P.crouched[e] === 1;
  const speed = (sprinting ? t.sprintSpeed : crouched ? t.crouchSpeed : t.walkSpeed) * speedScale;
  accelerate(e, ctx.world.components.Velocity, input.mx * speed, input.mz * speed, t, ctx.dt);
  if (sprinting) {
    spend(e, P, t, t.sprintDrain * ctx.dt);
    if (P.stamina[e]! <= 0) P.exhausted[e] = 1;
  } else regen(e, P, t, ctx.dt);
  P.state[e] = stateFor(crouched, sprinting, moving);
}

function stateFor(crouched: boolean, sprinting: boolean, moving: boolean): PlayerStateId {
  if (crouched) return moving ? PlayerState.CrouchWalk : PlayerState.Crouch;
  if (sprinting) return PlayerState.Sprint;
  return moving ? PlayerState.Walk : PlayerState.Idle;
}

/** Moves velocity toward the target by at most acceleration·dt (deceleration when slowing down). */
function accelerate(e: number, V: { x: Float32Array; z: Float32Array }, tx: number, tz: number, t: Tuning, dt: number): void {
  const dx = tx - V.x[e]!,
    dz = tz - V.z[e]!;
  const gap = Math.hypot(dx, dz);
  if (gap < 1e-6) return;
  const slowing = Math.hypot(tx, tz) < Math.hypot(V.x[e]!, V.z[e]!);
  const step = Math.min(gap, (slowing ? t.deceleration : t.acceleration) * dt);
  V.x[e] = V.x[e]! + (dx / gap) * step;
  V.z[e] = V.z[e]! + (dz / gap) * step;
}
