import { addComponent, hasComponent, query, removeComponent } from 'bitecs';
import type { Content } from '../../content';
import { AgentGrid } from '../collision/agents';
import { f32 } from '../components';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';

type FeedbackTier = 'small' | 'medium' | 'large';

/** One hit (B08). The same object is reused for every hit: copy what you need, don't keep it. */
export interface HitEvent {
  attacker: number;
  target: number;
  damage: number;
  crit: boolean;
  killed: boolean;
  /** Where the target was hit, and the direction of the blow (unit vector). */
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  /** Feedback tier (one step bigger on a kill). */
  tier: FeedbackTier;
  weapon: string;
}

/** How a death happened: a landed blow (`attacker` set), a trap (B23), or quiet damage from inside (B16). */
type DeathCause = 'hit' | 'trap' | 'internal';

declare module '../../core/events' {
  interface GameEventMap {
    'combat/hit': HitEvent;
    /**
     * Something with health died, however it happened: traps and internal damage kill without a
     * `combat/hit`, so drops, kill counts and death effects listen here. Reused object.
     */
    'combat/death': { target: number; cause: DeathCause; attacker: number; x: number; z: number };
    'combat/weaponBroke': { eid: number; weapon: string };
  }
}

/** What a swing does; built once per weapon (BUILD_PLAN.md §5.7: weapons are data). */
export interface StrikeStats {
  id: string;
  damage: number;
  damageType: 'blunt' | 'edged';
  range: number;
  /** Full arc width, radians. */
  arc: number;
  knockback: number;
  stagger: number;
  critChance: number;
  feedback: FeedbackTier;
  /** Share of the target's armor ignored (B50: bolts, rifle rounds, blasts). */
  armorPierce?: number;
}

export interface Combat {
  Health: { hp: Float32Array; max: Float32Array };
  /** Damage reduction 0..1, knockback resistance 0..1, and immune = 1 while hits can't land (dodge i-frames). */
  Defense: { armor: Float32Array; knockbackResist: Float32Array; immune: Uint8Array };
  Knockback: { vx: Float32Array; vz: Float32Array; time: Float32Array };
  Stagger: { time: Float32Array };
  /** Present on dead entities; `time` counts up to the corpse being cleared. */
  Dead: { time: Float32Array };
  /** Moving bodies by position, rebuilt each tick. */
  grid: AgentGrid;
  /** Gives an entity health and defenses. */
  makeHittable(eid: number, hp: number, armor?: number, knockbackResist?: number): void;
  /** True while knocked back, staggered or dead: AI and controls leave it alone. */
  isDisabled(eid: number): boolean;
  isDead(eid: number): boolean;
  /** Brings a dead entity back with `hp` health (the player getting up, B09). */
  revive(eid: number, hp: number): void;
  /**
   * Sweeps an arc in front of `attacker` and hits everything alive inside it. Returns how many
   * were hit. Emits one `combat/hit` per target.
   */
  strike(ctx: SimContext, attacker: number, dirX: number, dirZ: number, w: StrikeStats): number;
  /** Hits one target if it's alive, in reach and not immune (zombie claws). Returns whether it landed. */
  hitOne(ctx: SimContext, attacker: number, target: number, w: StrikeStats): boolean;
  /**
   * Damage without a blow: no hit event, no knockback, and armor doesn't help. Survival uses it from
   * inside (hunger, thirst, infection, B16); traps pass `cause` 'trap' (B23), which is why spikes
   * punch through a Brute's armor (GAME_PLAN §6: traps counter Brutes). At 0 the target dies like
   * any other (the player goes down and gets up at home).
   */
  hurt(ctx: SimContext, target: number, amount: number, cause?: 'trap' | 'internal'): void;
  /**
   * Lands a blow on `target` from `attacker` pushed along (nx, nz), with no reach or wall check (B50:
   * a projectile that got there, a blast). Returns whether it landed (alive and not immune).
   */
  land(ctx: SimContext, attacker: number, target: number, nx: number, nz: number, w: StrikeStats): boolean;
}

const combats = new WeakMap<Simulation, Combat>();
const TIER_UP: Record<FeedbackTier, FeedbackTier> = { small: 'medium', medium: 'large', large: 'large' };

/** The simulation's combat module, created (and its systems registered) on first use. */
export function getCombat(sim: Simulation, content: Content): Combat {
  const existing = combats.get(sim);
  if (existing) return existing;
  const rules = content.balance.combat;
  const { Transform, Velocity, Body, Prey } = sim.c;
  const Health = { hp: f32(), max: f32() };
  const Defense = { armor: f32(), knockbackResist: f32(), immune: new Uint8Array(f32().length) };
  const Knockback = { vx: f32(), vz: f32(), time: f32() };
  const Stagger = { time: f32() };
  const Dead = { time: f32() };
  const grid = new AgentGrid();
  const hit: HitEvent = {
    attacker: 0,
    target: 0,
    damage: 0,
    crit: false,
    killed: false,
    x: 0,
    z: 0,
    dirX: 0,
    dirZ: 0,
    tier: 'small',
    weapon: '',
  };
  const isDead = (e: number) => hasComponent(sim.world, e, Dead);
  const corpses: number[] = [];

  const combat: Combat = {
    Health,
    Defense,
    Knockback,
    Stagger,
    Dead,
    grid,
    makeHittable(eid, hp, armor = 0, knockbackResist = 0) {
      addComponent(sim.world, eid, Health);
      Health.hp[eid] = Health.max[eid] = hp;
      Defense.armor[eid] = armor;
      Defense.knockbackResist[eid] = knockbackResist;
    },
    isDead,
    revive(eid, hp) {
      removeComponent(sim.world, eid, Dead);
      addComponent(sim.world, eid, Body);
      Health.hp[eid] = hp;
      Knockback.time[eid] = Stagger.time[eid] = 0;
    },
    isDisabled: (e) => isDead(e) || Knockback.time[e]! > 0 || Stagger.time[e]! > 0,
    hurt(ctx, t, amount, cause = 'internal') {
      if (!hasComponent(ctx.world, t, Health) || isDead(t) || amount <= 0) return;
      Health.hp[t] = Health.hp[t]! - amount;
      if (Health.hp[t]! <= 0) die(ctx, t, cause);
    },
    land(ctx, attacker, t, nx, nz, w) {
      if (!hasComponent(ctx.world, t, Health) || isDead(t) || Defense.immune[t]) return false;
      applyHit(ctx, attacker, t, nx, nz, w);
      return true;
    },
    hitOne(ctx, attacker, t, w) {
      if (!hasComponent(ctx.world, t, Health) || isDead(t) || Defense.immune[t]) return false;
      const dx = Transform.x[t]! - Transform.x[attacker]!,
        dz = Transform.z[t]! - Transform.z[attacker]!;
      const dist = Math.hypot(dx, dz);
      if (dist - Body.radius[t]! - Body.radius[attacker]! > w.range) return false;
      if (!sim.collision.segmentClear(Transform.x[attacker]!, Transform.z[attacker]!, Transform.x[t]!, Transform.z[t]!)) return false; // not through walls (B10)
      applyHit(ctx, attacker, t, dist > 1e-6 ? dx / dist : 0, dist > 1e-6 ? dz / dist : 1, w);
      return true;
    },
    strike(ctx, attacker, dirX, dirZ, w) {
      const ax = Transform.x[attacker]!,
        az = Transform.z[attacker]!;
      const cosHalf = Math.cos(w.arc / 2);
      let hits = 0;
      for (const t of grid.query(ax, az, w.range + 1.5)) {
        if (t === attacker || !hasComponent(ctx.world, t, Health) || isDead(t) || Defense.immune[t]) continue;
        const dx = Transform.x[t]! - ax,
          dz = Transform.z[t]! - az;
        const dist = Math.hypot(dx, dz);
        if (dist - Body.radius[t]! > w.range) continue;
        // Inside the arc, or so close the body overlaps the swing's origin.
        if (dist > Body.radius[t]! && (dx * dirX + dz * dirZ) / dist < cosHalf) continue;
        if (!sim.collision.segmentClear(ax, az, Transform.x[t]!, Transform.z[t]!)) continue; // not through walls
        hits++;
        applyHit(ctx, attacker, t, dist > 1e-6 ? dx / dist : dirX, dist > 1e-6 ? dz / dist : dirZ, w);
      }
      return hits;
    },
  };

  const death = { target: 0, cause: 'hit' as DeathCause, attacker: -1, x: 0, z: 0 };
  function die(ctx: SimContext, t: number, cause: DeathCause, attacker = -1): void {
    Health.hp[t] = 0;
    addComponent(ctx.world, t, Dead);
    Dead.time[t] = 0;
    removeComponent(ctx.world, t, Body); // bodies don't block
    death.target = t;
    death.cause = cause;
    death.attacker = attacker;
    death.x = Transform.x[t]!;
    death.z = Transform.z[t]!;
    ctx.events.emit('combat/death', death);
  }

  function applyHit(ctx: SimContext, attacker: number, t: number, nx: number, nz: number, w: StrikeStats): void {
    // Damage pipeline (BUILD_PLAN.md §5.7): armor → damage type → crit → stagger → death.
    const armor = Defense.armor[t]! * (w.damageType === 'blunt' ? 1 - rules.bluntArmorPierce : 1) * (1 - (w.armorPierce ?? 0));
    const crit = ctx.rng.next() < w.critChance;
    const damage = w.damage * (crit ? rules.critMultiplier : 1) * (1 - armor);
    Health.hp[t] = Health.hp[t]! - damage;
    const resist = Defense.knockbackResist[t]!;
    // Spread the push over whole ticks so the distance is exactly the weapon's knockback.
    const pushTime = Math.ceil(rules.knockbackTime / ctx.dt - 1e-9) * ctx.dt;
    const push = (w.knockback * (1 - resist)) / pushTime;
    Knockback.vx[t] = nx * push;
    Knockback.vz[t] = nz * push;
    Knockback.time[t] = push > 0 ? pushTime - 1e-6 : 0;
    Stagger.time[t] = Math.max(Stagger.time[t]!, w.stagger * (1 - resist * 0.5));
    const killed = Health.hp[t]! <= 0;
    if (killed) die(ctx, t, 'hit', attacker);
    hit.attacker = attacker;
    hit.target = t;
    hit.damage = damage;
    hit.crit = crit;
    hit.killed = killed;
    hit.x = Transform.x[t]!;
    hit.z = Transform.z[t]!;
    hit.dirX = nx;
    hit.dirZ = nz;
    hit.tier = killed ? TIER_UP[w.feedback] : w.feedback;
    hit.weapon = w.id;
    ctx.events.emit('combat/hit', hit);
  }

  // After AI steering, before movement: knockback and stagger override velocity; corpses lie still.
  sim.addSystem(
    'combat/effects',
    (ctx) => {
      corpses.length = 0;
      for (const e of query(ctx.world, [Health, Velocity])) {
        if (isDead(e)) {
          Velocity.x[e] = Velocity.z[e] = 0;
          Dead.time[e] = Dead.time[e]! + ctx.dt;
          if (Dead.time[e]! >= rules.corpseLinger && !hasComponent(ctx.world, e, Prey)) corpses.push(e); // the player gets up instead
          continue;
        }
        if (Knockback.time[e]! > 0) {
          Velocity.x[e] = Knockback.vx[e]!;
          Velocity.z[e] = Knockback.vz[e]!;
          Knockback.time[e] = Math.max(0, Knockback.time[e]! - ctx.dt);
        } else if (Stagger.time[e]! > 0) Velocity.x[e] = Velocity.z[e] = 0;
        Stagger.time[e] = Math.max(0, Stagger.time[e]! - ctx.dt);
      }
      for (const e of corpses) sim.despawn(e);
    },
    MOVEMENT_ORDER - 1,
  );
  // After movement: index where everyone ended up, for next tick's swings.
  sim.addSystem(
    'combat/grid',
    (ctx) => {
      grid.clear();
      for (const e of query(ctx.world, [Body, Transform])) grid.insert(e, Transform.x[e]!, Transform.z[e]!);
    },
    MOVEMENT_ORDER + 5,
  );
  combats.set(sim, combat);
  return combat;
}

/** Strike stats for a content weapon (or bare hands), built once. */
export function weaponStats(content: Content, weaponId: string | null): StrikeStats {
  if (!weaponId) {
    const u = content.balance.combat.unarmed;
    return {
      id: 'fists',
      damage: u.damage,
      damageType: 'blunt',
      range: u.range,
      arc: (u.arc * Math.PI) / 180,
      knockback: u.knockback,
      stagger: u.stagger,
      critChance: 0,
      feedback: 'small',
    };
  }
  const w = content.weapons.get(weaponId);
  return {
    id: w.id,
    damage: w.damage,
    damageType: w.damageType,
    range: w.range,
    arc: (w.arc * Math.PI) / 180,
    knockback: w.knockback,
    stagger: w.stagger,
    critChance: w.critChance,
    feedback: w.feedback,
  };
}
