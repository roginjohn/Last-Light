import { hasComponent } from 'bitecs';
import type { Content } from '../../content';
import type { Throw } from '../../content/schemas';
import { getNoise } from '../ai/senses';
import { getCombat, type StrikeStats } from '../combat';
import type { Inventory } from '../inventory';
import type { PlayerHandle } from '../player';
import { spend } from '../player/stamina';
import type { SimContext, Simulation } from '../simulation';
import { getZombies } from '../zombies';

/** A throwable in the air, or (a pipe bomb) on the ground with its fuse burning. */
export interface Thrown {
  id: number;
  item: string;
  kind: Throw['kind'];
  x0: number;
  z0: number;
  x: number;
  z: number;
  /** Seconds in the air so far, and the whole flight. */
  t: number;
  flight: number;
  /** Seconds of fuse left once it has landed (a pipe bomb). */
  fuse: number;
}

/** Ground burning (a molotov) or a firecracker going off. */
export interface Patch {
  id: number;
  kind: 'fire' | 'cracker';
  x: number;
  z: number;
  radius: number;
  left: number;
  time: number;
  /** Damage a second inside (fire), and each crack's noise radius (a firecracker). */
  dps: number;
  noise: number;
}

declare module '../../core/events' {
  interface GameEventMap {
    'arsenal/thrown': { item: string; kind: Throw['kind'] };
    /** Where a throwable came down (the lure smash, the fire, a fuse starting). */
    'arsenal/landed': { item: string; kind: Throw['kind']; x: number; z: number };
    'arsenal/blast': { x: number; z: number; radius: number; hits: number };
    /** A mod was fitted (`weapon` set), or there was nothing in hand it fits. */
    'arsenal/mod': { item: string; weapon: string };
  }
}

/**
 * Throwables (B50, GAME_PLAN §6 "crowd control and luring"): used from the backpack or the
 * quickbar, thrown toward the aim (the cursor's distance on desktop, `throwDefault` metres with
 * no aim), short of walls. A bottle smashes once, loud; a firecracker crackles for seconds;
 * zombies go to both. A molotov burns a patch that hurts whatever stands in it (Rook too). A pipe
 * bomb lands, fuses, and blows: damage falling off with distance, a big push, walls shield.
 */
export function createThrows(sim: Simulation, content: Content, inv: Inventory, rook: PlayerHandle) {
  const rules = content.balance.arsenal!;
  const combat = getCombat(sim, content);
  const zombies = getZombies(sim, content);
  const noise = getNoise(sim);
  const { Transform: T } = sim.c;
  const thrown: Thrown[] = [];
  const patches: Patch[] = [];
  const queue: string[] = [];
  let aimX = 0,
    aimZ = 0,
    cooldown = 0,
    nextId = 1;

  sim.events.on('inventory/use', ({ item, from, slot }) => {
    if (!content.items.has(item) || !content.items.get(item).throw) return;
    const c = from === 'stash' ? (inv.side()?.c ?? inv.stash) : inv.backpack;
    if (from !== 'backpack' || !c || c.slots[slot]?.item !== item) return; // throws come from the pack
    queue.push(item);
  });

  /** The farthest point toward (tx, tz) with a clear line from (x, z) at eye height `eye` (B52), in half-metre steps. */
  const clearTo = (x: number, z: number, tx: number, tz: number, eye: number): [number, number] => {
    const d = Math.hypot(tx - x, tz - z);
    const n = Math.max(1, Math.ceil(d / 0.5));
    let bx = x,
      bz = z;
    for (let i = 1; i <= n; i++) {
      const px = x + ((tx - x) * i) / n,
        pz = z + ((tz - z) * i) / n;
      if (!sim.collision.segmentClear(x, z, px, pz, eye)) break;
      [bx, bz] = [px, pz];
    }
    return [bx, bz];
  };

  const throwOne = (ctx: SimContext, item: string) => {
    const e = rook.eid;
    const def = content.items.get(item).throw!;
    if (cooldown > 0 || combat.isDead(e) || rook.Player.seated[e] || inv.backpack.remove(item, 1) < 1) return;
    inv.bump();
    cooldown = rules.throwCooldown;
    spend(e, rook.Player, content.balance.player, rules.throwStamina);
    const x = T.x[e]!,
      z = T.z[e]!;
    const len = Math.hypot(aimX, aimZ);
    const rot = T.rot[e]!;
    const dx = len > 1e-3 ? aimX / len : Math.sin(rot),
      dz = len > 1e-3 ? aimZ / len : Math.cos(rot);
    // A unit-length aim (touch) or none throws the default distance; the cursor's distance otherwise.
    const dist = Math.max(rules.throwMin, Math.min(def.range, len > 1.05 ? len : rules.throwDefault));
    const [tx, tz] = clearTo(x, z, x + dx * dist, z + dz * dist, (T.y[e] ?? 0) + 1.4); // over a parapet from a roof (B52)
    T.rot[e] = Math.atan2(dx, dz);
    const flight = Math.max(0.2, Math.hypot(tx - x, tz - z) / rules.throwSpeed);
    thrown.push({ id: nextId++, item, kind: def.kind, x0: x, z0: z, x: tx, z: tz, t: 0, flight, fuse: def.fuse });
    ctx.events.emit('arsenal/thrown', { item, kind: def.kind });
  };

  const now = (ctx: SimContext) => ctx.tick * ctx.dt;

  const land = (ctx: SimContext, th: Thrown) => {
    const def = content.items.get(th.item).throw!;
    ctx.events.emit('arsenal/landed', { item: th.item, kind: th.kind, x: th.x, z: th.z });
    if (th.kind === 'lure') noise.emit(th.x, th.z, def.noise, now(ctx), false);
    else if (th.kind === 'cracker') {
      noise.emit(th.x, th.z, def.noise, now(ctx), false);
      patches.push({ id: nextId++, kind: 'cracker', x: th.x, z: th.z, radius: 0, left: def.time, time: 0, dps: 0, noise: def.noise });
    } else if (th.kind === 'fire') {
      noise.emit(th.x, th.z, def.noise, now(ctx), false);
      patches.push({
        id: nextId++,
        kind: 'fire',
        x: th.x,
        z: th.z,
        radius: def.radius,
        left: def.time,
        time: 0,
        dps: def.damage,
        noise: 0,
      });
    }
  };

  const blast = (ctx: SimContext, th: Thrown) => {
    const def = content.items.get(th.item).throw!;
    noise.emit(th.x, th.z, def.noise, now(ctx), true);
    let hits = 0;
    for (const t of combat.grid.query(th.x, th.z, def.radius + 1)) {
      const dx = T.x[t]! - th.x,
        dz = T.z[t]! - th.z;
      const d = Math.hypot(dx, dz);
      if (d > def.radius || combat.isDead(t) || !sim.collision.segmentClear(th.x, th.z, T.x[t]!, T.z[t]!)) continue;
      const k = 1 - (0.6 * d) / def.radius; // full at the centre, 40% at the edge
      if (t === rook.eid) {
        combat.hurt(ctx, t, def.damage * k * rules.selfBlast, 'internal');
        continue;
      }
      if (!hasComponent(sim.world, t, zombies.Zombie)) continue; // Scout and the survivors duck
      const stats: StrikeStats = {
        id: th.item,
        damage: def.damage * k,
        damageType: 'blunt',
        range: def.radius,
        arc: 0,
        knockback: rules.blastKnockback * k,
        stagger: 1.2,
        critChance: 0,
        feedback: 'large',
        armorPierce: 0.5,
      };
      if (combat.land(ctx, rook.eid, t, d > 1e-3 ? dx / d : 0, d > 1e-3 ? dz / d : 1, stats)) hits++;
    }
    ctx.events.emit('arsenal/blast', { x: th.x, z: th.z, radius: def.radius, hits });
  };

  const burn = (ctx: SimContext, p: Patch, dps: number) => {
    for (const t of combat.grid.query(p.x, p.z, p.radius + 0.5)) {
      if (Math.hypot(T.x[t]! - p.x, T.z[t]! - p.z) > p.radius || combat.isDead(t)) continue;
      if (t === rook.eid) combat.hurt(ctx, t, rules.selfFire * ctx.dt, 'internal');
      else if (hasComponent(sim.world, t, zombies.Zombie)) combat.hurt(ctx, t, dps * ctx.dt, 'trap');
    }
  };

  const step = (ctx: SimContext) => {
    for (const c of ctx.commands)
      if (c.type === 'player/input' && c.payload.aim && (c.payload.aim.x !== 0 || c.payload.aim.z !== 0)) {
        aimX = c.payload.aim.x;
        aimZ = c.payload.aim.z;
      } else if (c.type === 'player/input') aimX = aimZ = 0;
    cooldown = Math.max(0, cooldown - ctx.dt);
    for (const item of queue.splice(0)) throwOne(ctx, item);
    for (let i = thrown.length - 1; i >= 0; i--) {
      const th = thrown[i]!;
      if (th.t < th.flight) {
        th.t += ctx.dt;
        if (th.t >= th.flight) land(ctx, th);
        if (th.kind !== 'blast' && th.t >= th.flight) thrown.splice(i, 1);
        continue;
      }
      th.fuse -= ctx.dt;
      if (th.fuse <= 0) {
        blast(ctx, th);
        thrown.splice(i, 1);
      }
    }
    for (let i = patches.length - 1; i >= 0; i--) {
      const p = patches[i]!;
      const before = p.time;
      p.time += ctx.dt;
      p.left -= ctx.dt;
      if (p.kind === 'cracker' && Math.floor(p.time / 0.5) !== Math.floor(before / 0.5)) noise.emit(p.x, p.z, p.noise, now(ctx), false);
      if (p.kind === 'fire') burn(ctx, p, p.dps);
      if (p.left <= 0) patches.splice(i, 1);
    }
  };

  return { step, thrown: thrown as readonly Thrown[], patches: patches as readonly Patch[] };
}
