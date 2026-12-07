import { query } from 'bitecs';
import * as v from 'valibot';
import type { Content } from '../../content';
import { getBase } from '../base';
import { getCombat } from '../combat';
import type { Inventory } from '../inventory';
import { persist, S } from '../persist';
import { PlayerState, type PlayerHandle } from '../player';
import { claimHand } from '../player/held';
import { getScavenge } from '../scavenge';
import { rollLoot, type Found } from '../scavenge/loot';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { getClock } from '../time';
import { peekZombies } from '../zombies';
import { fishingGear } from './gear';
import { catchCount, gearCatch, rollBite, startFight, stepFight, type Fight, type Species, type Water } from './line';
import { setNetHaul, setSeatFishing } from './seat';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** The quick-fish setting (B27). */
    'fishing/rules': { quick: boolean };
    /** Debug only (`?debug=1`, tests): a rod and some worms into the backpack. */
    'fishing/debugKit': Record<string, never>;
    /** Debug only (tests): hook the bite now, as if interact were pressed. */
    'fishing/debugHook': Record<string, never>;
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    'fishing/cast': { x: number; z: number };
    'fishing/bite': Record<string, never>;
    /** A bite nobody hooked. */
    'fishing/missed': Record<string, never>;
    'fishing/caught': { id: string; name: string; kg: number; items: Found[]; junk: boolean };
    'fishing/escaped': Record<string, never>;
    'fishing/snapped': Record<string, never>;
    'fishing/stopped': { why: 'moved' | 'zombie' | 'hurt' };
    /** A message in a bottle (B43): a lore note read for the first time. */
    'fishing/lore': { id: string; title: string };
  }
}

type FishingState = 'idle' | 'cast' | 'wait' | 'bite' | 'fight';

export interface Fishing {
  state(): FishingState;
  /** Where the bobber sits, while fishing. */
  bobber(): { x: number; z: number } | null;
  /** Where Rook would cast from (x, z), or null (no rod, no deep water in reach). */
  spotFrom(x: number, z: number): { x: number; z: number } | null;
  /** The fight's tension bar while reeling. */
  fight(): Readonly<Fight> | null;
  /** Bait on hand (all kinds). */
  bait(): number;
  quick(): boolean;
  /** The fish log: catches by species or junk id (B27, GAME_PLAN §12). */
  log(): ReadonlyMap<string, { count: number; best: number }>;
  /** Lore notes read from bottles, in order (B43). */
  lore(): readonly string[];
  /** The rod and lure a cast would use now (B43), or null. */
  rod(): string | null;
  lure(): string | null;
  /** Traps set, the net's haul (0..1, or null), the spear in the shallows (B43). */
  gear: Pick<ReturnType<typeof fishingGear>, 'traps' | 'trapNear' | 'netting' | 'spear'>;
  version(): number;
}

/** Directions tried when looking for water to cast into (16 around Rook). */
const DIRS = Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2);

/**
 * Fishing (B27, GAME_PLAN §12, D8, mockup 28). With a rod carried anywhere, interact at the water
 * casts into the nearest deep-enough water within reach (the side Rook faces first). After a wait
 * (shorter with bait, at dawn and dusk, over deep water and from a pier) a fish bites: interact
 * hooks it, then holding interact reels against the tension bar. A catch gives raw fish by weight
 * (or the special item, or junk's loot) into the backpack; what doesn't fit drops at his feet.
 * Moving, a zombie close by, or being hurt stops it. Scavenging and repairs take the key first.
 */
export function registerFishing(sim: Simulation, content: Content, player: PlayerHandle, inventory: Inventory): Fishing {
  const rules = content.balance.fishing;
  const combat = getCombat(sim, content);
  const rng = sim.rng.fork('fishing');
  const { Transform: T, Velocity: V } = sim.c;
  const e = player.eid;
  const log = new Map<string, { count: number; best: number }>();
  const lore: string[] = [];
  let state: FishingState = 'idle',
    timer = 0,
    bobber: { x: number; z: number } | null = null,
    water: Water = 'lake',
    baited = false,
    lured: string | null = null,
    fromBoat = false,
    origin = { x: 0, z: 0 },
    hooked: { kind: 'fish'; species: Species } | { kind: 'junk'; junk: Content['balance']['fishing']['junkTable'][number] } | null = null,
    fight: Fight | null = null,
    quick = false,
    wasHeld = false,
    hookNow = false,
    hp = 0,
    version = 0;
  const bump = () => version++;
  /** What junk reels like: the smallest fish, steady. */
  const junkPull: Species = { ...rules.species.reduce((a, b) => (a.time <= b.time ? a : b)), dart: 0, pull: 0 };

  const baitOnHand = () => rules.bait.reduce((n, b) => n + inventory.backpack.count(b), 0);
  const carried = (item: string) => inventory.backpack.count(item) + inventory.equipment.count(item) > 0;
  /** The best rod carried (B43: a better one widens the sweet spot and casts further). */
  const rodOf = () => rules.rods.find((r) => carried(r.item)) ?? null;
  const lureOf = () => rules.lures.find((l) => carried(l)) ?? null;
  const seated = () => player.Player.seated[e] === 1;
  const spotFrom = (x: number, z: number): { x: number; z: number } | null => {
    const w = sim.water;
    // Out on the water only from a boat's seat (B43); never swimming.
    if (!w || !inventory.hasTool(rules.rod) || (w.depth(x, z) >= w.swim && !seated())) return null;
    const reach = rules.reach + (rodOf()?.reach ?? 0);
    const facing = T.rot[e] ?? 0;
    let best: { x: number; z: number } | null = null,
      score = Infinity;
    for (const a of DIRS) {
      for (let d = 2; d <= reach; d += 0.5) {
        const px = x + Math.sin(a) * d,
          pz = z + Math.cos(a) * d;
        if (w.depth(px, pz) < rules.minDepth) continue;
        const turn = Math.abs(Math.atan2(Math.sin(a - facing), Math.cos(a - facing)));
        if (d + turn * 2 < score) [best, score] = [{ x: px, z: pz }, d + turn * 2];
        break;
      }
    }
    return best;
  };
  const stop = (ctx: SimContext | null, why?: 'moved' | 'zombie' | 'hurt') => {
    if (state === 'idle') return;
    [state, bobber, fight, hooked] = ['idle', null, null, null];
    bump();
    if (why) (ctx?.events ?? sim.events).emit('fishing/stopped', { why });
  };
  const biteWait = () => {
    const clock = getClock(sim);
    const b = rules.bonus;
    const phase = clock?.phase();
    let rate = 1;
    if (baited) rate *= b.bait;
    if (lured) rate *= b.lure;
    if (phase === 'dawn' || phase === 'dusk') rate *= b.dawnDusk;
    if (bobber && (sim.water?.depth(bobber.x, bobber.z) ?? 0) >= b.deepFrom) rate *= b.deep;
    if (sim.water?.pier(T.x[e] ?? 0, T.z[e] ?? 0)) rate *= b.pier;
    return rng.range(rules.wait[0], rules.wait[1]) / rate;
  };
  /** Bait for this cast: the best kind carried (it's used when a fish is hooked). */
  const takeBait = (): string | null => rules.bait.find((b) => inventory.backpack.count(b) > 0) ?? null;

  const land = (ctx: SimContext) => {
    if (!hooked) return;
    if (hooked.kind === 'fish') return bank(ctx, hooked.species, quick);
    const items: Found[] = rollLoot(content.loot.get(hooked.junk.loot), rng);
    give(items);
    record(hooked.junk.id, 0);
    ctx.events.emit('fishing/caught', { id: hooked.junk.id, name: hooked.junk.name, kg: 0, items, junk: true });
    // A message in a bottle: the next lore note not yet read.
    const note = hooked.junk.lore ? rules.lore.find((l) => !lore.includes(l.id)) : undefined;
    if (!note) return;
    lore.push(note.id);
    ctx.events.emit('fishing/lore', { id: note.id, title: note.title });
  };
  const give = (items: readonly Found[]) => {
    for (const f of items) {
      const left = inventory.give(f.item, f.count);
      if (left > 0) inventory.drop(T.x[e] ?? 0, T.z[e] ?? 0, [{ item: f.item, count: left }]);
    }
    inventory.bump();
  };
  const record = (id: string, kg: number) => {
    const prev = log.get(id) ?? { count: 0, best: 0 };
    log.set(id, { count: prev.count + 1, best: Math.max(prev.best, kg) });
    bump();
  };
  /** A fish landed: its weight, the log, the event; the raw fish it gives (by weight). */
  const landFish = (ctx: SimContext | null, s: Species, q = false) => {
    const kg = Math.round(rng.range(s.kg[0], s.kg[1]) * 10) / 10;
    const items = [{ item: s.item, count: catchCount(rules, s, kg, q) }];
    record(s.id, kg);
    (ctx?.events ?? sim.events).emit('fishing/caught', { id: s.id, name: s.name, kg, items, junk: false });
    return items;
  };
  /** A fish banked (the rod's, or the gear's): landed, its raw fish into the pack. */
  const bank = (ctx: SimContext | null, s: Species, q = false) => give(landFish(ctx, s, q));

  /** A live zombie within `cancelNear` of Rook. */
  const zombieNear = (): boolean => {
    const zs = peekZombies(sim);
    if (!zs) return false;
    const x = T.x[e] ?? 0,
      z = T.z[e] ?? 0;
    for (const zid of query(sim.world, [zs.Zombie]))
      if (!combat.isDead(zid) && Math.hypot((T.x[zid] ?? 0) - x, (T.z[zid] ?? 0) - z) < rules.cancelNear) return true;
    return false;
  };

  /** Rook moved, a zombie came close, or he was hurt: the line comes in. */
  const interrupted = (ctx: SimContext): 'moved' | 'zombie' | 'hurt' | null => {
    // From a boat (B43): the boat drifting or rowed off takes the line with it.
    if (fromBoat) return Math.hypot((T.x[e] ?? 0) - origin.x, (T.z[e] ?? 0) - origin.z) > 0.8 ? 'moved' : zombieNear() ? 'zombie' : null;
    for (const c of ctx.commands) if (c.type === 'player/input' && Math.hypot(c.payload.move.x, c.payload.move.z) > 0.3) return 'moved';
    const s = player.Player.state[e];
    if (s === PlayerState.Dodge || s === PlayerState.Attack) return 'moved';
    const now = combat.Health.hp[e] ?? 0;
    if (now < hp - 1e-6) return 'hurt';
    hp = now;
    return zombieNear() ? 'zombie' : null;
  };

  const commands = (ctx: SimContext) => {
    for (const c of ctx.commands) {
      if (c.type === 'fishing/rules') quick = c.payload.quick;
      if (c.type === 'fishing/debugHook') hookNow = true;
      if (c.type !== 'fishing/debugKit') continue;
      if (!inventory.hasTool(rules.rod)) inventory.give(content.items.all.find((i) => i.tool === rules.rod)?.id ?? '', 1);
      inventory.give(rules.bait[0] ?? '', 5);
      inventory.bump();
    }
  };

  /** Interact pressed with nothing else claiming it: cast into the water in reach, if any (and no zombie close). */
  const cast = (ctx: SimContext) => {
    const x = T.x[e] ?? 0,
      z = T.z[e] ?? 0;
    if ((getScavenge(sim)?.target() ?? -1) >= 0 || getBase(sim)?.claimed(x, z) || zombieNear()) return;
    const spot = spotFrom(x, z);
    if (!spot) return;
    [state, timer, bobber, hp] = ['cast', rules.cast, spot, combat.Health.hp[e] ?? 0];
    water = sim.water?.body(spot.x, spot.z) ?? 'lake';
    baited = takeBait() !== null;
    lured = lureOf();
    fromBoat = seated();
    origin = { x, z };
    bump();
    ctx.events.emit('fishing/cast', { x: spot.x, z: spot.z });
  };

  /** Hooked: what it is is rolled now, and the bait is used. */
  const hook = () => {
    const phase = getClock(sim)?.phase();
    const deep = fromBoat && !!bobber && (sim.water?.depth(bobber.x, bobber.z) ?? 0) >= rules.boat.deep;
    hooked = rollBite(rules, rng, water, {
      dawnDusk: phase === 'dawn' || phase === 'dusk',
      night: phase === 'night',
      bait: baited,
      lure: !!lured,
      boat: deep,
      quick,
    });
    const used = baited ? takeBait() : null;
    if (used) inventory.backpack.remove(used, 1);
    inventory.bump();
    // Junk doesn't fight: it comes in steadily while reeling (as in quick mode).
    fight = startFight(rules, hooked.kind === 'fish' ? hooked.species : junkPull, quick || hooked.kind === 'junk', rodOf()?.sweet ?? 0);
    state = 'fight';
    bump();
  };

  /** The line is out: the wait, the bite's window, the fight. */
  const tick = (ctx: SimContext, held: boolean, pressed: boolean) => {
    timer -= ctx.dt;
    if (state === 'cast' && timer <= 0) [state, timer] = ['wait', biteWait()];
    else if (state === 'wait' && timer <= 0) {
      [state, timer] = ['bite', rules.window];
      bump();
      ctx.events.emit('fishing/bite', {});
    } else if (state === 'bite' && (pressed || hookNow)) hook();
    else if (state === 'bite' && timer <= 0) {
      [state, bobber] = ['idle', null];
      bump();
      ctx.events.emit('fishing/missed', {});
    } else if (state === 'fight') reel(ctx, held);
  };

  /** One step of the fight; landed, lost or snapped ends it. */
  const reel = (ctx: SimContext, held: boolean) => {
    if (!fight || !hooked) return;
    const r = stepFight(fight, rules, hooked.kind === 'fish' ? hooked.species : junkPull, held, ctx.dt, rng);
    if (r === 'fighting') return;
    if (r === 'caught') land(ctx);
    else ctx.events.emit(r === 'escaped' ? 'fishing/escaped' : 'fishing/snapped', {});
    if (r === 'snapped' && lured && inventory.backpack.remove(lured, 1) > 0) inventory.bump(); // the lure went with the line
    stop(ctx);
  };

  const step = (ctx: SimContext) => {
    hookNow = false;
    commands(ctx);
    const held = player.Player.interact[e] === 1;
    const pressed = held && !wasHeld;
    wasHeld = held;
    if (combat.isDead(e)) return stop(ctx);
    if (state === 'idle' && gear.step(ctx, held, pressed)) return; // traps, the net and the spear first (B43)
    if (state === 'idle') return pressed ? cast(ctx) : undefined;
    const why = interrupted(ctx);
    if (why) return stop(ctx, why);
    // Busy at the water: still, facing the bobber (in a boat, the boat holds him).
    if (!fromBoat) {
      player.Player.state[e] = PlayerState.Repair;
      V.x[e] = V.z[e] = 0;
      if (bobber) T.rot[e] = Math.atan2(bobber.x - (T.x[e] ?? 0), bobber.z - (T.z[e] ?? 0));
    }
    tick(ctx, held, pressed);
  };

  /** Water at least `depth` deep within `reach` of (x, z): the nearest such point. */
  const waterNear = (x: number, z: number, reach: number, depth: number) => {
    const w = sim.water;
    if (!w) return null;
    for (let d = 0.5; d <= reach; d += 0.5)
      for (const a of DIRS) {
        const px = x + Math.sin(a) * d,
          pz = z + Math.cos(a) * d;
        if (w.depth(px, pz) >= depth) return { x: px, z: pz, water: w.body(px, pz) ?? 'lake' };
      }
    return null;
  };
  const gear = fishingGear({ sim, rules, rng, inventory, player, bank, waterNear });
  for (const it of content.items.all) if (it.use?.fish) gear.know(it.id, it.use.fish);
  // A trawler's net winch (B49): the net's species of this water, landed; the boat stows them.
  setNetHaul(sim, (ctx, n, x, z) => {
    const water = sim.water?.body(x, z) ?? 'sea';
    const out: { item: string; count: number }[] = [];
    for (let i = 0; i < n; i++) {
      const s = gearCatch(rules, rng, water, 'net', getClock(sim)?.phase() === 'night');
      if (s) out.push(...landFish(ctx, s));
    }
    return out;
  });
  // From a boat's seat, with a rod and water to cast into, E is the rod's (the driving module asks).
  setSeatFishing(sim, () => seated() && (state !== 'idle' || spotFrom(T.x[e] ?? 0, T.z[e] ?? 0) !== null));

  // After the base and scavenging (which take the key first), before movement.
  sim.addSystem('fishing', step, MOVEMENT_ORDER - 2);

  // Saves (B27): the fish log and the quick-fish setting's last value don't need the line itself.
  persist(sim, {
    key: 'fishing',
    schema: v.object({
      log: v.array(v.object({ id: v.string(), count: S.int, best: S.num })),
      lore: v.optional(v.array(v.string()), []),
      traps: v.optional(
        v.array(
          v.object({ x: S.num, z: S.num, water: v.picklist(['lake', 'river', 'sea', 'marsh', 'flood']), catch: v.array(v.string()) }),
        ),
        [],
      ),
    }),
    save: () => ({
      log: [...log].map(([id, x]) => ({ id, count: x.count, best: x.best })),
      lore: [...lore],
      traps: gear.traps().map((t) => ({ ...t, catch: [...t.catch] })),
    }),
    load: (d) => {
      log.clear();
      for (const x of d.log) log.set(x.id, { count: x.count, best: x.best });
      lore.splice(0, lore.length, ...d.lore.filter((id) => rules.lore.some((l) => l.id === id)));
      gear.load(d.traps);
      stop(null);
      bump();
    },
  });

  // The rod is in his hand while he fishes, from a boat's seat too (B63: above riding); the spear while he strikes.
  claimHand(sim, 110, () => {
    if (state !== 'idle') {
      const rod = rodOf()?.item;
      return rod ? { kind: 'rod', item: rod } : null;
    }
    if (gear.spear().progress <= 0) return null;
    const spear = content.items.all.find((i) => i.tool === 'spear' && carried(i.id));
    return spear ? { kind: 'tool', item: spear.id } : null;
  });

  const handle: Fishing = {
    state: () => state,
    bobber: () => bobber,
    spotFrom,
    fight: () => fight,
    bait: baitOnHand,
    quick: () => quick,
    log: () => log,
    lore: () => lore,
    rod: () => rodOf()?.item ?? null,
    lure: lureOf,
    gear,
    version: () => version + gear.version() * 1e6,
  };
  return handle;
}
