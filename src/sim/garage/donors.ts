import * as v from 'valibot';
import type { Content } from '../../content';
import { getNoise } from '../ai/senses';
import type { BaseHandle } from '../base';
import { getCombat } from '../combat';
import type { Inventory } from '../inventory';
import { persist } from '../persist';
import { PlayerState, type PlayerHandle } from '../player';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import type { Fitted } from './stats';

declare module '../../core/events' {
  interface GameEventMap {
    /** A donor was stripped and hauled onto the Garage lift (B34). */
    'garage/stripped': { donor: string; name: string };
  }
}

export type DonorDef = Content['balance']['vehicles']['donors'][number];
/** Why the donor beside Rook can't be stripped: no Garage to haul it to, no tool, no room at home. */
type StripRefusal = 'garage' | 'dock' | 'tool' | 'max';

export interface Donors {
  /** Every donor in the world, and whether it's been stripped. */
  list(): readonly { def: DonorDef; stripped: boolean }[];
  /** The donor within reach of (x, z), not yet stripped, or null. */
  near(x: number, z: number): DonorDef | null;
  /** Why the donor at (x, z) can't be stripped now, or null. */
  why(x: number, z: number): StripRefusal | null;
  stripping(): boolean;
  /** 0..1 of the hold. */
  progress(): number;
  version(): number;
}

/** A donor's collider when its vehicle has no handling (a pickup's size), metres. */
const SIZE = { width: 2.1, length: 5.2 };

/**
 * Donor chassis in the world (B34, GAME_PLAN §13: "find a donor chassis, never craft it"). Rook holds
 * interact beside one, carrying the strip tool, to strip it down; it's loud. With a Garage at home it's
 * then hauled onto the lift with whatever parts were still on it. Stripped donors are gone for good.
 */
export function registerDonors(
  sim: Simulation,
  content: Content,
  inventory: Inventory,
  base: BaseHandle,
  player: PlayerHandle,
  garage: {
    full(): boolean;
    hasStation(vehicle: string): boolean;
    add(ctx: SimContext, donor: DonorDef, parts: Record<string, Fitted>): void;
  },
): Donors {
  const rules = content.balance.vehicles;
  const combat = getCombat(sim, content);
  const noise = getNoise(sim);
  const { Transform: T, Velocity: V } = sim.c;
  const e = player.eid;
  const stripped = new Set<string>();
  const boxes = new Map<string, number>();
  let held = 0,
    stripping = false,
    version = 0;
  const bump = () => version++;

  /** Solid while it stands in the world. */
  const solid = () => {
    for (const d of rules.donors) {
      const box = boxes.get(d.id);
      if (stripped.has(d.id) && box !== undefined) {
        sim.collision.remove(box);
        boxes.delete(d.id);
      } else if (!stripped.has(d.id) && box === undefined) {
        // Its length along its own x, as its model is drawn.
        const h = rules.vehicles.find((x) => x.id === d.vehicle)?.handling ?? SIZE;
        boxes.set(d.id, sim.collision.addBox({ x: d.x, z: d.z, hw: h.length / 2, hd: h.width / 2, rot: d.rot }));
      }
    }
  };
  solid();

  const near = (x: number, z: number) =>
    rules.donors.find((d) => !stripped.has(d.id) && Math.hypot(x - d.x, z - d.z) <= rules.strip.reach) ?? null;
  const why = (x: number, z: number): StripRefusal | null => {
    if (!near(x, z)) return null;
    if (!inventory.hasTool(rules.strip.tool)) return 'tool';
    const d = near(x, z);
    if (d && !garage.hasStation(d.vehicle))
      return (rules.vehicles.find((v) => v.id === d.vehicle)?.station ?? rules.garage) === rules.garage ? 'garage' : 'dock';
    return garage.full() ? 'max' : null;
  };
  base.claim((x, z) => !!near(x, z));

  /** Whether Rook is holding interact, free to work, beside a donor he can strip. */
  const working = (): boolean => {
    const state = player.Player.state[e];
    const busy = state === PlayerState.Dodge || state === PlayerState.Attack || state === PlayerState.Sprint;
    if (combat.isDead(e) || busy || !player.Player.interact[e]) return false;
    const x = T.x[e] ?? 0,
      z = T.z[e] ?? 0;
    return base.repairable(x, z) < 0 && !!near(x, z) && !why(x, z);
  };

  const strip = (ctx: SimContext, d: DonorDef) => {
    const parts: Record<string, Fitted> = {};
    for (const p of d.parts) {
      const part = content.items.has(p.item) ? content.items.get(p.item).part : undefined;
      if (part) parts[p.slot] = { item: p.item, durability: Math.round(part.durability * p.wear) };
    }
    stripped.add(d.id);
    solid();
    noise.emit(d.x, d.z, rules.strip.noise, sim.tick * ctx.dt);
    garage.add(ctx, d, parts);
    ctx.events.emit('garage/stripped', { donor: d.id, name: d.name });
  };

  sim.addSystem(
    'garage/donors',
    (ctx) => {
      const d = working() ? near(T.x[e] ?? 0, T.z[e] ?? 0) : null;
      if (!d) {
        if (stripping) bump();
        stripping = false;
        held = 0;
        return;
      }
      if (!stripping) bump();
      stripping = true;
      player.Player.state[e] = PlayerState.Repair;
      V.x[e] = V.z[e] = 0;
      T.rot[e] = Math.atan2(d.x - (T.x[e] ?? 0), d.z - (T.z[e] ?? 0));
      held += ctx.dt;
      if (held < rules.strip.hold) return;
      held = 0;
      stripping = false;
      strip(ctx, d);
      bump();
    },
    MOVEMENT_ORDER - 3,
  );

  persist(sim, {
    key: 'donors',
    schema: v.object({ stripped: v.array(v.string()) }),
    save: () => ({ stripped: [...stripped] }),
    load: (d) => {
      stripped.clear();
      for (const id of d.stripped) stripped.add(id);
      solid();
      bump();
    },
  });

  return {
    list: () => rules.donors.map((def) => ({ def, stripped: stripped.has(def.id) })),
    near,
    why,
    stripping: () => stripping,
    progress: () => (stripping ? Math.min(1, held / rules.strip.hold) : 0),
    version: () => version,
  };
}
