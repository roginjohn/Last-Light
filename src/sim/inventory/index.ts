import type { Content } from '../../content';
import { persist } from '../persist';
import { bagOf, fill, InventorySave, slots } from './save';
import { EQUIP_SLOTS } from '../../content/slots';
import type { PlayerHandle } from '../player';
import { claimHand, gripOf } from '../player/held';
import { modifiersOf } from '../progression/modifiers';
import { MOVEMENT_ORDER, type Simulation } from '../simulation';
import { ToolHand } from './toolHand';
import { Container, forceAdd, moveStack, quickMove, type ItemRules, type Stack } from './containers';

const SIDE_ORDER = ['vehicle', 'outpost']; // the side pane's sources, first wins (B38)

export type ContainerId = 'backpack' | 'stash' | 'equipment';
type EquipSlot = (typeof EQUIP_SLOTS)[number];

/** Inventory operations, sent by the UI as commands so they run inside the deterministic sim. */
export type InventoryOp =
  | { kind: 'move'; from: ContainerId; fromSlot: number; to: ContainerId; toSlot: number; count?: number }
  /** Shift-click: to the other side (backpack ⇄ stash), or worn ⇄ backpack. */
  | { kind: 'quick'; from: ContainerId; slot: number }
  /** Right-click / Enter on an item: wear or wield it, or take it off. */
  | { kind: 'use'; from: ContainerId; slot: number }
  /** Quickbar key 1–5. */
  | { kind: 'select'; key: number }
  /** Swap (touch button, X key): wield the next weapon, in quickbar order, then any other in the backpack. */
  | { kind: 'cycle' }
  /** Binds quickbar key 1–5 to an item ("" clears it). */
  | { kind: 'bind'; key: number; item: string }
  /** Debug only (tests, B63): `count` of an item into the backpack (making room when it's full). */
  | { kind: 'debugGive'; item: string; count: number };

declare module '../../core/commands' {
  interface GameCommandMap {
    'inventory/op': InventoryOp;
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    /** A quickbar item that isn't wielded was picked (eating, drinking and healing arrive with survival, B16). */
    'inventory/use': { item: string; from: ContainerId; slot: number };
    /** Going down left a bag of Rook's things at (x, z). */
    'inventory/bagDropped': { x: number; z: number };
    'inventory/bagRecovered': { x: number; z: number; complete: boolean };
    /** Walking over a zombie's drop (B20) picked these up. */
    'inventory/pickedUp': { items: { item: string; count: number }[] };
  }
}

interface DroppedBag {
  x: number;
  z: number;
  items: Container;
}

/** A zombie's drop on the ground (B20): picked up by walking over it, gone after `dropLife` seconds. */
interface Drop extends DroppedBag {
  age: number;
}

export interface Inventory {
  backpack: Container;
  /** The home stash, or null in the sandbox (no home). */
  stash: Container | null;
  /** One slot per `EQUIP_SLOTS` entry. */
  equipment: Container;
  /** Item ids bound to keys 1–5 ("" = empty). */
  readonly quickbar: readonly string[];
  /** Bags left where Rook went down, not yet recovered. */
  readonly bags: readonly DroppedBag[];
  /** Zombie drops on the ground (B20). */
  readonly drops: readonly Drop[];
  /** Leaves items on the ground at (x, z) (a zombie's drop, B20); joins a drop already there. */
  drop(x: number, z: number, items: readonly { item: string; count: number }[]): void;
  /** Whether Rook is close enough to home to use the stash. */
  stashReachable(): boolean;
  /** B36: the container shown (and moved to and from) instead of the stash, a vehicle's cargo, or null. */
  side(): { c: Container; name: string } | null;
  /** Sets (or clears) one source of the side pane (B38: 'vehicle' beside one, 'outpost' at one); a vehicle comes first. */
  setSide(key: string, s: { c: Container; name: string } | null): void;
  /** Bumps on every change, so views can skip rebuilding when nothing changed. */
  version(): number;
  /** Runs an operation now (tests; the game sends `inventory/op` commands). Returns whether anything changed. */
  apply(op: InventoryOp): boolean;
  /** Puts found items in the backpack (B14 scavenging, inside the sim step). Returns how many didn't fit. */
  give(item: string, count: number): number;
  /** Whether Rook carries an item that counts as `tool` (B14), anywhere: equipped or in the backpack. */
  hasTool(tool: string): boolean;
  /** Another module changed the containers directly (a battery used, B15): views refresh. */
  bump(): void;
  /** A fresh item's wear: a weapon's durability, a flashlight's charge, a part's durability, else 0 (crafted items, B18). */
  wearOf(item: string): number;
  /** Whether the ranged weapon (B50) is in Rook's hands instead of the melee one. */
  raised(): boolean;
  /** The item the quickbar put in his hand (B63): a picked tool, the raised ranged weapon or the melee one ("" for none). */
  inHand(): string;
  rules: ItemRules;
}

const inventories = new WeakMap<Simulation, Inventory>();

/** The simulation's inventory, if one was registered. */
export function getInventory(sim: Simulation): Inventory | undefined {
  return inventories.get(sim);
}

/**
 * Rook's inventory (B13, GAME_PLAN §9): a 12-slot backpack, equipment slots, a quickbar bound to
 * items, and the home stash (usable only near home). The equipped primary weapon is what Rook
 * swings: its wear is kept on the item, and a broken weapon is gone. Going down drops a bag with the
 * backpack and the weapon where he fell (GAME_PLAN A5); walking over it gets them back.
 */
export function registerInventory(
  sim: Simulation,
  content: Content,
  player: PlayerHandle,
  opts: { stash: boolean } = { stash: true },
): Inventory {
  const cfg = content.balance.inventory;
  const items = content.items;
  const rules: ItemRules = { stackOf: (id) => (items.has(id) ? items.get(id).stack : 1) };
  const slotOf = (id: string): EquipSlot | null => {
    if (!items.has(id)) return null;
    const item = items.get(id);
    if (item.category === 'weapon') return content.weapons.has(id) && content.weapons.get(id).class === 'ranged' ? 'ranged' : 'primary';
    return item.equip ?? null;
  };
  const PRIMARY = EQUIP_SLOTS.indexOf('primary');
  const RANGED = EQUIP_SLOTS.indexOf('ranged');
  let raised = false; // the ranged weapon in hand (B50)
  const isRaised = () => raised && !!equipment.slots[RANGED];
  const carried = (id: string) => backpack.count(id) + equipment.count(id) > 0;
  const hand = new ToolHand(
    (id) => !content.weapons.has(id) && ![null, 'light'].includes(gripOf(content, id)),
    carried,
    () => A.swingId[e] ?? 0,
  );
  const backpack = new Container('backpack', cfg.backpackSlots);
  const stash = opts.stash ? new Container('stash', cfg.stashSlots) : null;
  const equipment = new Container('equipment', EQUIP_SLOTS.length, (id, slot) => slotOf(id) === EQUIP_SLOTS[slot]);
  const quickbar = [...cfg.quickbar, '', '', '', '', ''].slice(0, 5);
  const bags: DroppedBag[] = [];
  const drops: Drop[] = [];
  const mods = modifiersOf(sim);
  // Deep pockets and Pack mule (B20): the backpack grows when a perk adds slots.
  sim.events.on('progress/modifiers', () => {
    backpack.grow(cfg.backpackSlots + Math.round(mods.bonus('backpack.slots')));
    version++;
  });
  const { Transform: T } = sim.c;
  const A = player.Attack;
  const e = player.eid;
  let version = 0;

  // Starting kit. The start weapon is already in Rook's hands: it becomes the primary item.
  for (const s of cfg.backpack) backpack.add(s.item, s.count, rules, durabilityOf(s.item));
  for (const id of cfg.worn) equipment.add(id, 1, rules, durabilityOf(id));
  if (stash) for (const s of cfg.stash) stash.add(s.item, s.count, rules, durabilityOf(s.item));
  const start = player.attack.weaponId(e);
  if (start) equipment.slots[PRIMARY] = { item: start, count: 1, durability: A.durability[e]! };

  /** A fresh item's wear: a weapon's durability, a flashlight's charge (one battery, B15), a vehicle part's (B34), else 0. */
  function durabilityOf(id: string): number {
    if (content.weapons.has(id)) return content.weapons.get(id).durability;
    return items.has(id) ? (items.get(id).charge ?? items.get(id).part?.durability ?? 0) : 0;
  }
  // Beside a vehicle its cargo (B36), at an outpost its stash (B38), takes the stash's place; first listed wins.
  const sides = new Map<string, { c: Container; name: string }>();
  let side: { c: Container; name: string } | null = null;
  const pane = () => side?.c ?? stash;
  const container = (id: ContainerId): Container | null => (id === 'backpack' ? backpack : id === 'equipment' ? equipment : pane());
  const stashReachable = () => !!stash && Math.hypot(T.x[e]! - player.home.x, T.z[e]! - player.home.z) <= cfg.stashReach;
  const usable = (c: Container | null) => !!c && (c !== stash || stashReachable() || c === side?.c);

  /** The swing system keeps durability on Rook; write it back to the item before the item moves. */
  const syncWear = () => {
    const p = equipment.slots[PRIMARY];
    if (p && A.weapon[e]! >= 0) p.durability = A.durability[e]!;
  };
  /** Puts whatever is now in the primary slot into Rook's hands. */
  const wield = () => {
    const p = equipment.slots[PRIMARY];
    const index = p ? content.weapons.all.findIndex((w) => w.id === p.item) : -1;
    if (index === A.weapon[e] && (!p || p.durability === A.durability[e])) return;
    player.attack.cancel(e);
    player.attack.restore(e, index, p?.durability ?? 0);
  };
  /** A melee weapon's mods (B50: grip tape, nails) change the swing's stamina and damage while it's in hand. */
  let modsKey = '';
  const applyMods = () => {
    const p = equipment.slots[PRIMARY];
    const key = p?.mods?.map((m) => m.id).join() ?? '';
    if (key === modsKey) return;
    modsKey = key;
    const list = (p?.mods ?? []).flatMap((m) => {
      const mod = items.has(m.id) ? items.get(m.id).mod : undefined;
      return [
        ...(mod?.damage ? [{ stat: 'swing.damage' as const, op: 'mul' as const, value: mod.damage }] : []),
        ...(mod?.stamina ? [{ stat: 'swing.stamina' as const, op: 'mul' as const, value: mod.stamina }] : []),
      ];
    });
    if (list.length) mods.set('weapon:mods', list);
    else mods.remove('weapon:mods');
  };

  const run = (op: InventoryOp): boolean => {
    syncWear();
    const changed = dispatch(op);
    if (changed) {
      wield();
      applyMods();
      version++;
    }
    if (!equipment.slots[RANGED]) raised = false;
    return changed;
  };

  /** Quickbar key 1–5 to an item ("" clears it). */
  const bind = (key: number, item: string): boolean =>
    key >= 1 && key <= 5 && (!item || items.has(item)) && quickbar.splice(key - 1, 1, item).length === 1;
  const dispatch = (op: InventoryOp): boolean => {
    if (op.kind === 'bind') return bind(op.key, op.item);
    if (op.kind === 'select') return select(op.key);
    if (op.kind === 'cycle') return cycle();
    if (op.kind === 'debugGive') return items.has(op.item) && forceAdd(backpack, op.item, op.count, rules, durabilityOf(op.item));
    const from = container(op.from);
    if (!from || !usable(from)) return false;
    if (op.kind === 'move') {
      const to = container(op.to);
      return !!to && usable(to) && moveStack(from, op.fromSlot, to, op.toSlot, rules, op.count) > 0;
    }
    return op.kind === 'quick' ? quick(from, op.slot) : use(from, op.slot);
  };

  /** Shift-click: worn or stashed things go to the backpack; backpack things to the stash at home, or onto Rook. */
  const quick = (from: Container, slot: number): boolean => {
    const to = from === equipment || from === pane() ? backpack : usable(pane()) ? pane() : null;
    if (to) return quickMove(from, slot, to, rules) > 0;
    // Away from the stash, Shift-click wears or wields; it never eats or drinks by accident (B17 review fix).
    const s = from.slots[slot];
    return !!s && !!slotOf(s.item) && use(from, slot);
  };

  /** Wear/wield an item from the backpack or stash (swapping out what was there), or take worn gear off. */
  const use = (from: Container, slot: number): boolean => {
    const s = from.slots[slot];
    if (!s) return false;
    if (from === equipment) return quickMove(equipment, slot, backpack, rules) > 0;
    const target = slotOf(s.item);
    if (!target && hand.holdable(s.item) && from !== stash) return hand.toggle(s.item); // into his hand (B63)
    if (!target) {
      sim.events.emit('inventory/use', { item: s.item, from: from === stash ? 'stash' : 'backpack', slot });
      return false;
    }
    const moved = moveStack(from, slot, equipment, EQUIP_SLOTS.indexOf(target), rules) > 0;
    if (moved) inHandAfterWearing(s.item, target);
    return moved;
  };

  /**
   * Wielding a weapon puts it in hand (B50): a ranged one is raised, a melee one lowers it. A worn tool
   * he can hold (a pickaxe, a wrench) goes into his hand as well, and a weapon puts it away (B63).
   */
  const inHandAfterWearing = (item: string, target: EquipSlot) => {
    if (target === 'ranged' || target === 'primary') raised = target === 'ranged';
    if (hand.holdable(item)) hand.pick(item);
    else if (target !== 'tool') hand.drop();
  };

  /**
   * Swap (B50): with a ranged weapon worn, it toggles between it and the melee weapon in the belt
   * (quickbar keys pick another melee weapon); without one, the next melee weapon.
   */
  const cycle = (): boolean => {
    if (hand.drop()) return true; // the swap key puts the tool away first (B63)
    if (!equipment.slots[RANGED]) return cycleMelee();
    raised = !raised;
    return true;
  };
  /** The next weapon after the one in hand: bound ones first (in key order), then the backpack's. */
  const cycleMelee = (): boolean => {
    const isWeapon = (id: string) => slotOf(id) === 'primary';
    const order = [
      ...quickbar.filter((id) => id && isWeapon(id)),
      ...backpack.slots.flatMap((s) => (s && isWeapon(s.item) ? [s.item] : [])),
    ];
    const ids = order.filter((id, i) => order.indexOf(id) === i);
    const current = equipment.slots[PRIMARY]?.item;
    const from = current ? ids.indexOf(current) : -1;
    for (let k = 1; k <= ids.length; k++) {
      const id = ids[(from + k + ids.length) % ids.length]!;
      const slot = backpack.slots.findIndex((s) => s?.item === id);
      if (id !== current && slot >= 0) return use(backpack, slot);
    }
    return false;
  };

  /** Quickbar key: wield the bound weapon (from the backpack), or use the bound item. */
  const select = (key: number): boolean => {
    const id = quickbar[key - 1];
    if (!id) return false;
    if (hand.holdable(id) && carried(id)) return selectTool(id);
    if (hand.drop() && equipment.slots.some((s, i) => s?.item === id && (i === PRIMARY || i === RANGED))) {
      raised = equipment.slots[RANGED]?.item === id;
      return true; // from the tool back to the weapon already worn
    }
    // The worn ranged weapon is raised (B50); the melee one in the belt lowers it.
    if (equipment.slots[RANGED]?.item === id) return !raised && (raised = true);
    if (equipment.slots[PRIMARY]?.item === id) return raised && !(raised = false);
    if (equipment.slots.some((s) => s?.item === id)) return false; // already worn
    const slot = backpack.slots.findIndex((s) => s?.item === id);
    if (slot < 0) return false;
    return use(backpack, slot);
  };

  /** A tool he can hold (B63): into his hand (worn first if it's worn gear), or put away if it's there. */
  const selectTool = (id: string): boolean => {
    const slot = backpack.slots.findIndex((s) => s?.item === id);
    if (hand.current() !== id && slotOf(id) && slot >= 0 && !equipment.count(id)) return use(backpack, slot);
    return hand.toggle(id);
  };

  // A weapon that breaks is gone (the swing system already dropped it from Rook's hands).
  sim.events.on('combat/weaponBroke', (b) => {
    if (b.eid !== e) return;
    if (equipment.slots[PRIMARY]?.item === b.weapon) equipment.slots[PRIMARY] = null;
    version++;
  });

  // Going down: the backpack and the weapon stay where he fell, in a bag (worn clothes stay on).
  sim.events.on('player/down', (d) => {
    if (d.eid !== e) return;
    syncWear();
    const bag = new Container('bag', backpack.size + 1);
    backpack.slots.forEach((s, i) => {
      if (s) bag.slots[i] = s;
      backpack.slots[i] = null;
    });
    const weapon = equipment.slots[PRIMARY];
    if (weapon) bag.slots[backpack.size] = weapon;
    equipment.slots[PRIMARY] = null;
    raised = false;
    hand.drop();
    wield();
    applyMods();
    version++;
    if (bag.used === 0) return;
    bags.push({ x: d.x, z: d.z, items: bag });
    sim.events.emit('inventory/bagDropped', { x: d.x, z: d.z });
  });

  // Walking over a bag takes back what fits: a weapon back into empty hands first, then the backpack.
  // Only when something actually moves: a full backpack doesn't re-announce the bag every tick.
  const recover = (bag: DroppedBag) => {
    let moved = 0;
    // The weapon he was holding (the bag's last slot) goes back into his hands; the rest into the backpack.
    const last = bag.items.size - 1;
    const held = bag.items.slots[last];
    if (held && !equipment.slots[PRIMARY]) moved += moveStack(bag.items, last, equipment, PRIMARY, rules);
    bag.items.slots.forEach((s: Stack | null, i) => {
      if (s) moved += quickMove(bag.items, i, backpack, rules);
    });
    if (moved === 0) return false;
    wield();
    applyMods();
    version++;
    const complete = bag.items.used === 0;
    sim.events.emit('inventory/bagRecovered', { x: bag.x, z: bag.z, complete });
    return complete;
  };

  /** Drops age out; walking over one takes what fits. */
  const collect = (dt: number) => {
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i]!;
      d.age += dt;
      if (d.age > cfg.dropLife) {
        drops.splice(i, 1);
        continue;
      }
      if (Math.hypot(T.x[e]! - d.x, T.z[e]! - d.z) > cfg.bagPickup) continue;
      const got: { item: string; count: number }[] = [];
      d.items.slots.forEach((s, k) => {
        if (!s) return;
        const n = quickMove(d.items, k, backpack, rules);
        if (n > 0) got.push({ item: s.item, count: n });
      });
      if (got.length === 0) continue;
      version++;
      sim.events.emit('inventory/pickedUp', { items: got });
      if (d.items.used === 0) drops.splice(i, 1);
    }
  };

  sim.addSystem(
    'inventory/player',
    (ctx) => {
      for (const c of ctx.commands) if (c.type === 'inventory/op') run(c.payload);
      // How full the pack is: a full one slows swimming (B26).
      player.Player.load[e] = backpack.slots.filter(Boolean).length / Math.max(1, backpack.slots.length);
      if (player.attack.combat.isDead(e)) return;
      collect(ctx.dt);
      for (let i = bags.length - 1; i >= 0; i--) {
        const bag = bags[i]!;
        if (Math.hypot(T.x[e]! - bag.x, T.z[e]! - bag.z) > cfg.bagPickup) continue;
        if (recover(bag)) bags.splice(i, 1);
      }
    },
    MOVEMENT_ORDER - 6,
  );

  const inventory: Inventory = {
    backpack,
    stash,
    equipment,
    quickbar,
    bags,
    stashReachable,
    side: () => side,
    setSide: (key, s) => {
      if (s) sides.set(key, s);
      else sides.delete(key);
      const next = SIDE_ORDER.map((k) => sides.get(k)).find(Boolean) ?? [...sides.values()][0] ?? null;
      if (next?.c !== side?.c) version++;
      side = next;
    },
    drops,
    drop: (x, z, items) => {
      if (items.length === 0) return;
      let d = drops.find((o) => Math.hypot(o.x - x, o.z - z) <= cfg.dropMerge);
      if (!d) drops.push((d = { x, z, items: new Container('drop', 0), age: 0 }));
      d.age = 0;
      d.items.grow(d.items.used + items.length);
      for (const f of items) d.items.add(f.item, f.count, rules, durabilityOf(f.item));
    },
    version: () => version,
    apply: run,
    give: (item, count) => {
      const left = backpack.add(item, count, rules, durabilityOf(item));
      if (left < count) version++;
      return left;
    },
    bump: () => {
      applyMods();
      if (!equipment.slots[RANGED]) raised = false;
      version++;
    },
    wearOf: durabilityOf,
    raised: isRaised,
    inHand: () => hand.current() || (isRaised() ? (equipment.slots[RANGED]?.item ?? '') : (equipment.slots[PRIMARY]?.item ?? '')),
    hasTool: (tool) => [backpack, equipment].some((c) => c.slots.some((s) => !!s && items.has(s.item) && items.get(s.item).tool === tool)),
    rules,
  };
  // Saves (B21): every container's slots (the backpack may have grown), the quickbar, bags and drops.
  persist(sim, {
    key: 'inventory',
    schema: InventorySave,
    save: () => {
      syncWear();
      return {
        backpack: slots(backpack),
        stash: stash ? slots(stash) : null,
        equipment: slots(equipment),
        quickbar: [...quickbar],
        bags: bags.map((b) => ({ x: b.x, z: b.z, items: slots(b.items) })),
        drops: drops.map((d) => ({ x: d.x, z: d.z, age: d.age, items: slots(d.items) })),
        raised: isRaised(),
      };
    },
    load: (d) => {
      fill(backpack, d.backpack);
      if (stash && d.stash) fill(stash, d.stash);
      fill(equipment, d.equipment.slice(0, equipment.size));
      d.quickbar.slice(0, 5).forEach((id, i) => (quickbar[i] = id));
      bags.splice(0, bags.length, ...d.bags.map((b) => bagOf(b.x, b.z, b.items)));
      drops.splice(0, drops.length, ...d.drops.map((b) => ({ ...bagOf(b.x, b.z, b.items), age: b.age })));
      raised = d.raised ?? false;
      wield();
      applyMods();
      version++;
    },
  });
  // The hand (B63): the quickbar's choice of a tool or the raised ranged weapon (the melee one is the player's).
  claimHand(sim, 10, () => {
    const t = hand.current();
    if (t) return { kind: gripOf(content, t) === 'rod' ? 'rod' : 'tool', item: t };
    const r = isRaised() ? equipment.slots[RANGED]?.item : undefined;
    return r ? { kind: 'ranged', item: r } : null;
  });
  inventories.set(sim, inventory);
  return inventory;
}
