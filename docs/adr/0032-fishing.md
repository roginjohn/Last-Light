# ADR 0032: Fishing v1

- **Status:** Accepted (B27, 2026-11-16)

## Context
B27 is fishing (BUILD_PLAN §6, GAME_PLAN §12 and D8, mockup 28):
- a rod and bait;
- a tension-bar minigame, with quick fishing as an option;
- river and lake species;
- a smoker for the catch.

Water came in B26 (ADR 0031). Its depth query says where a line can go.

The decisions below are the defaults recommended before the batch and approved with "Go B27":
- bait is optional;
- raw fish is poor food;
- quick fishing is off by default and costs a quarter of the catch;
- you can fish from any shore, plus a dock;
- the fish log goes on the Character page;
- E (or the context button) casts and hooks, and holding it reels.

This batch also raised the all-JS budget to 300 kB.

## Decision
1. **The rod and bait** (content):
   - **Improvised rod:** made by hand from 2 planks, 2 wire and 1 cloth. It's a tool (`tool: "rod"`), and it works from anywhere in the bag.
   - **Bait** is optional and speeds bites up (×1.6). It also unlocks rare catches. One bait is used per fish hooked. There are two kinds:
     - **worms**, dug from **wet ground** (5 mud patches near the water, a 1.5 s hold, 1–3 worms, 2 digs, restocking);
     - **fish chunks**, cut by hand from a raw fish (1 → 3).
2. **Where:** Rook can fish from any spot that isn't swim-deep, with water at least 1 m deep within 8 m. The bobber goes to the nearest such water, preferring the way he faces.
   - **The Mirror Lake pier** (`maps/pinewood.json` `water.piers`) is an 8.5 m plank deck on posts. Standing on it counts as dry (`depthAt` is 0 there; bodies stand on its deck), and it gives a ×1.25 bite bonus.
   - Fish shadows mark the better spots: they circle in the lake's deep middle and hold in the river's deep channel.
3. **The line's states** (`sim/fishing`): idle → cast (0.8 s) → wait → bite → fight → idle.
   - **Wait:** 5–14 s, divided by the bonuses: bait ×1.6, dawn or dusk ×1.3, over 1.8 m or deeper ×1.2, the pier ×1.25.
   - **Bite:** a 1.4 s window to press E. Miss it and the fish is gone.
   - **What bit** is rolled at the hook, from the water the bobber is in:

     | Catch | Water | Weight | Kg | Notes |
     | --- | --- | --- | --- | --- |
     | Perch | lake, river | 5 | 0.2–0.6 | easy, steady |
     | Trout | river | 4 | 0.6–1.8 | darts often |
     | Carp | lake | 3 | 1.5–4 | pulls hard |
     | Golden carp | lake | 0.6 | 2.5–5 | rare: its own item, worth 90 food |

   - **Junk** comes up 8% of the time: a **tackle box** (worms, wire, nails), or, rarely, a **sealed case** holding one of the three blueprints.
   - **Rare catches** (the golden carp and the sealed case) come only at dawn or dusk, with bait, and never with quick fishing.
   - **Interruptions:** moving, swinging or dodging, being hurt, or a zombie within 7 m brings the line in. With a zombie that close he won't cast at all.
   - **Priority:** scavenging, repairs and crates take E first.
   - While fishing, Rook stands still, facing the bobber.
4. **The tension bar** (`sim/fishing/line.ts`, pure, tested on its own; mockup 28). Holding reels, which raises the tension; letting go eases it.
   - The fish pulls steadily (its `pull`). Now and then it **darts**: for 0.35 s the line runs out and the tension climbs whatever Rook does. It won't dart again until the tension is back at the middle.
   - **Inside the sweet spot** (green, centred at 55%, narrower for bigger fish) the fish comes in. It takes the species' `time` in seconds.
   - **Below the sweet spot** for 1.6 s, the fish slips off. **At the top**, the line snaps.
   - A steady hand lands every species: the tests run a simple "reel below the middle" player against each.
   - Junk doesn't fight: it comes in steadily while reeling.
5. **Quick fishing** is a setting, off by default. Holding reels the fish in 1.3× more slowly, and nothing can go wrong. The catch is 75% of the fish (at least one), with no rare catches and no junk.
   - The setting reaches the sim as a command (`fishing/rules`), like infection, so replays stay deterministic.
   - After the first lost fish, the feed suggests it once.
6. **The catch:** raw fish by weight, one per 1.2 kg (at least one). The golden carp is its own item. It goes to the backpack, and whatever doesn't fit is dropped at his feet.
   - **Food:**

     | Food | Food | Water | How it's made |
     | --- | --- | --- | --- |
     | Raw fish | 20 | | caught |
     | Smoked fish | 55 | | 2 raw fish + 1 logs → 2, at the **smoker** (20 s) |
     | Fish stew | 60 | 15 | at the kitchen |

   - The **smoker** is a new station (stone 6, planks 3, scrap 2; Basic tools).
   - Nothing spoils yet.
7. **The fish log:** a count and the heaviest catch per species or junk kind. It's saved (`fishing` save part) and shown on the pause menu's Character page ("3 of 6 found").
8. **On screen:**
   - The rod is in Rook's hand while he fishes (the weapon is hidden). The line runs from the rod's tip and sags, tightening as a fish pulls.
   - A red and white bobber bobs, dips on a bite and jerks in a fight. Rings spread where it lands and on a bite.
   - Prompts: "E · Fish" (with the bait count), "Hook!", "Reel". On touch they show on the context button.
   - The **fishing panel** (above the quickbar) shows "Waiting for a bite…", then "Bite!", then the tension bar (slack, sweet spot, too tight) with progress, then the catch for 3 s.
   - Feed lines for catches and interruptions.
   - Debug values: `fishing.state`, `.caught`, `.bait`, `.tension`, `.log`; `__lastLight.fishKit()` gives a rod and worms, and `fishHook()` hooks a bite on the next tick (the browser test uses it: on a loaded single-core runner the 1.4 s window can pass in a few frames).
9. **Bundle:** the fishing visuals load in their own chunk. The startup bundle stays under its 240 kB budget thanks to ADR 0028's first lever, now applied: **item, structure and tech descriptions** are served apart (`virtual:content-text`, read through `content/text.ts`). Only the menus that show them import it; in `CONTENT`, their `description` is empty.

## Consequences
- **Startup JS is 238.7 of 240 kB**; the description split saved about 1.5 kB. **All JS is 283.8 of the raised 300 kB.** The next startup lever is touch controls on touch devices only (ADR 0028).
- No spoilage yet: fresh fish keeps forever until spoilage comes with the survival depth pass.
- No real fishing animation: Rook holds his idle pose with the rod out. A cast and reel clip comes with the B30 polish.
- Bottles with notes (lore) are deferred to the lore batch.
- Fishing comes back in B43: boats on open water, more species, lures, trophy fish.
