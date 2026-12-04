import type { Content } from '../../content';
import { EQUIP_SLOTS } from '../../content/slots';
import type { Inventory } from '../inventory';
import type { PlayerHandle } from '../player';
import { MOVEMENT_ORDER, type Simulation } from '../simulation';
import { createHand, type Projectile } from './hand';
import { setArsenalHook } from './hook';
import { fit } from './mods';
import { createThrows, type Patch, type Thrown } from './throws';

export type { Patch };

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Debug only (`?debug=1`, tests): that ranged weapon raised in Rook's hand with `ammo` rounds, and a throwable of each kind. */
    'arsenal/debugKit': { weapon: string; ammo: number };
  }
}

/** The arsenal (B50): what the HUD, the render and the tests read. */
export interface Arsenal {
  /** Projectiles in flight; a stopped one stays for one more frame (`done`). */
  projectiles(): readonly Projectile[];
  thrown(): readonly Thrown[];
  patches(): readonly Patch[];
  /** The raised ranged weapon and its ammo in the backpack, or null when the melee weapon is in hand. */
  raised(): { weapon: string; ammo: string; count: number } | null;
  /** Seconds into the draw (−1 idle) and whether this shot has gone (the held weapon's pose). */
  pose(): { time: number; fired: boolean };
}

const arsenals = new WeakMap<Simulation, Arsenal>();

const SLOTS = { primary: EQUIP_SLOTS.indexOf('primary'), ranged: EQUIP_SLOTS.indexOf('ranged') };

/**
 * The combat toolkit (B50, GAME_PLAN §6, ADR 0055): ranged weapons in Rook's second hand (the
 * swap key raises it), their projectiles, throwables, and weapon mods. Ranged state is transient:
 * mods and wear live on the items (the inventory's save), the raised hand too.
 */
export function registerArsenal(sim: Simulation, content: Content, inv: Inventory, rook: PlayerHandle): Arsenal | null {
  if (!content.balance.arsenal) return null;
  const existing = arsenals.get(sim);
  if (existing) return existing;
  const hand = createHand(sim, content, inv, rook);
  const throws = createThrows(sim, content, inv, rook);
  rook.attack.ranged = hand.hand;

  // Mods (grip tape, nails, a scope, a silencer): used with a weapon they fit in hand, melee first.
  sim.events.on('inventory/use', ({ item, from, slot }) => {
    const mod = content.items.has(item) ? content.items.get(item).mod : undefined;
    if (!mod || from !== 'backpack' || inv.backpack.slots[slot]?.item !== item) return;
    const order = inv.raised() ? [SLOTS.ranged, SLOTS.primary] : [SLOTS.primary, SLOTS.ranged];
    const target = order.map((i) => inv.equipment.slots[i]).find((s) => !!s && mod.fits.includes(s.item));
    if (!target) {
      sim.events.emit('arsenal/mod', { item, weapon: '' });
      return;
    }
    inv.backpack.remove(item, 1);
    fit(content, target, item);
    inv.bump();
    sim.events.emit('arsenal/mod', { item, weapon: target.item });
  });

  const debugKit = (weapon: string, ammo: number) => {
    const w = content.weapons.has(weapon) ? content.weapons.get(weapon) : null;
    if (!w?.shot) return;
    inv.give(w.shot.ammo, ammo);
    for (const t of ['bottle', 'firecracker', 'molotov', 'pipe-bomb']) if (content.items.has(t)) inv.give(t, 1);
    if (inv.equipment.slots[SLOTS.ranged]?.item !== weapon && inv.give(weapon, 1) === 0) {
      const slot = inv.backpack.slots.findIndex((s) => s?.item === weapon);
      if (slot >= 0) inv.apply({ kind: 'use', from: 'backpack', slot });
    }
    if (!inv.raised()) inv.apply({ kind: 'cycle' });
    inv.bump();
  };

  // After movement and the agent grid: projectiles fly and throwables land where everyone now is.
  sim.addSystem(
    'arsenal/fly',
    (ctx) => {
      for (const c of ctx.commands) if (c.type === 'arsenal/debugKit') debugKit(c.payload.weapon, c.payload.ammo);
      hand.fly(ctx);
      throws.step(ctx);
    },
    MOVEMENT_ORDER + 6,
  );

  const arsenal: Arsenal = {
    projectiles: () => hand.projectiles,
    thrown: () => throws.thrown,
    patches: () => throws.patches,
    raised: hand.raised,
    pose: hand.pose,
  };
  arsenals.set(sim, arsenal);
  setArsenalHook(sim, {
    ranged: () => {
      const r = hand.raised();
      const s = inv.equipment.slots[SLOTS.ranged];
      return r && s ? { ...r, durability: s.durability } : null;
    },
  });
  return arsenal;
}
