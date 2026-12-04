import * as v from 'valibot';
import type { Content } from '../../content';
import { getCombat } from '../combat';
import { knowsTech } from '../crafting/tech';
import { getGarage } from '../garage/handle';
import type { Inventory } from '../inventory';
import { getOutposts } from '../outposts/handle';
import { persist } from '../persist';
import { PlayerState, type PlayerHandle } from '../player';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import type { BaseHandle } from '../base';
import { getClock } from '../time';

type Stage = NonNullable<Content['balance']['shipyard']>['stages'][number];

/** Why the next stage can't be started now (B49): the yard isn't Rook's, the tech, the cost, one is underway, all done. */
type ShipyardRefusal = 'claim' | 'tech' | 'cost' | 'working' | 'done';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Debug only (`?debug=1`, tests): the next stage is started for nothing and done now. */
    'shipyard/debugStage': Record<string, never>;
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    /** A stage was paid for and begun at the hulk (B49); it's done at dawn. */
    'shipyard/started': { stage: string; name: string };
    /** A stage was done at dawn; `done` of `of` now. */
    'shipyard/stage': { stage: string; name: string; done: number; of: number };
    /** The last stage done: the vehicle is in the water at the slipway, moored. */
    'shipyard/launched': { uid: number; name: string };
    'shipyard/refused': { reason: ShipyardRefusal };
  }
}

/** The shipyard as the UI and the render see it (B49). */
export interface Shipyard {
  /** Stages done, of how many; whether one is underway (done at dawn); whether it's launched. */
  done(): number;
  of(): number;
  working(): boolean;
  launched(): boolean;
  /** The next stage to start (or the one underway), or null once all are done. */
  next(): Stage | null;
  /** Whether (x, z) is within reach of the hulk (not once it's launched). */
  near(x: number, z: number): boolean;
  /** Why the next stage can't be started now, or null. */
  why(): ShipyardRefusal | null;
  /** How many of an item Rook can pay with here: the backpack and the yard's stash. */
  have(item: string): number;
  /** 0..1 while E is held at the hulk, or null. */
  holding(): number | null;
  version(): number;
}


/**
 * The shipyard (B49, GAME_PLAN §13–14): a claimed place at Gull Bay (its outpost) with a trawler's
 * hulk on the slipway. Each stage is paid for (the backpack, then the yard's stash), needs
 * Metalworking, and is started by holding E at the hulk; it's done at the next dawn, so the
 * restoration takes three days at least. The last stage launches the trawler at the slipway, moored,
 * with every part it needs to go; from then on it's a vehicle like the others (and a mobile outpost).
 */
export function registerShipyard(
  sim: Simulation,
  content: Content,
  inventory: Inventory,
  base: BaseHandle,
  player: PlayerHandle,
): Shipyard | null {
  const y = content.balance.shipyard;
  if (!y) return null;
  const combat = getCombat(sim, content);
  const { Transform: T, Velocity: V } = sim.c;
  const e = player.eid;
  let done = 0,
    /** The dawn (its day number) the stage underway is done at; 0: none underway. */
    due = 0,
    launched = false,
    held = 0,
    holding = false,
    version = 0,
    box = -1;
  const bump = () => version++;
  const def = content.balance.vehicles.vehicles.find((x) => x.id === y.vehicle);
  const stash = () => getOutposts(sim)?.stash(y.outpost) ?? null;
  const have = (item: string) => inventory.backpack.count(item) + (stash()?.count(item) ?? 0);
  const next = () => y.stages[done] ?? null;
  const near = (x: number, z: number) => !launched && Math.hypot(x - y.hulk.x, z - y.hulk.z) <= y.reach;

  /** The hulk blocks while it stands on the slipway. */
  const hulk = () => {
    if (!launched && box < 0 && def?.handling)
      box = sim.collision.addBox({ x: y.hulk.x, z: y.hulk.z, hw: def.handling.length / 2, hd: def.handling.width / 2, rot: y.hulk.rot });
    if (launched && box >= 0) {
      sim.collision.remove(box);
      box = -1;
    }
  };
  hulk();

  const why = (): ShipyardRefusal | null => {
    const st = next();
    if (!st) return 'done';
    if (due) return 'working';
    if (!getOutposts(sim)?.claimed(y.outpost)) return 'claim';
    if (!knowsTech(sim, content, y.tech)) return 'tech';
    return st.cost.every((c) => have(c.item) >= c.count) ? null : 'cost';
  };
  base.claim((x, z) => near(x, z) && why() === null);

  const pay = (st: Stage) => {
    for (const c of st.cost) {
      const left = c.count - inventory.backpack.remove(c.item, c.count);
      if (left > 0) stash()?.remove(c.item, left);
    }
    inventory.bump();
  };
  const start = (ctx: SimContext, st: Stage, free = false) => {
    if (!free) pay(st);
    // Done at the next dawn: tonight's (it carries today's number), or tomorrow's if it's dawn now.
    const clock = getClock(sim);
    due = (clock?.day() ?? 1) + (clock?.phase() === 'dawn' ? 1 : 0);
    bump();
    ctx.events.emit('shipyard/started', { stage: st.id, name: st.name });
  };
  /** At dawn: the stage underway is done (not one begun at this dawn); the last one launches it. */
  const finish = (day: number) => {
    const st = next();
    if (!due || day < due || !st) return;
    due = 0;
    done++;
    bump();
    sim.events.emit('shipyard/stage', { stage: st.id, name: st.name, done, of: y.stages.length });
    launch();
  };
  const launch = () => {
    const g = getGarage(sim);
    const spot = content.balance.vehicles.water.launches.find((l) => l.id === y.launch);
    if (launched || done < y.stages.length || !g || !def || !spot) return;
    const parts = Object.fromEntries(
      y.stages.flatMap((st) =>
        Object.entries(st.parts).map(([slot, item]) => [slot, { item, durability: content.items.get(item).part?.durability ?? 1 }]),
      ),
    );
    const veh = g.adopt(def.id, def.name, parts);
    if (!veh) return;
    veh.at = { x: spot.x, z: spot.z, rot: spot.rot };
    veh.moored = true;
    veh.fuel = (g.stats(veh.uid)?.tank ?? 0) / 4; // what the engine stage's fuel put in the tank
    g.changed();
    launched = true;
    hulk();
    bump();
    sim.events.emit('shipyard/launched', { uid: veh.uid, name: veh.name });
  };
  sim.events.on('time/phase', ({ phase, day }) => void (phase === 'dawn' && finish(day)));

  /** Holding E at the hulk with free hands: the next stage, if it can start. */
  const work = (ctx: SimContext) => {
    const x = T.x[e] ?? 0,
      z = T.z[e] ?? 0;
    const state = player.Player.state[e];
    const busy = state === PlayerState.Dodge || state === PlayerState.Attack || state === PlayerState.Sprint || player.Player.seated[e];
    const on = !combat.isDead(e) && !busy && !!player.Player.interact[e] && near(x, z);
    if (on && !holding) {
      const no = why();
      if (no && no !== 'done') ctx.events.emit('shipyard/refused', { reason: no });
    }
    const st = on && why() === null ? next() : null;
    holding = on;
    if (!st) return void (held = 0);
    player.Player.state[e] = PlayerState.Repair;
    V.x[e] = V.z[e] = 0;
    held += ctx.dt;
    if (held < y.hold) return;
    held = 0;
    start(ctx, st);
  };

  sim.addSystem(
    'shipyard',
    (ctx) => {
      for (const c of ctx.commands) {
        if (c.type !== 'shipyard/debugStage') continue;
        const st = next();
        if (st && !due) start(ctx, st, true);
        finish(Infinity);
      }
      work(ctx);
      if (done >= y.stages.length && !launched) launch(); // the garage loads late: launch once it's there
    },
    MOVEMENT_ORDER - 3,
  );

  persist(sim, {
    key: 'shipyard',
    schema: v.object({ done: v.number(), due: v.number(), launched: v.boolean() }),
    save: () => ({ done, due, launched }),
    load: (d) => {
      done = Math.max(0, Math.min(y.stages.length, Math.floor(d.done)));
      due = done < y.stages.length ? Math.max(0, Math.floor(d.due)) : 0;
      launched = d.launched;
      held = 0;
      hulk();
      bump();
    },
  });

  const handle: Shipyard = {
    done: () => done,
    of: () => y.stages.length,
    working: () => due > 0,
    launched: () => launched,
    next,
    near,
    why,
    have,
    holding: () => (held > 0 ? Math.min(1, held / y.hold) : null),
    version: () => version,
  };
  return handle;
}
