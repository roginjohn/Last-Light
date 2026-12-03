# ADR 0051: Rekindle the Grid (B46)

- **Status:** Accepted (B46, 2026-12-03).

## Context
B46 (BUILD_PLAN §6, GAME_PLAN §15.1) is the first of the game's two unique features. It asks for:
- the substations and the lines between them as a graph, and repairing them;
- powered zones: streetlights, pumps, freezers, fences, charging;
- outages as radio events;
- a night-map overlay and emissive far-light rendering.

It delivers mockup 29 (lit corridors). Tests: graph connectivity, and pump fuel only when powered. Done when the night map visibly lights up. GAME_PLAN §15.1's trade-off: powered zones hum and glow, and they draw zombies.

The map already had three substations (B31's transformer yards north, east and west of town) and lamp posts along the streets. Startup is tight (245.6 of 250 kB), so the grid loads after it, like the roster and hazards.

## Decision
1. **The grid is a graph** (`balance/grid.json`, optional late content; `sim/grid/graph.ts`):
   - **Nodes** are three substations (the north one is the source, fed from outside the map) and six zones: Pinewood Street (home's zone), Millbrook, Route 9, St. Agnes, Hale Farm and the campground. A zone is a rectangle of the map.
   - **Edges** are eight lines, each down at one fault: a snapped pole Rook must repair.
   - **Power** runs from repaired source substations along repaired lines. Zones pass it on (Route 9 is fed through Pinewood Street). A broken substation stops it.
   - `poweredNodes` is a pure function, used by the sim and the tests.
2. **Repairs** (`sim/grid`): Rook holds E at a broken substation or a downed line's fault, with the parts:
   - a substation: 2 electronics, 3 wire, 2 scrap metal; 6 s; loud (30 m);
   - a line: 2 wire; 4 s; loud (20 m).

   The prompt says what's missing. Wall repair and searching take E first where they overlap.
3. **A lit zone gives:**
   - **Streetlights at dusk and night.** Every lamp post in the zone shines. Hale Farm and the campground have no streetlights, so they get yard lights placed in the balance (`lights`). A zombie within 7 m of a lit lamp is seen and slowed to 80% (a perception ground field, like barbed wire's).
   - **Services**, at points Rook holds E:
     - the Route 9 tank pump: 2 fuel a hold, 6 a day;
     - freezers at Route 9 and Millbrook: frozen dinners (a new food item);
     - chargers at Millbrook and Pinewood Street: batteries.

     A service gives nothing while its zone is dark (the prompt says so). It runs dry for the day and refills each dawn while lit.
   - **Charging:** the flashlight in the tool slot charges while Rook is in a lit zone.
   - **Electric fences:** a claimed outpost in a lit zone shocks a zombie striking its walls (8 damage and a stagger).
   - **Power for home:** home's zone lit gives each base power network 400 W.
   - **The trade-off:** day roamers in a lit zone's tile × 1.5.
4. **Outages on the radio.** The morning after a stormy day, a repaired line may come down (50%). From night 8 on, Brutes may wreck a repaired substation (15%). Either is a new radio event, `outage`, which names the line or substation. Both are seeded by the run's seed and the day: the radio's morning roll and the grid's dawn share one memoized result, so the two always agree. What's down must be repaired again.
5. **Saved:** repaired substations and lines, each service's stock, and the last morning settled.
6. **Startup hooks only** (`sim/grid/hook.ts`, `gridOf`):
   - base power asks `feedAt`;
   - day roamers ask `drawAt`;
   - the radio asks `outage(day)`;
   - the map asks `map()` and `version()`.

   Everything else loads in the grid chunk.
7. **On screen** (the grid's render chunk, `render/features/grid.ts`):
   - **far lights:** every lit lamp head as an additive, unfogged point, so lit corridors read from afar;
   - a warm pool on the ground under each lamp, and real point lights on the nearest one to three to Rook (by quality tier; none until a zone is first lit, so lighting never recompiles at nightfall);
   - a blue hum over each repaired substation, sparks at broken ones and at downed lines (a snapped-pole model);
   - the tank pump, freezer and charger models, each with a status lamp (green when lit, red when dark);
   - poles for the yard lights;
   - prompts with hold progress, and feed lines.
8. **The night map** (`ui/map/gridOverlay.ts`). The map draw takes an overlay (`setMapOverlay`) that the grid chunk registers, so startup only carries the hook.
   - At dusk and night the map darkens, lit zones glow warm, and every lit streetlight is a bright dot.
   - Live lines are drawn in light. Lit zones and live lines show even over unexplored tiles: you can see the lights from far off.
   - Day or night, substations and lines show on seen tiles. A substation is yellow with a bolt once repaired, red with a cross while broken. A line is grey while dead, red and dashed while down.
9. **Content checks:**
   - ids unique; lines join known nodes;
   - one home zone and at least one source;
   - every node can be reached from a source;
   - services sit in known zones and give real items; repair parts exist; yard lights stand in their zone.

## Consequences
- The night map visibly lights up (an e2e test counts the glowing pixels). Lit corridors are safer to cross at night (zombies seen and slowed) but busier by day.
- Fuel, food and batteries have a steady source once the grid is up. Outages make it upkeep, not a one-off.
- Startup is 246.0 kB (+0.4: the hook, its four callers and the map overlay hook).
- **Tuning:** `balance/grid.json`.
- **Not built yet:**
  - The grid's hum as a sound (B29's audio has no cue for it yet).
  - Brutes physically walking to a substation: the outage is rolled at dawn, not fought.
  - Hordes drawn to lit zones at night (B47, Horde Tides).
