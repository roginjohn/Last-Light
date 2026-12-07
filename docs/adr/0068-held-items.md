# ADR 0068: One hand slot shows what the simulation says Rook holds (held items, B63)

- **Status:** Accepted (B63 · Held items, 2026-12-07).

## Context
In 1.0, what Rook held and what the quickbar picked could disagree:
- **The crowbar was always in his hand.** It was part of his model, merged into his rig. It showed with an empty quickbar, a bat picked, or a watering can picked.
- **Ranged weapons and rods were separate swap-ins.** The arsenal and fishing code each hid the crowbar and hung their own model on his hand, and each had its own idea of when.
- **Most melee weapons and tools had no model at all.** A bat, a machete or a pickaxe hit as itself but looked like the crowbar.

The 1.1 roadmap needs the hands right before the batches built on them: heavy two-handed swings (B69), companions who carry tools (B68) and the intro (B65).

## Decision
**Rule: the simulation decides what each hand holds; the render shows exactly that and nothing else.**

1. **One selector, `heldItem()`** (`sim/player/held.ts`). Systems claim the hand with a priority: fishing 110, riding 100, a swing 90, searching 70, the inventory's pick 10, the melee weapon 0. The highest claim wins. The off hand has one claim, the flashlight while it's on. The result is `{ item, grip, off }`, read by the render each frame; it isn't saved, because it follows from the inventory and the systems' own state.
2. **Grips in content.** An item's `grip` (blunt, blade, heavy, pistol, long, bow, throw, rod, carry, light) says how it sits in the hand. Weapons default by class; a tool that Rook holds while he uses it sets one. The validator fails a tool without a grip, a weapon with a non-weapon grip, and a `light` grip on anything but a worn light with a charge. A unit test fails any wieldable item without a model.
3. **One hand slot** (`render/features/handSlot.ts`). It replaces the fixed crowbar and the separate ranged and rod swap-ins. A change lowers the hand over 0.12 s, swaps the model at the bottom and raises it over 0.18 s. The pose follows `lowered`, so the swap reads as a motion, not a pop. No allocation per frame.
4. **Models are lazy and cached.** The crowbar stays in startup, merged into the rig, so the first frame looks as it did. Every other model is built from a chunk that loads after startup (`assets/builders/held.ts`), the first time it's needed, and then kept. Until the chunk is in, the hand waits at the bottom of the swap. Each model is under 150 triangles. The ranged weapons reuse their B50 models; the rod's tip, where the line starts, is stored on the model.
5. **Carry poses stay one-handed.** Every melee weapon and tool is carried in the right hand idle, walking and running. Two hands only for pistol aim, bow draw and B69's heavy swings. 1.0 had no two-handed carry, and B63 adds none.
6. **Use clips.** Searching plays the pry clip while the search makes progress. Eating, drinking and bandaging get upper-body clips, chosen by the item's category and played on `survival/used`.
7. **A weapon that breaks snaps in two.** Two clones of the model, split by part height or halved, fall, spin, rest and fade (`render/features/weaponSnap.ts`).

**Size.** The held models and the hand code add nothing to startup. To keep startup unchanged, the late-game piece models (garage lift, dock slip, radio bench, bunk, smoker, garden bed, supply crate, the power pieces) moved from startup into their features' chunks, registered with `addPieceModels`. A piece shows as a slab for the moment before its model loads. Startup fell by 0.34 kB.

## Consequences
- The quickbar and his hands can't disagree: both read the same inventory, and nothing else hangs models on his hand.
- A new wieldable item needs a grip and a model, or the checks fail.
- A held model other than the crowbar is drawn on its own: one more draw call while it's in his hand, and one for the flashlight while it's on.
- Later batches add claims rather than models on the hand: B65's intro, B68's companions, B69's heavy swings.
- **Limit:** the first time an item is held, its model is built in that frame (well under a millisecond for 150 triangles). On a very slow device the first swap of each item can run a frame late.
