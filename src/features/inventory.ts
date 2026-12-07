import type { FeatureModule } from '../app/featureModule';
import type { Content } from '../content';
import type { Item } from '../content/schemas';
import { EQUIP_SLOTS } from '../content/slots';
import { createBagVisuals } from '../render/features/bags';
import type { Container, Stack } from '../sim/inventory/containers';
import { registerInventory, type Inventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import type { InventoryView, SlotView } from '../ui/inventory/types';
import { EN } from '../ui/strings/en';
import { weaponStats } from './views/shared';

const SLOT_LABELS: Record<(typeof EQUIP_SLOTS)[number], string> = {
  head: 'Head',
  body: 'Body',
  hands: 'Hands',
  feet: 'Feet',
  primary: 'Primary',
  ranged: 'Ranged',
  tool: 'Tool',
  back: 'Back',
};

/** What using an item is called (B16): eat, drink or use; throw or fit (B50); null when it can't be used. */
function useVerb(item: Item | null): SlotView['use'] {
  if (item?.throw) return 'throw';
  if (item?.mod) return 'fit';
  const use = item?.use;
  if (!use) return null;
  return use.food ? 'eat' : use.water ? 'drink' : 'use';
}

/** One slot as the UI sees it (names, wear and weapon stats from content). */
function slotView(content: Content, s: Stack | null, wear?: number): SlotView | null {
  if (!s) return null;
  const item = content.items.has(s.item) ? content.items.get(s.item) : null;
  const dur = wear ?? s.durability;
  return {
    item: s.item,
    name: item?.name ?? s.item,
    category: item?.category ?? 'material',
    count: s.count,
    stack: item?.stack ?? 1,
    use: useVerb(item),
    ...weaponView(
      content,
      s.item,
      dur,
      s.mods?.map((m) => (content.items.has(m.id) ? content.items.get(m.id).name : m.id)),
    ),
  };
}

/** A weapon's wear (0..1) and stats, a vehicle part's wear (B34); −1 and none for everything else. */
function weaponView(content: Content, id: string, durability: number, mods?: string[]): Pick<SlotView, 'wear' | 'stats'> {
  const part = content.items.has(id) ? content.items.get(id).part : undefined;
  if (part) return { wear: Math.max(0, Math.min(1, durability / part.durability)), stats: [] };
  if (!content.weapons.has(id)) return { wear: -1, stats: [] };
  const w = content.weapons.get(id);
  return { wear: Math.max(0, Math.min(1, durability / w.durability)), stats: weaponStats(w, durability, mods) };
}

/** The stash pane: the home stash, or (beside a vehicle, B36) its cargo under its name. */
function stashPane(
  inv: Inventory,
  slots: (c: Container) => (SlotView | null)[],
): Pick<InventoryView, 'stash' | 'stashReachable' | 'stashName'> {
  const side = inv.side();
  if (side) return { stash: slots(side.c), stashReachable: true, stashName: side.name };
  return { stash: inv.stash ? slots(inv.stash) : null, stashReachable: inv.stashReachable() };
}

function buildView(content: Content, inv: Inventory, primaryWear: number): InventoryView {
  const slots = (c: Container) => c.slots.map((s) => slotView(content, s));
  const primary = EQUIP_SLOTS.indexOf('primary');
  const total = (id: string) => inv.backpack.count(id) + inv.equipment.count(id);
  return {
    backpack: slots(inv.backpack),
    ...stashPane(inv, slots),
    equipment: EQUIP_SLOTS.map((slot, i) => ({
      slot,
      label: SLOT_LABELS[slot],
      item: slotView(content, inv.equipment.slots[i] ?? null, i === primary ? primaryWear : undefined),
    })),
    quickbar: inv.quickbar.map((id, i) => {
      const where = inv.equipment.slots.find((s) => s?.item === id) ?? inv.backpack.slots.find((s) => s?.item === id) ?? null;
      return {
        key: i + 1,
        item: id ? slotView(content, where ?? { item: id, count: 0, durability: 0 }) : null,
        total: id ? total(id) : 0,
        active: !!id && inv.inHand() === id, // B63: lit when it's the thing in his hand
      };
    }),
  };
}

/**
 * Items and inventory (B13): the backpack, equipment, quickbar keys 1–5, the home stash, dropped
 * bags, and the inventory screen (Tab or I). The view is rebuilt only when something changed.
 */
export const inventory: FeatureModule = {
  id: 'inventory',
  description:
    'Rook’s inventory (B13): a 12-slot backpack, equipment, quickbar keys 1–5, the home stash (near home), dropped bags on going down; Tab or I opens the inventory.',
  defaultEnabled: true,
  install({ sim, content, night, hud, scene, groundHeight, onFrame, debugValue }) {
    const player = playerOf(sim);
    if (!player) return;
    const inv = registerInventory(sim, content, player, { stash: night !== null });
    const bags = createBagVisuals(scene, () => inv.bags, groundHeight);
    const drops = createBagVisuals(scene, () => inv.drops, groundHeight, 0.55); // zombie drops (B20): small pouches
    hud.actions.inventory = (a) => sim.commands.push('inventory/op', a);
    const feed = (text: string) => hud.pushFeed(text, '', performance.now() / 1000);
    sim.events.on('inventory/bagDropped', () => feed(EN.feed.bagDropped));
    sim.events.on('inventory/bagRecovered', (e) => feed(e.complete ? EN.feed.backpack : EN.feed.bagPartial));
    sim.events.on('inventory/pickedUp', (e) =>
      feed(
        EN.progress.feed.pickedUp(
          e.items
            .map((i) => `${i.count} ${(content.items.has(i.item) ? content.items.get(i.item).name : i.item).toLowerCase()}`)
            .join(', '),
        ),
      ),
    );
    // Items with a use (food, water, medicine) are survival's (B16); throwables and mods the arsenal's (B50); the rest can't be used yet.
    sim.events.on('inventory/use', ({ item }) => {
      const def = content.items.has(item) ? content.items.get(item) : null;
      if (!def || !(def.use || def.throw || def.mod)) feed(EN.feed.cantUse);
    });
    let seen = -1,
      reach = false,
      wear = -1;
    onFrame((dt) => {
      bags.update(dt);
      drops.update(dt);
      const w = player.Attack.durability[player.eid] ?? 0;
      if (inv.version() === seen && inv.stashReachable() === reach && Math.ceil(w) === wear) return;
      seen = inv.version();
      reach = inv.stashReachable();
      wear = Math.ceil(w);
      hud.inventory.value = buildView(content, inv, w);
    });
    debugValue('inventory.backpack', () => `${inv.backpack.used}/${inv.backpack.size}`);
    debugValue('inventory.stash', () => (inv.stash ? `${inv.stash.used}/${inv.stash.size}` : 'none'));
    debugValue('inventory.bags', () => inv.bags.length);
    debugValue('inventory.drops', () => inv.drops.length);
  },
  onInput(input, sim) {
    if (input.quick) sim.commands.push('inventory/op', { kind: 'select', key: input.quick });
    if (input.swap) sim.commands.push('inventory/op', { kind: 'cycle' });
  },
};
