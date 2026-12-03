# ADR 0049: Weather that changes plans, and hazards (B44)

- **Status:** Accepted (B44, 2026-12-03).

## Context
B44 (BUILD_PLAN §6, GAME_PLAN §5, §7, §16) asks for:
- rain, fog, storm, heat and clear, each with its gameplay effects;
- a 5-day forecast;
- lightning that knocks out floodlights (and a lightning rod);
- fire spread;
- cold and heat;
- toxic zones and masks.

It delivers mockup 20 (the weather effects panel and the 5-day forecast). Tests: effect modifiers; fire spread bounded; forecast accuracy. Done when weather changes plans.

B25 already had the daily weather (seeded by world and day), fog's shorter zombie sight, heat's thirst, and B28/B33/B42's rain and storms.

## Decision
1. **Weather kinds gain two fields** (`balance/radio.json`):
   - `noise`: every noise's reach × this, through `NoiseBoard.scale`. Rain is 0.7 and storms 0.6, so rain covers your steps. The others are 1.
   - `wet`: rain and storms. Wet weather stops fire spreading, fills the rain tank and chills faster at night.

   Rain's zombie sight goes 0.85 → 0.75 (mockup 20's −25%).
2. **The forecast covers five days** (`weather.forecast: 5`). It's always `weatherOn(seed, day + i)`, the same function the morning uses, so it's exact. The Radio tab labels them Today, Day 11, Day 12…
3. **The Radio tab's weather card** lists today's effects (mockup 20), each coloured good or bad. Only the ones that apply are listed:
   - your noise and zombies' sight (±%);
   - thirst;
   - the rain tank (+1 every N in-game hours);
   - fire spread blocked;
   - wet warmth ×1.5;
   - a hot day's generator sparks;
   - storms' lightning.

   A note line says what the day means.
4. **A hazards module** (`sim/hazards`) loads after startup with its feature, like farming and fishing. Its balance is `balance/hazards.json`, optional, and late content.
   - **Lightning:** in a storm, every 15–45 s with a 60% chance, a strike picks a floodlight or a wooden piece at home.
     - A lightning rod (a new yard piece on the power tab, Electrics, scrap and wire) within 12 m takes it harmlessly.
     - Otherwise a floodlight is knocked out (to 0 HP: repair it as usual), or the wood catches fire.
   - **Fire** (`fire.ts`): a burning piece takes 2 HP a second for 45 s.
     - Each second it may catch one wooden piece within 2.2 m (8%).
     - Bounded three ways:
       - never more than 6 at once;
       - never spreading in wet weather;
       - a piece burns once per fire, so every fire ends.
     - E with water on hand (a water bottle, a full watering can) puts one out. The can comes back empty.
     - A running generator on a hot day may spark a fire in the nearest wood.
     - Standing in the flames hurts.
   - **Warmth** (`warmth.ts`, pure), from −1 to 1:
     - Nights and dusks away from home chill (×1.5 wet), and so does swimming.
     - Hot days away from home heat.
     - The field jacket halves the cold.
     - With nothing pulling, it eases back, quickly at home.
     - At either end it hurts.
   - **Toxic zones:** the St. Agnes quarantine and the Route 9 fuel spill build toxin, which hurts when full.
     - A worn **gas mask** (head slot; workbench) protects while it has a **filter**. Filters are made by hand or found in houses; each lasts 90 s inside, and a spent one is swapped for the next in the pack.
   - **The rain tank:** in wet weather the stash gains a water bottle every 60 s, up to 8.
   - Burning pieces, warmth, toxin and the filter are saved.
5. **On screen** (the hazards chunks):
   - flames on burning pieces with a flickering glow;
   - a pale green dome over each toxic zone;
   - the lightning bolt with a flash and a small camera shake;
   - the lightning rod's model (`addPieceModels`);
   - HUD chips under the vitals: Cold/Hot %, Toxin %, Filter s (ready text from the chunk, so the startup HUD only draws chips);
   - "E · Put out the fire";
   - feed lines for every hazard.
6. **Build pieces gain an optional `tab`**, and the walk-over kind `farm` is renamed `yard` (the rod is a yard piece on the power tab).
7. **Content checks:** an optional balance section needs no file; hazards' items and pieces must exist.

## Consequences
- Weather changes plans:
  - rain is the day to sneak and to farm, but don't stay out wet at night;
  - storms want a lightning rod by the floodlights and water by the wooden walls;
  - hot days want water and the generator off;
  - the clinic and the fuel spill want a mask and filters.
- Startup is 244.6 kB (+0.7: the HUD chips and the radio panel's fields). The hazards chunk is 9.2 kB raw (4.0 gzip).
- **Tuning:** `balance/hazards.json` and the weather kinds in `balance/radio.json`.
- **Not built yet:**
  - **Fog hordes creeping closer** (the director doesn't read the weather yet).
  - **A rain-tank piece** (the compound's tank is scenery: the stash fills directly).
  - **Fire on survivors' bunks spreading to them.**
  - **Your own sight in fog** (only the render's fog).
  - **Snow and winter.**
