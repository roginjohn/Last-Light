import type { Content } from '../../content';
import * as v from 'valibot';
import { persist, S } from '../persist';
import type { Recipe } from '../../content/schemas';
import { getNoise } from '../ai/senses';
import type { BaseHandle } from '../base';
import { Container } from '../inventory/containers';
import type { Inventory } from '../inventory';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { blueprintsOf, techOf } from './tech';
import { modifiersOf } from '../progression/modifiers';

/**
 * Why a craft or a lesson isn't possible: unknown (no such recipe or tech), tech (not learned yet),
 * parents (learn the tech before it first), station (none standing at home), home (station work is
 * started at home), blueprint (find its blueprint first, B20), materials (missing inputs), room (the result wouldn't fit), queue (that
 * station's queue is full), known (already learned).
 */
export type CraftRefusal = 'unknown' | 'tech' | 'blueprint' | 'parents' | 'station' | 'home' | 'materials' | 'room' | 'queue' | 'known';

/** A job waiting or working at a station. `progress` is seconds of work done; `blocked` waits for room in the stash. */
interface Job {
  recipe: string;
  progress: number;
  blocked: boolean;
}

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Hold-to-craft by hand: the recipe held down, or null on letting go (progress is kept). */
    'craft/hold': { recipe: string | null };
    /** Queue a station recipe (inputs are taken now). */
    'craft/queue': { recipe: string };
    /** Cancel a queued job (inputs go back to the stash, then the backpack). */
    'craft/cancel': { station: string; index: number };
    'craft/learn': { tech: string };
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    'craft/done': { recipe: string; item: string; count: number; where: 'backpack' | 'stash' };
    'craft/refused': { reason: CraftRefusal; recipe: string };
    'craft/learned': { tech: string };
  }
}

export interface Crafting {
  /** Why a recipe can't be crafted now (by hand) or queued (at a station), or null. */
  check(recipe: string): CraftRefusal | null;
  checkLearn(tech: string): CraftRefusal | null;
  knows(tech: string): boolean;
  /** How many of an item crafting can use now (the backpack, and the stash at home). */
  have(item: string): number;
  /** The craft in Rook's hands: its recipe, seconds done and whether it's held right now. */
  hand(): { recipe: string; progress: number; holding: boolean } | null;
  /** Jobs per station structure id, first ones working (one per standing station). */
  queue(station: string): readonly Job[];
  /** Bumps on every change (views skip rebuilding otherwise). */
  version(): number;
}

/** A copy of a container's slots to try things on (crafting is atomic: commit only if it all works). */
function copy(c: Container): Container {
  const t = new Container(c.id, c.size, c.accepts);
  c.slots.forEach((s, i) => (t.slots[i] = s ? { ...s } : null));
  return t;
}
function commit(from: Container, to: Container): void {
  from.slots.forEach((s, i) => (to.slots[i] = s));
}

/**
 * Crafting v1 (B18, GAME_PLAN §10 and §8.2, BUILD_PLAN §5.11). Recipes are made by hand (held:
 * progress builds only while the button is held; letting go pauses) or at stations, which are
 * structures built at home (B17's build mode). Station jobs are queued at home, take their inputs
 * then, and run on sim time while Rook is away: one job per standing station of that kind; a
 * finished job goes to the stash, or waits there until it has room. Every craft is atomic: inputs
 * are taken only if the result fits. Tech nodes are learned by paying their cost once their
 * parents are known; they unlock stations (to build) and some recipes.
 */
export function registerCrafting(sim: Simulation, content: Content, inventory: Inventory, base: BaseHandle | null): Crafting {
  const rules = content.balance.crafting;
  const known = techOf(sim, content);
  const queues = new Map<string, Job[]>();
  const noise = getNoise(sim);
  const mods = modifiersOf(sim); // Bench hand (B20) speeds every craft up
  let hand: { recipe: string; progress: number; holding: boolean } | null = null;
  let version = 0;

  const stashHere = () => (inventory.stashReachable() ? inventory.stash : null);
  const have = (item: string) => inventory.backpack.count(item) + (stashHere()?.count(item) ?? 0);
  const recipeOf = (id: string): Recipe | null => (content.recipes.has(id) ? content.recipes.get(id) : null);
  const queueOf = (station: string) => {
    let q = queues.get(station);
    if (!q) queues.set(station, (q = []));
    return q;
  };

  /**
   * Takes `inputs` and adds `output` on copies of the backpack and the stash, and commits only if
   * both work. Returns why not, or where the output went.
   */
  const transact = (
    inputs: readonly { item: string; count: number }[],
    output: { item: string; count: number } | null,
    stashFirst: boolean,
  ): CraftRefusal | 'backpack' | 'stash' => {
    const stash = stashHere();
    const bp = copy(inventory.backpack),
      st = stash ? copy(stash) : null;
    for (const k of inputs) {
      const left = k.count - bp.remove(k.item, k.count);
      if (left > 0 && (st?.remove(k.item, left) ?? 0) < left) return 'materials';
    }
    // The output goes whole into the first container with room (a stack never splits across them).
    const into = output ? (stashFirst ? [st, bp] : [bp, st]).find((c) => c && c.room(output.item, inventory.rules) >= output.count) : bp;
    if (!into) return 'room';
    if (output) into.add(output.item, output.count, inventory.rules, inventory.wearOf(output.item));
    commit(bp, inventory.backpack);
    if (st && stash) commit(st, stash);
    inventory.bump();
    return into === bp ? 'backpack' : 'stash';
  };

  const check = (id: string): CraftRefusal | null => {
    const r = recipeOf(id);
    if (!r) return 'unknown';
    if (r.tech && !known.has(r.tech)) return 'tech';
    if (r.blueprint && !blueprintsOf(sim).has(r.id)) return 'blueprint';
    const at = r.station === 'hand' ? null : stationRefusal(r.station);
    if (at) return at;
    if (!r.inputs.every((k) => have(k.item) >= k.count)) return 'materials';
    return hasRoom(r) ? null : 'room';
  };
  const stationRefusal = (station: string): CraftRefusal | null => {
    if (!base || base.standingOf(station) === 0) return 'station';
    if (!inventory.stashReachable()) return 'home';
    return queueOf(station).length >= rules.queue ? 'queue' : null;
  };
  /** The result must fit: by hand in the backpack (or the stash at home); a station's in the stash (checked again when done). */
  const hasRoom = (r: Recipe): boolean => {
    const fits = (c: Container | null) => !!c && c.room(r.output.item, inventory.rules) >= r.output.count;
    if (r.station !== 'hand') return fits(stashHere());
    return fits(inventory.backpack) || fits(stashHere()) || freesRoom(r);
  };
  /** Inputs used up can make room for the output (a full backpack can still turn 2 cloth into a bandage). */
  const freesRoom = (r: Recipe): boolean => {
    const bp = copy(inventory.backpack);
    for (const k of r.inputs) bp.remove(k.item, k.count);
    return bp.room(r.output.item, inventory.rules) >= r.output.count;
  };

  const checkLearn = (id: string): CraftRefusal | null => {
    if (!content.tech.has(id)) return 'unknown';
    if (known.has(id)) return 'known';
    const t = content.tech.get(id);
    if (!t.requires.every((p) => known.has(p))) return 'parents';
    return t.cost.every((k) => have(k.item) >= k.count) ? null : 'materials';
  };

  const refuse = (ctx: SimContext, reason: CraftRefusal, recipe: string) => ctx.events.emit('craft/refused', { reason, recipe });

  const learn = (ctx: SimContext, id: string) => {
    const why = checkLearn(id);
    if (why) return refuse(ctx, why, id);
    const paid = transact(content.tech.get(id).cost, null, false);
    if (paid !== 'backpack') return refuse(ctx, 'materials', id);
    known.add(id);
    version++;
    ctx.events.emit('craft/learned', { tech: id });
  };

  const enqueue = (ctx: SimContext, id: string) => {
    const r = recipeOf(id);
    const why = check(id);
    if (why || !r || r.station === 'hand') return refuse(ctx, why ?? 'unknown', id);
    if (transact(r.inputs, null, true) !== 'backpack') return refuse(ctx, 'materials', id);
    queueOf(r.station).push({ recipe: id, progress: 0, blocked: false });
    version++;
  };

  const cancel = (ctx: SimContext, station: string, index: number) => {
    const q = queues.get(station);
    const job = q?.[index];
    const r = job ? recipeOf(job.recipe) : null;
    if (!q || !r) return;
    // Inputs go back: to the stash first (this is at home), then the backpack; refused if they don't fit.
    const stash = inventory.stash;
    const st = stash ? copy(stash) : null,
      bp = copy(inventory.backpack);
    for (const k of r.inputs) {
      const left = st ? st.add(k.item, k.count, inventory.rules, inventory.wearOf(k.item)) : k.count;
      if (bp.add(k.item, left, inventory.rules, inventory.wearOf(k.item)) > 0) return refuse(ctx, 'room', r.id);
    }
    if (st && stash) commit(st, stash);
    commit(bp, inventory.backpack);
    q.splice(index, 1);
    inventory.bump();
    version++;
  };

  const holdHand = (ctx: SimContext, id: string | null) => {
    if (id === null) {
      if (hand?.holding) [hand.holding, version] = [false, version + 1];
      return;
    }
    const r = recipeOf(id);
    if (!r || r.station !== 'hand') return refuse(ctx, 'unknown', id);
    if (hand?.recipe !== id) hand = { recipe: id, progress: 0, holding: true };
    else hand.holding = true;
    version++;
  };

  const workHand = (ctx: SimContext) => {
    if (!hand?.holding) return;
    const r = recipeOf(hand.recipe);
    const why = check(hand.recipe);
    if (!r || why) {
      hand.holding = false;
      version++;
      return refuse(ctx, why ?? 'unknown', hand.recipe);
    }
    hand.progress = Math.min(r.time, hand.progress + ctx.dt / mods.factor('craft.time'));
    if (hand.progress < r.time) return;
    const where = transact(r.inputs, r.output, false);
    if (where !== 'backpack' && where !== 'stash') return refuse(ctx, where, r.id);
    hand = null; // one craft per hold
    version++;
    ctx.events.emit('craft/done', { recipe: r.id, item: r.output.item, count: r.output.count, where });
  };

  /** Where a station of this kind stands (for the noise of finished work). */
  const stationAt = (station: string) => {
    const W = base?.walls;
    const i = W ? W.structure.findIndex((s, k) => s === station && W.exists[k] && W.active[k]) : -1;
    return W && i >= 0 ? W.box[i] : undefined;
  };

  const workStations = (ctx: SimContext) => {
    if (!base || !inventory.stash) return;
    const stash = inventory.stash;
    for (const [station, q] of queues) {
      const benches = base.standingOf(station);
      for (let i = 0; i < Math.min(benches, q.length); i++) {
        const job = q[i]!;
        const r = recipeOf(job.recipe);
        if (!r) continue;
        job.progress = Math.min(r.time, job.progress + ctx.dt / mods.factor('craft.time'));
        if (job.progress < r.time) continue;
        // Done: into the stash if it fits, else it waits (blocked) until there's room.
        const fits = stash.room(r.output.item, inventory.rules) >= r.output.count;
        if (job.blocked !== !fits) [job.blocked, version] = [!fits, version + 1];
        if (!fits) continue;
        stash.add(r.output.item, r.output.count, inventory.rules, inventory.wearOf(r.output.item));
        q.splice(i--, 1);
        inventory.bump();
        version++;
        const at = stationAt(station);
        if (at) noise.emit(at.x, at.z, rules.noise, sim.tick * ctx.dt);
        ctx.events.emit('craft/done', { recipe: r.id, item: r.output.item, count: r.output.count, where: 'stash' });
      }
    }
  };

  // After the player's controls, before the inventory and building.
  sim.addSystem(
    'craft/work',
    (ctx) => {
      for (const c of ctx.commands) {
        if (c.type === 'craft/hold') holdHand(ctx, c.payload.recipe);
        else if (c.type === 'craft/queue') enqueue(ctx, c.payload.recipe);
        else if (c.type === 'craft/cancel') cancel(ctx, c.payload.station, c.payload.index);
        else if (c.type === 'craft/learn') learn(ctx, c.payload.tech);
      }
      workHand(ctx);
      workStations(ctx);
    },
    MOVEMENT_ORDER - 9,
  );

  type Job = { recipe: string; progress: number; blocked: boolean };
  let foreign: { tech: string[]; blueprints: string[]; jobs: Map<string, Job[]> } = { tech: [], blueprints: [], jobs: new Map() };

  // Saves (B21): the tech and blueprints learned, and every station's queue (a craft held by hand isn't kept).
  persist(sim, {
    key: 'crafting',
    schema: v.object({
      tech: v.array(v.string()),
      blueprints: v.array(v.string()),
      queues: v.record(v.string(), v.array(v.object({ recipe: v.string(), progress: S.num, blocked: v.boolean() }))),
    }),
    // Ids from a newer build (B62) are kept aside and written back unchanged; play never sees them.
    save: () => ({
      tech: [...known, ...foreign.tech],
      blueprints: [...blueprintsOf(sim), ...foreign.blueprints],
      queues: Object.fromEntries(
        [...new Set([...queues.keys(), ...foreign.jobs.keys()])].map((k) => [
          k,
          [...(queues.get(k) ?? []), ...(foreign.jobs.get(k) ?? [])].map((j) => ({ ...j })),
        ]),
      ),
    }),
    load: (d) => {
      foreign = { tech: [], blueprints: [], jobs: new Map() };
      for (const t of d.tech) {
        if (content.tech.has(t)) known.add(t);
        else foreign.tech.push(t);
      }
      const bp = blueprintsOf(sim);
      for (const r of d.blueprints) {
        if (content.recipes.has(r)) bp.add(r);
        else foreign.blueprints.push(r);
      }
      queues.clear();
      for (const [k, q] of Object.entries(d.queues)) {
        const ours = q.filter((j) => content.recipes.has(j.recipe));
        const theirs = q.filter((j) => !content.recipes.has(j.recipe));
        if (ours.length || !theirs.length)
          queues.set(
            k,
            ours.map((j) => ({ ...j })),
          );
        if (theirs.length)
          foreign.jobs.set(
            k,
            theirs.map((j) => ({ ...j })),
          );
      }
      version++;
    },
  });

  const crafting: Crafting = {
    check,
    checkLearn,
    knows: (t) => known.has(t),
    have,
    hand: () => hand,
    queue: (s) => queues.get(s) ?? [],
    version: () => version,
  };
  return crafting;
}
