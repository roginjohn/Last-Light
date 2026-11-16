# ADR 0033: Farming v1

- **Status:** Accepted (B28, 2026-11-16)

## Context
B28 is farming (BUILD_PLAN §6, GAME_PLAN §11, mockup 27), the third food source:
- garden beds and seeds;
- plant, water and harvest;
- growth stages, drawn instanced;
- 4 starter crops;
- rain watering the beds.

It's done when **a bed sustains part of your food**.

The decisions below are the defaults recommended before the batch and approved with "Go B28". They include raising the startup budget to 250 kB. Fields outside the walls, soil, compost, sprinklers, the greenhouse, crows and the other four crops are B42.

## Decision
1. **Garden beds** are a new kind of base piece (`kind: "bed"`):
   - 2 × 1 m on the build grid, in build mode's **Food & water** tab (no longer "coming later");
   - placed within the home radius (14 m);
   - cost 4 planks and 2 fiber;
   - unlocked by a new, cheap **Farming** tech node (4 fiber and 2 planks, after Basic tools).
   - Like traps, beds lie on the ground: nobody is blocked by them and zombies don't attack them.
   - A bed holds **one crop, up to 6 plants** (one seed each), and starts watered.
   - Demolishing or losing a bed loses its crop.
2. **The crops** (`balance/farming.json`):

   | Crop | Days | Water | A plant gives | Seeds back | Food per bed per day |
   | --- | --- | --- | --- | --- | --- |
   | Lettuce | 2 | High (×1.4) | 1 lettuce (food 12) | 1 | 36 |
   | Potatoes | 4 | Low (×0.7) | 2 potatoes (food 12) | 1 | 36 |
   | Corn | 6 | Medium | 2 corn (food 20) | 1 | 40 |
   | Pumpkins | 8 | Medium | 1 pumpkin (food 48) | 1 | 36 |

   One full day and night is 13.5 minutes, so lettuce takes about 27 minutes of play and pumpkins about 1 h 50.
   - Rook eats about 60 food a day at rest and up to about 95 when active, so **one bed gives roughly 40–60% of it.** That's "part of your food" (tested), and it never replaces scavenging.
   - **The kitchen** adds a baked potato (26 food) and vegetable stew (potato, corn and water → 55 food, 20 water).
   - **Corn** is also fishing bait.
3. **Growth and water** (`sim/farming/grow.ts`, pure):
   - A planted crop grows `dt / (days × cycle)` while its bed has water.
   - There are **four visible stages**: sprout, young, grown, ready.
   - Each bed has a 0–100% water bar. A full bar lasts about a day for a medium crop. Thirsty crops drain it faster, thrifty ones slower, and **heat** 1.5× faster.
   - **A dry bed stops growing** until watered; it doesn't die. **A ready crop waits; nothing rots.** Spoilage and frost come later.
   - Growth only happens while the game runs. The game doesn't simulate while closed, matching the clock.
4. **Watering:**
   - **Rain** is a fourth daily weather (weight 2, after clear 5, fog 2 and heat 2). It's in the radio's forecast, and it keeps every bed full all day. The feed says "Rain watered the garden" once.
     - Zombies see 15% less far in rain, and the fog closes in a little.
     - The rain falls around the camera on Medium and High only.
   - **The watering can** is crafted by hand (3 scrap and 4 nails, Farming tech). E within 2.5 m of water at least 0.3 m deep (the lake, the river, a ford) fills it. E at a thirsty bed waters it, and the can comes back empty: **one fill waters one bed.**
   - An empty and a full can are two items, so the inventory, saves and weight need nothing new.
5. **Seeds:**
   - a **starter packet** in the stash (6 seed potatoes and 6 lettuce seeds), so day 1 can plant;
   - **houses** (lettuce, potatoes, pumpkins) and **shops** (corn, lettuce);
   - the radio's **food crate** (corn, pumpkins);
   - **harvests**, which give one seed back per plant, so a garden keeps itself going.
   - Seeds are used from the backpack, then from the stash anywhere at home (the build area).
6. **E at a bed** (press, not hold):
   - harvest when it's ready;
   - water when it's thirsty and the can is full;
   - plant on an empty bed with seeds on hand.

   With nothing to do, E stays free. Farming claims E (`base.claim`), so scavenging and fishing yield to it. Filling the can also takes E at the water, which means Rook fills an empty can before he can cast.
   - **The seed picker** is on the bed card: tap a seed to choose it (`farming/choose`, a command, so replays stay deterministic). The chosen crop is planted if its seeds are on hand, otherwise the first that is.
7. **Breaches:** a zombie walking through a planted bed **knocks its crop back one stage**, never destroying it, at most once per 8 s per bed. Rook never tramples. Zombies don't go after beds.
8. **On screen:**
   - **The bed model:** a plank frame with soil.
   - **The crops:** one instanced mesh per crop (6 plants per bed in two rows), scaled by stage, green until ripe, yellowing when dry. That's at most 4 draw calls for any number of beds. The crop meshes are tiny (cones, spheres and icosahedra), well inside the Low tier's triangle budget.
   - **The prompts:** "E · Plant potatoes / 6 seeds", "E · Water / Bed 30% watered", "E · Harvest corn / ~12 corn · 6 seeds" and "E · Fill can". On touch they show on the context button.
   - **The bed card** (mockup 27, compact): the crop, its status (growing day n of m, ready, dry), growth and water bars, the expected harvest, and on an empty bed the seed picker (44 pt buttons). It's in the right-hand column on desktop and at the top centre on phones, clear of the touch controls. There the floating prompt hides, because the context button shows the action.
   - **The feed** reports planting, harvests, watering, filling, ready crops, dry beds (once per 30 s), trampling and rain.
9. **Saves:** a `farming` part holds each bed's crop, plants, growth and water, and the chosen seed. Old saves load with no beds; no migration is needed.
10. **Debug:** `__lastLight.farmKit()` gives a can and 6 seeds of every crop; `farmGrow(days)` grows every planted bed. Debug values: `farming.beds`, `.bed`, `.can`, `.rain`.
11. **Budget:** **startup is raised to 250 kB** (your call): farming's sim, saves, prompts and bed card are needed before play. The crops and rain load in their own chunk. Touch controls loaded only on touch devices (ADR 0028) stays the next lever.

## Consequences
- **Startup JS is 242.5 of 250 kB; all JS is 289.1 of 300 kB.** B29's audio will need a decision on the all-JS budget (Howler and the sound pack's loader).
- Nights can now cost crops, a little. The director doesn't target gardens yet.
- Farming XP isn't given yet; G2 tuning can add it.
- The four other crops (herbs, flax, sunflowers, wheat), fields outside the walls, soil quality, compost, the sprinkler, the greenhouse, crows and the scarecrow come in B42.
