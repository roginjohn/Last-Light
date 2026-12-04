import { hasComponent } from 'bitecs';
import type { Content } from '../../content';
import type { Weapon } from '../../content/schemas';
import { getNoise } from '../ai/senses';
import { getCombat, type StrikeStats } from '../combat';
import { EQUIP_SLOTS } from '../../content/slots';
import type { Inventory } from '../inventory';
import type { Stack } from '../inventory/containers';
import type { AttackInput, RangedHand } from '../player/attack';
import { spend, type StaminaStores } from '../player/stamina';
import type { PlayerHandle } from '../player';
import type { SimContext, Simulation } from '../simulation';
import { getZombies } from '../zombies';
import { effective, wearShot } from './mods';

/** One projectile in flight (B50): an arrow, a bolt, a pebble, a pellet or a round. */
export interface Projectile {
  id: number;
  weapon: string;
  x: number;
  z: number;
  /** Where it was fired from (the tracer's tail). */
  x0: number;
  z0: number;
  dx: number;
  dz: number;
  speed: number;
  /** Metres it may still fly. */
  left: number;
  /** The shooter's eye height (B52): it flies over a deck's parapet when fired from above it. */
  eye?: number;
  /** Bodies it may still pass through. */
  pierce: number;
  stats: StrikeStats;
  /** The ammo to leave on the ground where it stops, or "" (a gun's rounds aren't found again). */
  recover: string;
  hit: number[];
  /** 1 once it has stopped (it's removed after the render sees it once). */
  done: boolean;
}

declare module '../../core/events' {
  interface GameEventMap {
    /** A ranged weapon fired (B50). `noise` is how far it was heard. */
    'arsenal/fired': { weapon: string; x: number; z: number; dirX: number; dirZ: number; noise: number; gun: boolean; silenced: boolean };
    /** Attack with no ammo for the raised weapon: a dry click. */
    'arsenal/empty': { weapon: string; ammo: string };
    /** A ranged weapon wore out, or a mod (a silencer) did. */
    'arsenal/broke': { weapon: string; mod: string };
  }
}

const RANGED = EQUIP_SLOTS.indexOf('ranged');

/**
 * Rook's ranged hand (B50, GAME_PLAN §6): with a ranged weapon raised, Attack draws (the weapon's
 * windup) and fires one shot (each pellet a projectile), then waits out the cooldown. A shot uses
 * one of its ammo from the backpack, wears the weapon, and makes its noise where it was fired:
 * a bow is heard a few metres off, a rifle across the map (roaming hordes and zombies come to it).
 * Aim snaps to the nearest zombie within a small cone; with no aim at all (touch, no drag) Rook
 * shoots the nearest zombie ahead of him in range.
 */
export function createHand(sim: Simulation, content: Content, inv: Inventory, rook: PlayerHandle) {
  const rules = content.balance.arsenal!;
  const combat = getCombat(sim, content);
  const zombies = getZombies(sim, content);
  const noise = getNoise(sim);
  const { Transform: T, Body } = sim.c;
  const A = rook.Attack;
  const projectiles: Projectile[] = [];
  let time = -1,
    fired = false,
    buffer = 0,
    scale = 1,
    nextId = 1;
  const rad = Math.PI / 180;

  const stackOf = (): Stack | null => inv.equipment.slots[RANGED] ?? null;
  const weaponOf = (s: Stack | null): Weapon | null => (s && content.weapons.has(s.item) ? content.weapons.get(s.item) : null);

  /** The nearest zombie (by angle) inside `cone` degrees of (bx, bz) and in range with a clear line. */
  /** Eye height of a body (B52): shots from up on a deck pass over its parapet. */
  const EYE = 1.4;
  const assist = (x: number, z: number, bx: number, bz: number, cone: number, range: number, eye: number): [number, number] | null => {
    if (cone <= 0) return null;
    const cosCone = Math.cos(cone * rad);
    let best: [number, number] | null = null,
      bestDot = cosCone;
    for (const t of combat.grid.query(x, z, range)) {
      if (!hasComponent(sim.world, t, zombies.Zombie) || combat.isDead(t)) continue;
      const dx = T.x[t]! - x,
        dz = T.z[t]! - z;
      const d = Math.hypot(dx, dz);
      if (d < 1e-3 || d > range) continue;
      const dot = (dx * bx + dz * bz) / d;
      if (dot <= bestDot || !sim.collision.segmentClear(x, z, T.x[t]!, T.z[t]!, eye)) continue;
      bestDot = dot;
      best = [dx / d, dz / d];
    }
    return best;
  };

  const start = (
    ctx: SimContext,
    e: number,
    input: AttackInput,
    P: StaminaStores,
    tuning: Content['balance']['player'],
    facing: number,
  ) => {
    const s = stackOf(),
      w = weaponOf(s);
    buffer = 0;
    if (!s || !w?.shot) return;
    if (inv.backpack.count(w.shot.ammo) <= 0) {
      ctx.events.emit('arsenal/empty', { weapon: w.id, ammo: w.shot.ammo });
      return;
    }
    const eff = effective(content, w, s);
    const len = Math.hypot(input.aimX, input.aimZ);
    let bx = len > 1e-3 ? input.aimX / len : Math.sin(facing),
      bz = len > 1e-3 ? input.aimZ / len : Math.cos(facing);
    const snap = assist(T.x[e]!, T.z[e]!, bx, bz, len > 1e-3 ? rules.assistCone : rules.autoCone, eff.range, (T.y[e] ?? 0) + EYE);
    if (snap) [bx, bz] = snap;
    A.dirX[e] = bx;
    A.dirZ[e] = bz;
    const tired = P.stamina[e]! < eff.stamina;
    scale = tired ? content.balance.combat.tiredSwingScale : 1;
    if (!tired && eff.stamina > 0) spend(e, P, tuning, eff.stamina);
    time = 0;
    fired = false;
  };

  const fire = (ctx: SimContext, e: number) => {
    const s = stackOf(),
      w = weaponOf(s);
    if (!s || !w?.shot) return;
    if (inv.backpack.remove(w.shot.ammo, 1) < 1) return;
    const eff = effective(content, w, s);
    const shot = w.shot;
    const x = T.x[e]!,
      z = T.z[e]!;
    const stats: StrikeStats = {
      id: w.id,
      damage: eff.damage,
      damageType: w.damageType,
      range: eff.range,
      arc: 0,
      knockback: w.knockback,
      stagger: w.stagger,
      critChance: eff.crit,
      feedback: w.feedback,
      armorPierce: shot.armorPierce,
    };
    const base = Math.atan2(A.dirX[e]!, A.dirZ[e]!);
    for (let i = 0; i < shot.pellets; i++) {
      const a = base + (shot.pellets > 1 || shot.spread > 0 ? (ctx.rng.next() - 0.5) * shot.spread * rad : 0);
      const r = Body.radius[e] ?? 0.3;
      projectiles.push({
        id: nextId++,
        weapon: w.id,
        x: x + Math.sin(a) * r,
        z: z + Math.cos(a) * r,
        x0: x,
        z0: z,
        dx: Math.sin(a),
        dz: Math.cos(a),
        speed: shot.speed,
        left: eff.range,
        eye: (T.y[e] ?? 0) + EYE,
        pierce: shot.pierce,
        stats,
        recover: shot.recover > 0 && ctx.rng.next() < shot.recover ? shot.ammo : '',
        hit: [],
        done: false,
      });
    }
    const silenced = eff.noise < w.noise;
    noise.emit(x, z, eff.noise, ctx.tick * ctx.dt, true);
    for (const mod of wearShot(s)) ctx.events.emit('arsenal/broke', { weapon: w.id, mod });
    s.durability -= 1;
    if (s.durability <= 0) {
      inv.equipment.slots[RANGED] = null;
      ctx.events.emit('arsenal/broke', { weapon: w.id, mod: '' });
    }
    inv.bump();
    ctx.events.emit('arsenal/fired', { weapon: w.id, x, z, dirX: A.dirX[e]!, dirZ: A.dirZ[e]!, noise: eff.noise, gun: shot.gun, silenced });
  };

  const hand: RangedHand = {
    moveScale: rules.moveScale,
    active: (e) => e === rook.eid && inv.raised(),
    busy: (e) => e === rook.eid && time >= 0,
    cancel: () => {
      time = -1;
      buffer = 0;
    },
    step(ctx, e, input, P, tuning, facing, dodging) {
      if (input.attack) buffer = tuning.inputBuffer + ctx.dt;
      if (time >= 0) {
        const w = weaponOf(stackOf());
        time += ctx.dt;
        if (!w) time = -1;
        else {
          if (!fired && time >= w.windup * scale) {
            fired = true;
            fire(ctx, e);
          }
          if (time >= w.cooldown * scale) time = -1;
        }
      }
      if (time < 0 && !dodging && buffer > 0) start(ctx, e, input, P, tuning, facing);
      buffer = Math.max(0, buffer - ctx.dt);
    },
  };

  /** Flies every projectile one tick: stops at walls, hits zombies along the way (through `pierce` of them). */
  const fly = (ctx: SimContext) => {
    for (let i = projectiles.length - 1; i >= 0; i--) if (projectiles[i]!.done) projectiles.splice(i, 1);
    for (const p of projectiles) {
      const step = Math.min(p.speed * ctx.dt, p.left);
      let nx = p.x + p.dx * step,
        nz = p.z + p.dz * step;
      let len = step;
      const eye = p.eye ?? -Infinity;
      if (!sim.collision.segmentClear(p.x, p.z, nx, nz, eye)) {
        // Find where the wall is (to a few cm): halve the clear part.
        let lo = 0,
          hi = step;
        for (let k = 0; k < 6; k++) {
          const mid = (lo + hi) / 2;
          if (sim.collision.segmentClear(p.x, p.z, p.x + p.dx * mid, p.z + p.dz * mid, eye)) lo = mid;
          else hi = mid;
        }
        len = lo;
        nx = p.x + p.dx * len;
        nz = p.z + p.dz * len;
        p.left = 0;
      }
      // Bodies along the segment, nearest first.
      const mx = (p.x + nx) / 2,
        mz = (p.z + nz) / 2;
      const along: [number, number][] = [];
      for (const t of combat.grid.query(mx, mz, len / 2 + 1.5)) {
        if (p.hit.includes(t) || !hasComponent(sim.world, t, zombies.Zombie) || combat.isDead(t)) continue;
        const rx = T.x[t]! - p.x,
          rz = T.z[t]! - p.z;
        const s = Math.max(0, Math.min(len, rx * p.dx + rz * p.dz));
        const off = Math.hypot(rx - p.dx * s, rz - p.dz * s);
        if (off <= (Body.radius[t] ?? 0.3) + 0.08) along.push([s, t]);
      }
      along.sort((a, b) => a[0] - b[0]);
      for (const [s, t] of along) {
        if (!combat.land(ctx, rook.eid, t, p.dx, p.dz, p.stats)) continue;
        p.hit.push(t);
        if (p.pierce-- <= 0) {
          nx = p.x + p.dx * s;
          nz = p.z + p.dz * s;
          p.left = 0;
          break;
        }
      }
      p.x = nx;
      p.z = nz;
      p.left -= len;
      if (p.left <= 1e-6) {
        p.done = true;
        // An arrow, bolt or pebble can be found again where it stopped (just short of a wall).
        if (p.recover) inv.drop(p.x - p.dx * 0.3, p.z - p.dz * 0.3, [{ item: p.recover, count: 1 }]);
      }
    }
  };

  return {
    hand,
    fly,
    projectiles: projectiles as readonly Projectile[],
    /** The raised weapon and the ammo for it in the backpack (the HUD). */
    raised: (): { weapon: string; ammo: string; count: number } | null => {
      const w = inv.raised() ? weaponOf(stackOf()) : null;
      return w?.shot ? { weapon: w.id, ammo: w.shot.ammo, count: inv.backpack.count(w.shot.ammo) } : null;
    },
    /** Seconds into the draw (−1 idle) and whether it has fired (the held-weapon pose). */
    pose: () => ({ time, fired }),
  };
}
