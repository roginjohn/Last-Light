import { modifiersOf, type Modifiers } from '../progression/modifiers';
import type { Content } from '../../content';
import { getCombat, weaponStats, type Combat, type StrikeStats } from '../combat';
import { f32 } from '../components';
import type { SimContext, Simulation } from '../simulation';
import { spend, type StaminaStores } from './stamina';

/** Rook's melee attack state (B08). */
export interface AttackStores {
  /** Index into `content.weapons.all`, or −1 for bare hands. */
  weapon: Int16Array;
  durability: Float32Array;
  /** Seconds into the current swing, or −1 when not swinging. */
  time: Float32Array;
  dirX: Float32Array;
  dirZ: Float32Array;
  /** Counts swings, so visuals can tell a new swing from a long one. */
  swingId: Uint16Array;
  /** 1 once this swing's impact frame has run. */
  struck: Uint8Array;
  /** Seconds a buffered attack press stays valid. */
  buffer: Float32Array;
  /** Timing scale for this swing (1, or tiredSwingScale when out of stamina). */
  scale: Float32Array;
}

export interface AttackInput {
  attack: boolean;
  /** World-space aim direction (toward the cursor), or 0,0 to swing where Rook faces. */
  aimX: number;
  aimZ: number;
}

/**
 * A ranged hand (B50): while `active`, the attack input draws and fires it instead of swinging.
 * The lazily loaded arsenal sets it. `busy` is true while drawing or between shots (Rook faces
 * `A.dirX/dirZ` and moves slower); a dodge cancels it.
 */
export interface RangedHand {
  active(e: number): boolean;
  step(
    ctx: SimContext,
    e: number,
    input: AttackInput,
    P: StaminaStores,
    tuning: Content['balance']['player'],
    facing: number,
    dodging: boolean,
  ): void;
  busy(e: number): boolean;
  cancel(e: number): void;
  moveScale: number;
}

interface WeaponTiming {
  stats: StrikeStats;
  windup: number;
  cooldown: number;
  staminaCost: number;
}

/**
 * Swing timeline (B08, BUILD_PLAN.md §5.7): wind-up → impact frame (arc sweep) → recovery. Uses
 * weapon data; out of stamina, swings are slower instead of blocked. Hits wear the weapon down;
 * at 0 durability it breaks and Rook fights bare-handed.
 */
export class PlayerAttack {
  readonly A: AttackStores;
  readonly combat: Combat;
  /** Movement speed scale while swinging. */
  readonly moveScale: number;
  private readonly weapons: WeaponTiming[];
  private readonly unarmed: WeaponTiming;

  private readonly mods: Modifiers;
  /** The ranged hand, once the arsenal (B50) has loaded. */
  ranged: RangedHand | null = null;

  constructor(
    sim: Simulation,
    private readonly content: Content,
  ) {
    this.mods = modifiersOf(sim);
    const n = f32().length;
    this.A = {
      weapon: new Int16Array(n).fill(-1),
      durability: f32(),
      time: f32().fill(-1),
      dirX: f32(),
      dirZ: f32(),
      swingId: new Uint16Array(n),
      struck: new Uint8Array(n),
      buffer: f32(),
      scale: f32().fill(1),
    };
    this.combat = getCombat(sim, content);
    this.moveScale = content.balance.combat.swingMoveScale;
    this.weapons = content.weapons.all.map((w) => ({
      stats: weaponStats(content, w.id),
      windup: w.windup,
      cooldown: w.cooldown,
      staminaCost: w.staminaCost,
    }));
    const u = content.balance.combat.unarmed;
    this.unarmed = { stats: weaponStats(content, null), windup: u.windup, cooldown: u.cooldown, staminaCost: u.staminaCost };
  }

  /** Puts a weapon (content id) in Rook's hand at full durability, or null for bare hands. */
  equip(e: number, weaponId: string | null): void {
    const i = weaponId ? this.content.weapons.all.findIndex((w) => w.id === weaponId) : -1;
    if (weaponId && i < 0) throw new Error(`Unknown weapon "${weaponId}"`);
    this.A.weapon[e] = i;
    this.A.durability[e] = i >= 0 ? this.content.weapons.all[i]!.durability : 0;
  }

  /** Puts back a weapon by index with the durability it had (B10: backpack recovery). */
  restore(e: number, weapon: number, durability: number): void {
    this.A.weapon[e] = weapon;
    this.A.durability[e] = weapon >= 0 ? durability : 0;
  }

  weaponId(e: number): string | null {
    return this.content.weapons.all[this.A.weapon[e]!]?.id ?? null;
  }

  swinging(e: number): boolean {
    return this.A.time[e]! >= 0 || !!this.ranged?.busy(e);
  }

  /** Movement speed scale now: slower while swinging, drawing or firing. */
  moveScaleOf(e: number): number {
    return this.A.time[e]! >= 0 ? this.moveScale : this.ranged?.busy(e) ? this.ranged.moveScale : 1;
  }

  /** A dodge may cancel a swing's recovery, but not its wind-up. */
  canDodge(e: number): boolean {
    return this.A.time[e]! < 0 || this.A.struck[e] === 1;
  }

  cancel(e: number): void {
    this.A.time[e] = -1;
    this.ranged?.cancel(e);
  }

  /** Advances the swing; starts a buffered one if Rook is free. `facing` is his yaw. */
  step(
    ctx: SimContext,
    e: number,
    input: AttackInput,
    P: StaminaStores,
    tuning: Content['balance']['player'],
    facing: number,
    dodging: boolean,
  ): void {
    const A = this.A;
    if (this.ranged?.active(e)) {
      A.time[e] = -1; // the melee weapon is on the belt
      A.buffer[e] = 0;
      this.ranged.step(ctx, e, input, P, tuning, facing, dodging);
      return;
    }
    if (input.attack) A.buffer[e] = tuning.inputBuffer + ctx.dt;
    if (A.time[e]! >= 0) this.advance(ctx, e);
    if (A.time[e]! < 0 && !dodging && A.buffer[e]! > 0) this.start(e, input, P, tuning, facing);
    A.buffer[e] = Math.max(0, A.buffer[e]! - ctx.dt);
  }

  private timing(e: number): WeaponTiming {
    return this.weapons[this.A.weapon[e]!] ?? this.unarmed;
  }

  private start(e: number, input: AttackInput, P: StaminaStores, tuning: Content['balance']['player'], facing: number): void {
    const A = this.A,
      w = this.timing(e);
    const len = Math.hypot(input.aimX, input.aimZ);
    A.dirX[e] = len > 1e-3 ? input.aimX / len : Math.sin(facing);
    A.dirZ[e] = len > 1e-3 ? input.aimZ / len : Math.cos(facing);
    const cost = w.staminaCost * this.mods.factor('swing.stamina'); // perks (B20)
    const tired = P.stamina[e]! < cost;
    A.scale[e] = tired ? this.content.balance.combat.tiredSwingScale : 1;
    if (!tired) spend(e, P, tuning, cost);
    A.time[e] = 0;
    A.struck[e] = 0;
    A.buffer[e] = 0;
    A.swingId[e] = (A.swingId[e]! + 1) & 0xffff;
  }

  private advance(ctx: SimContext, e: number): void {
    const A = this.A,
      w = this.timing(e);
    A.time[e] = A.time[e]! + ctx.dt;
    const scale = A.scale[e]!;
    if (!A.struck[e] && A.time[e]! >= w.windup * scale) {
      A.struck[e] = 1;
      const k = this.mods.factor('swing.damage'); // perks (B20)
      const hits = this.combat.strike(ctx, e, A.dirX[e]!, A.dirZ[e]!, k === 1 ? w.stats : { ...w.stats, damage: w.stats.damage * k });
      if (hits > 0 && A.weapon[e]! >= 0) this.wear(ctx, e);
    }
    if (A.time[e]! >= w.cooldown * scale) A.time[e] = -1;
  }

  private wear(ctx: SimContext, e: number): void {
    const A = this.A;
    A.durability[e] = A.durability[e]! - 1;
    if (A.durability[e]! > 0) return;
    const id = this.weaponId(e) ?? '';
    A.weapon[e] = -1;
    A.durability[e] = 0;
    ctx.events.emit('combat/weaponBroke', { eid: e, weapon: id });
  }
}
