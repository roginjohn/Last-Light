# ADR 0014: Items and inventory

- **Status:** Accepted (B13, 2026-11-08)

## Context
B13 adds carrying things (BUILD_PLAN.md §6, GAME_PLAN §9):
- item data and stacks
- a 12-slot backpack
- equipment: head, body, hands, feet, primary, ranged, tool, back
- a quickbar on keys 1–5
- a home stash
- atomic transfers
- a drag-and-drop UI in the mockup 08 layout

The tests needed cover transfer atomicity, capacity and stacking. It's done when no item can be duplicated or lost, proven by a fuzz test.

## Decision
1. **Containers are plain slot arrays** (`sim/inventory/containers.ts`, no ECS). Each slot holds a stack `{ item, count, durability }`.
   - `add` tops up existing stacks, then fills empty slots, and returns what didn't fit.
   - `moveStack` covers three cases:
     - into an empty slot (a split when only part of the stack moves)
     - onto the same item (merges as far as the stack limit allows; the rest stays put)
     - onto a different item (whole stacks swap, only if each may sit in the other's slot)
   - `quickMove` moves as much as fits.
   - **Every operation either applies completely or changes nothing, and none creates or destroys items.** Anything invalid returns 0 and leaves both containers untouched: bad slots, partial swaps, wrong equipment slots, moving onto itself.
2. **Equipment is a container with per-slot rules.** Clothing and tools name their slot in content (`equip`). A weapon's class decides its slot: melee goes to primary, ranged to ranged.
3. **The primary slot is what Rook swings.**
   - Wear lives on the item. Before any operation the swing system's durability is written back to the item, and after it whatever is now in the primary slot goes into Rook's hands.
   - Swapping weapons keeps each one's own wear. A weapon that breaks is removed from the inventory.
4. **Operations are sim commands** (`inventory/op`): move, quick, use, select (quickbar key) and bind. They apply in order inside the fixed step, so they're deterministic and replayable. The UI sends actions and never touches containers.
5. **The stash** (120 slots) can only be used within `stashReach` of home. It's shown but greyed out elsewhere. It doesn't exist in the sandbox (no home).
6. **Going down drops a bag** (GAME_PLAN A5) with the whole backpack and the weapon in hand; worn clothes stay on.
   - Walking over the bag gives everything back. The weapon he was holding goes back into his hands first; the rest goes into the backpack, as far as it fits, and anything left stays in the bag.
   - Several bags can lie around at once. This replaces B10's weapon-only backpack.
7. **The quickbar binds keys to items, not slots.**
   - A bound weapon is wielded from the backpack.
   - Other items announce `inventory/use`. Eating, drinking and healing arrive with survival (B16).
   - The HUD shows each binding with how many Rook carries.
8. **The screen** (Tab or I) uses the mockup 08 layout in the off-white "paper" menu style, with equipment, the backpack grid, the stash and item details. The game keeps running behind it.
   - **Mouse:** drag to move or swap, Shift-click to send to the other side, right-click or double-click to wear or wield.
   - **Keyboard:** arrows move (one tab stop per grid), Enter picks up and puts down, Shift+Enter sends across, U wears or wields, 1–5 binds to the quickbar. Esc closes.
9. **Starting kit is content** (`balance/inventory.json`): backpack items, worn clothes and the flashlight, the stash, and quickbar bindings. Content checks confirm the items exist, stacks fit, and wearables sit in distinct slots.

## Consequences
- **Proven by fuzz tests:**
  - 10,000 random container operations, including deliberately invalid ones and paired adds/removes, keep every item's total and every rule (stack limits, slot rules).
  - 4,000 random inventory commands, mixed with going down, wandering away from the stash and recovering bags, keep everything Rook owns, wherever it is.
- Scavenging (B14) calls `add` and leaves what doesn't fit on the ground. Crafting uses `room`, `count` and `remove`.
- Armour, speed and noise from worn gear (mockup 08's footer) come with crafting and progression. For now clothing has no stats.
