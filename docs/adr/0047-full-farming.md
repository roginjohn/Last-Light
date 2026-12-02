# ADR 0047: Full farming (B42)

- **Status:** Accepted (B42, 2026-12-02).

## Context
B42 (BUILD_PLAN §6, GAME_PLAN §11) grows B28's garden beds into a farm that can carry the late game. The plan lists:
- fields outside the walls;
- soil ★–★★★;
- compost;
- a sprinkler (power);
- the greenhouse's winter flag;
- a scarecrow and crows;
- trampling;
- all 8 crops;
- an oil press → biodiesel;
- flax → cloth;
- herbs → medicine;
- a seed store.

It delivers mockup-27 farming. Tests: growth with the weather; biodiesel works in vehicles.

Startup was 245.5 of 250 kB.

## Decision
1. **Plots.** Every structure of kind `bed` that `balance/farming.json` lists under `plots` grows crops, with its own number of spots and how it lives with the weather:
   - **garden bed:** 6 spots, as before;
   - **field plot:** 18 spots, `open` (crows come by day);
   - **greenhouse:** 6 spots, `cover`: no rain, no heat, no storms. It must be watered by hand or by a sprinkler. Seasons come post-launch; when they do, its `cover` is what lets it grow through winter.

   The old `bed`/`spots` balance fields became `plots`. A piece is still at most 2 m × 2 m, so a field plot is a dense 2 × 2 m plot of three rows of six.
2. **Soil:**
   - Each plot has ★1–★3 (saved; a new plot is ★1).
   - Compost (from the new **compost bin**) raises it a star: E on a planted plot, or an empty one with no seeds on hand.
   - Each star above the first gives +25% yield at harvest (`harvestOf`, pure).
3. **E at a plot:** harvest, then water (with a full can), then plant, then fertilize.
4. **The weather (B25's daily weather):**
   - **Rain** fills every plot not under cover.
   - **Heat** dries the open faster (×1.5) but not under glass.
   - **Storm** days (a new `storm` flag on the weather) flatten **tall** crops (corn, sunflowers, wheat) in the open by a stage, once a day.
   - Frost waits for seasons (post-launch).
5. **Crows:** each morning (the day phase starts), each planted open field may be hit: a seeded `chance` (60%), losing `take` (2) plants, never the last one.
   - A **scarecrow** (a new `farm` piece kind: walked over, no collider) within 8 m keeps them off.
   - So does Scout, if he's within 8 m.
6. **Trampling:** as in B28, zombies walking through a plot knock its crop back a stage. Fields (being open) are where it bites.
7. **Sprinklers:** a new power piece with role `load` (drawing 40 W, like a light without the light). It runs with the lights (night and dawn) while the grid has power. While it runs, every plot within 5 m stays full. Other modules read the grid through a small handle (`power/handle.ts`).
8. **Eight crops:**
   - lettuce, potatoes, corn and pumpkins (as before);
   - **herbs:** 5 days, low water; medicine;
   - **flax:** 6 days; cloth;
   - **sunflowers:** 7 days, tall; biodiesel;
   - **wheat:** 7 days, low water, tall; bread and bait.

   Seeds come from houses and shops (new loot entries), the trader (new offers), harvests and the new **seed store**, which saves seed from produce.
9. **Recipes:**
   - **Flax:** 3 flax → 2 cloth (by hand).
   - **Herbs:**
     - 2 herbs + 1 cloth → 2 bandages (by hand);
     - 6 herbs + 1 water → antibiotics (kitchen).
   - **Wheat:** 3 wheat + 1 water + 1 log → 2 bread (kitchen). Bread is also bait.
   - **Compost bin:**
     - 6 fiber → 1 compost;
     - 2 fish chunks + 2 lettuce → 1 compost;
     - 1 compost → 4 worms.
   - **Oil press:** 4 sunflower heads → 2 biodiesel.
   - **Seed store:** 2 of a crop → 3–4 seeds.
10. **Biodiesel** is its own item. Wherever fuel goes in, `also: ["biodiesel"]` is accepted like fuel: vehicles and boats (`vehicles.drive.also`) and generators (`power.also`).
11. **The greenhouse needs glass**, a new material from houses, shops and the trader.
12. **Startup stays small:**
    - The farm's seven piece models (field, greenhouse, compost bin, oil press, seed store, scarecrow, sprinkler) and their text load with the farming chunk. The base's renderer takes them through `addPieceModels` and draws a plain slab until then.
    - The card's lines are formatted by the farming feature, so the HUD card only gained two lines.
    - Startup is 246.5 kB (+1.0 kB, mostly the new content data).
13. **On screen:**
    - **The plot card (mockup 27):** the plot's name, crop and plants, growth, water, expected yield (with soil), its soil stars, and the weather's risk there ("Outside: crows by day, storms flatten tall crops", "A scarecrow keeps the crows off", "Under glass: no rain, heat or storms").
    - **New prompts:** "E · Fertilize".
    - **Feed lines:** compost, storms and crows.

## Consequences
- A farm now scales: fields give three times a bed's harvest, compost adds up to +50%, and sunflowers fuel the late game's vehicles and generator. In return, fields need guarding (scarecrow, Scout, the walls at night) and the greenhouse needs watering.
- **Tuning:** `balance/farming.json` (plots, soil, crows, sprinkler, crops).
- **Not built yet:**
  - **Seasons and frost.** The greenhouse's cover is ready for them.
  - **The farmer survivor raising soil.**
  - **Cotton, rapeseed and radish** (the plan's alternatives).
  - **Cooking oil** and the **pumpkin pile** as a horde lure.
  - **A crop almanac screen** (mockup 27's table). The card and the build menu cover it for now.
  - **A bigger greenhouse.**
