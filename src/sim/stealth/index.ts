import { hasComponent } from 'bitecs';
import * as v from 'valibot';
import { persist } from '../persist';
import type { Content } from '../../content';
import { SIM_STEP } from '../../core/fixedStep';
import { EQUIP_SLOTS } from '../../content/slots';
import { getNoise, setPerception } from '../ai/senses';
import { getCombat, type StrikeStats } from '../combat';
import type { Inventory } from '../inventory';
import { PlayerState, type PlayerHandle } from '../player';
import { claimOffHand } from '../player/held';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { getClock } from '../time';
import { peekZombies } from '../zombies';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Turns the worn flashlight on or off (`on` omitted: toggle). L key or the HUD's light button. */
    'stealth/flashlight': { on?: boolean };
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    /** Rook silently took down the zombie `eid` at (x, z). */
    'stealth/takedown': { eid: number; x: number; z: number };
    /** The flashlight went on or off; `why` says if it was the battery running out or there being none. */
    'stealth/flashlight': { on: boolean; why: 'toggle' | 'flat' | 'noBattery' | 'removed' };
  }
}

interface FlashlightView {
  /** A flashlight is worn in the tool slot. */
  worn: boolean;
  on: boolean;
  /** 0..1 of the current battery. */
  charge: number;
  /** Spare batteries in the backpack. */
  spares: number;
}

export interface Stealth {
  flashlight(): FlashlightView;
  /** Whether (x, z) is lit by the flashlight beam (walls block it). */
  inBeam(x: number, z: number): boolean;
  /** The zombie a takedown would hit now, or −1. */
  takedownTarget(): number;
  /** How loud Rook is right now (metres of noise radius; 0 = silent). */
  loudness(): number;
}

const TOOL = EQUIP_SLOTS.indexOf('tool');
const TAKEDOWN: StrikeStats = {
  id: 'takedown',
  damage: 1e6,
  damageType: 'edged',
  range: 3,
  arc: Math.PI * 2,
  knockback: 0,
  stagger: 0,
  critChance: 0,
  feedback: 'small',
};

/**
 * Noise, light and stealth (B15, GAME_PLAN §5): Rook's footsteps make noise (walking a little,
 * sprinting a lot, crouching none); darkness shortens how far zombies see him unless he's lit; the
 * worn flashlight lights a cone that shows him but slows zombies caught in it, and drinks
 * batteries; and a zombie that hasn't noticed him can be taken down silently from behind (never a
 * Brute or a night hunter). Light and darkness reach the AI through the senses' `Perception`.
 */
export function registerStealth(sim: Simulation, content: Content, player: PlayerHandle, inventory: Inventory): Stealth {
  const rules = content.balance.stealth;
  const light = rules.flashlight;
  const noise = getNoise(sim);
  const combat = getCombat(sim, content);
  const { Transform: T, Velocity: V } = sim.c;
  const e = player.eid;
  const cosBeam = Math.cos(((light.angle / 2) * Math.PI) / 180);
  const cosBehind = Math.cos((rules.takedown.behind * Math.PI) / 180);
  let on = false,
    lastStep = -Infinity,
    wasInteract = false,
    busy = 0,
    target = -1;

  const lamp = () => {
    const s = inventory.equipment.slots[TOOL];
    return s && content.items.has(s.item) && content.items.get(s.item).charge ? s : null;
  };
  // A lit flashlight is in his other hand (B63).
  claimOffHand(sim, () => (on ? (lamp()?.item ?? '') : ''));
  const switchTo = (ctx: SimContext, want: boolean, why: 'toggle' | 'flat' | 'noBattery' | 'removed') => {
    if (want === on) return;
    on = want;
    ctx.events.emit('stealth/flashlight', { on, why });
  };
  /** Puts a fresh battery in from the backpack; false if there's none. */
  const reload = (s: { durability: number; item: string }): boolean => {
    if (inventory.backpack.remove(light.battery, 1) !== 1) return false;
    s.durability = content.items.get(s.item).charge ?? 0;
    inventory.bump(); // the backpack changed: views refresh
    return true;
  };

  const inBeam = (x: number, z: number): boolean => {
    if (!on || combat.isDead(e)) return false;
    const dx = x - T.x[e]!,
      dz = z - T.z[e]!;
    const d = Math.hypot(dx, dz);
    if (d > light.range || d < 1e-6) return d < 1e-6;
    const cos = (dx * Math.sin(T.rot[e]!) + dz * Math.cos(T.rot[e]!)) / d;
    return cos >= cosBeam && sim.collision.segmentClear(T.x[e]!, T.z[e]!, x, z);
  };
  setPerception(sim, {
    // An unlit Rook is harder to see in the dark; with his light on he's seen at full range.
    visibility: () => (on ? 1 : rules.darkness[getClock(sim)?.phase() ?? 'day']),
    slowAt: (x, z) => (inBeam(x, z) ? light.slow : 1),
  });

  const flashlightTick = (ctx: SimContext) => {
    for (const c of ctx.commands) if (c.type === 'stealth/flashlight') wantLight(ctx, c.payload.on ?? !on);
    const s = lamp();
    if (!s) return switchTo(ctx, false, 'removed');
    if (!on) return;
    s.durability -= ctx.dt;
    if (s.durability <= 0 && !reload(s)) {
      s.durability = 0;
      switchTo(ctx, false, 'flat');
    }
  };
  const wantLight = (ctx: SimContext, want: boolean) => {
    const s = lamp();
    if (!want || !s) return switchTo(ctx, false, 'toggle');
    if (s.durability > 0 || reload(s)) switchTo(ctx, true, 'toggle');
    else ctx.events.emit('stealth/flashlight', { on: false, why: 'noBattery' });
  };

  const footsteps = (now: number) => {
    const state = player.Player.state[e];
    const w = content.balance.water;
    const swimming = state === PlayerState.Swim && Math.hypot(sim.c.Velocity.x[e] ?? 0, sim.c.Velocity.z[e] ?? 0) > 0.3;
    let r =
      state === PlayerState.Sprint
        ? content.balance.ai.sprintNoise
        : state === PlayerState.Walk
          ? rules.walkNoise
          : swimming
            ? rules.walkNoise * w.swimNoise
            : 0;
    if (player.Player.water[e] === 1) r *= w.wadeNoise; // wading splashes (B26)
    if (r > 0 && now - lastStep >= rules.footstepEvery) {
      noise.emit(T.x[e]!, T.z[e]!, r, now, true);
      lastStep = now;
    }
  };

  /** The nearest unaware, non-Brute zombie Rook is right behind, within reach. */
  const findTarget = (): number => {
    const z = peekZombies(sim);
    if (!z || combat.isDead(e)) return -1;
    let best = -1,
      bestD = rules.takedown.reach;
    for (const o of combat.grid.query(T.x[e]!, T.z[e]!, rules.takedown.reach + 0.5)) {
      if (o === e || combat.isDead(o) || !hasComponent(sim.world, o, z.Zombie)) continue;
      const def = content.zombies.all[z.Zombie.type[o]!];
      if (!def || def.behavior === 'brute' || z.brain.bb.hunter[o] || z.brain.awareness(o) === 2) continue;
      const dx = T.x[e]! - T.x[o]!,
        dz = T.z[e]! - T.z[o]!,
        d = Math.hypot(dx, dz);
      if (d > bestD || d < 1e-6) continue;
      // Behind it: Rook is within `behind` degrees of straight back from where it faces.
      const back = -(dx * Math.sin(T.rot[o]!) + dz * Math.cos(T.rot[o]!)) / d;
      if (back < cosBehind) continue;
      [best, bestD] = [o, d];
    }
    return best;
  };
  const takedown = (ctx: SimContext, o: number) => {
    const x = T.x[o]!,
      z = T.z[o]!;
    T.rot[e] = Math.atan2(x - T.x[e]!, z - T.z[e]!);
    if (!combat.hitOne(ctx, e, o, TAKEDOWN)) return;
    busy = rules.takedown.time;
    player.Attack.swingId[e] = (player.Attack.swingId[e]! + 1) & 0xffff; // plays the swing
    ctx.events.emit('stealth/takedown', { eid: o, x, z });
  };

  // After the player's controls and the zombie AI, before the inventory, base and scavenging use the
  // same interact key: a takedown takes the press first.
  sim.addSystem(
    'stealth/player',
    (ctx) => {
      const now = sim.tick * ctx.dt;
      flashlightTick(ctx);
      if (combat.isDead(e)) {
        [busy, target, wasInteract] = [0, -1, false];
        return;
      }
      footsteps(now);
      const pressed = player.Player.interact[e] === 1 && !wasInteract;
      wasInteract = player.Player.interact[e] === 1;
      if (busy > 0) {
        busy -= ctx.dt;
        player.Player.state[e] = PlayerState.Attack;
        V.x[e] = V.z[e] = 0;
        player.Player.interact[e] = 0;
        target = -1;
        return;
      }
      target = findTarget();
      if (target >= 0 && pressed) {
        takedown(ctx, target);
        player.Player.interact[e] = 0; // the press was the takedown's
      }
    },
    MOVEMENT_ORDER - 7,
  );

  // Saves (B21): whether the flashlight is on (its charge is on the item).
  persist(sim, { key: 'stealth', schema: v.object({ on: v.boolean() }), save: () => ({ on }), load: (d) => void (on = d.on) });
  return {
    flashlight: () => {
      const s = lamp();
      const full = s ? (content.items.get(s.item).charge ?? 1) : 1;
      return { worn: !!s, on, charge: s ? Math.max(0, s.durability) / full : 0, spares: inventory.backpack.count(light.battery) };
    },
    inBeam,
    takedownTarget: () => target,
    loudness: () => noise.loudness(sim.tick * SIM_STEP, 0.6),
  };
}
