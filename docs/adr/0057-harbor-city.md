# ADR 0057: Harbor City, the second map (B52)

- **Status:** Accepted (B52, 2026-12-04).

## Context
B52 (BUILD_PLAN §6, GAME_PLAN §17) is map 2, the first batch of Milestone M6. It asks for:
- city tile kits;
- verticality: rooftop bases, interiors, ziplines (§4.4);
- smoke and fire, and the Screamer as the map's signature;
- a map rule module;
- account-wide carry-over (§10 layer 5: "Skills, known blueprints and cosmetics carry to new maps. Bases and loot stay with their map").

Tests: all tiles validate; the carry-over rules. Done when the Harbor City campaign is finishable.

§17 sets the recipe for a new map: "a tile kit, one rule module, one zombie variant, an objective layout, and a lighting and fog preset."

Until now there was one map. Pinewood's places lived in the base balance: the safehouse, Scout's spot, outposts, the grid, drop sites, launches, toxic zones, tides, story sites, the shipyard. The world was flat: every body stood on the terrain.

## Decision
1. **A map is content plus an overlay** (`content/overlays/<map>.json`, the map's rule module).
   - An overlay names its map and, per balance section, the top-level keys that differ. Those keys replace the base section's; the rest stays.
   - `null` turns an optional section off on that map. A feature without its section stays out, as before.
   - The build validates every overlay merged over the base as a whole balance, with the same cross-checks: the map exists, its night and site exist, `world.map` names its own map, and only optional sections are turned off.
   - `overlaid(content, id)` is pure (tests play Harbor with it). `applyMap(id)` puts the played map's balance in place at boot.
   - Pinewood is the base: it has no overlay, and nothing in it changed.
2. **Choosing a map** (`app/mapChoice.ts`).
   - New game and the Save page list each map, with its name and blurb (now in the map file).
   - The choice is remembered (`last-light:map`); `?map=` overrides it for a page.
   - Each map has its own save slot. Pinewood keeps `slot-1`, so existing saves carry on; Harbor is `harbor-1`.
   - The index of each map's last saved day feeds the menus.
3. **Account-wide carry-over** (`save/account.ts`, `last-light:account`).
   - Perks, known blueprints and cosmetics are merged in on every save. A new game on any map starts with them.
   - The account is a union that never shrinks. An unknown id is dropped on the way in.
   - Level, XP, skill points, the base, the backpack and the world stay with their game. A fresh game starts at level 1 with what the account knows.
   - No cosmetics are earned yet; B53's challenges and journal sets will add them.
4. **Verticality: decks** (`world/decks.ts`; `MapSchema.decks`). A deck is an axis-aligned raised plateau: a block's roof, a parking garage's top, or an upper floor with a roof over it.
   - **Standing:** `map.standAt` is the pier, else the deck top, else the terrain, so every body (Rook, Scout, zombies, survivors) stands on it. `map.propAt` lifts props onto a deck.
   - **Edges:** a deck's edge walls are its building's walls from below and a 0.9 m parapet from above. They open only at the heads of its stairs. A stair rises from the ground to the top over its length, between railings.
   - Nav, building and collision stay on the ground plane. A deck is reached only by its stairs, so the dead path up them like anyone else.
   - **Low boxes:** a collision box can have a `top`. A shot or a throw from an eye above it (1.4 m over the feet) passes over, so Rook can fire down off a roof. Sight lines and melee stay walled.
   - **Content checks:** decks have unique ids, lie on the map and have at least one stair; a stair fits its side, is no steeper than 45° and doesn't overlap another; decks keep 0.5 m apart.
   - **On screen** (`render/world/decks.ts`): the block with facade bands, the top slab, parapets and stairs; a floor deck's loft roof cuts away like a house's when Rook is under it.
   - **The camera** now follows Rook's height, so it rises onto a roof with him.
5. **Ziplines** (`sim/ziplines`, `features/ziplines.ts`; lazy; `MapSchema.ziplines`).
   - One way, from a roof to the street. Hold E within 1.6 m of the top for 0.3 s and Rook rides at 11 m/s, hanging 2.2 m under a cable 2.6 m above each end.
   - He can't be hurt on the way. E is the ride's while he rides, so nothing below is searched in passing.
   - He lets go at the foot; the feed says "Down the line".
   - **Content checks:** a line starts on a deck, drops at least 2 m, is 8–120 m long and lies on the map.
6. **Harbor City** (`content/maps/harbor.json`, generated once from a script, then hand-checked): 8 × 8 tiles of 48 m.
   - **Streets:** three avenues and three cross streets on a grid, the docks in column 7 and the harbor's sea beyond the quay.
   - **Kits:** downtown blocks, avenue and cross-street sides, crossings, Founders Park, the docks, Quay Road, the harbor and the home yard.
   - **Paved ground:** kits can set `ground: 'paved'` for concrete tones instead of grass.
   - **78 decks.** Each downtown block has a roof of 6–10 m and a lower roof or upper floor; each avenue side has a building; each dock tile has a warehouse.
   - **Home** is the Ferry Street garage's top deck, 4.5 m up, with two stairs. The base, the safehouse, the walls and the rain tank are up there. Zombies spawn on the four streets around it and come up the stairs.
   - **Four relay masts**, each on a rooftop: two downtown, two on dock warehouses. The campaign needs all four.
   - **Six ziplines:** one off home, one off each mast roof, one off the tallest downtown roof. Each was picked as the longest clear run to a road: the rider never passes through another roof, stair or tall prop.
   - Marina and ferry piers, with the two boat launches keeping the ids the motorboat and trawler expect.
7. **Harbor's overlay:**
   - its night (`harbor-night`), base (`harbor-home`) and street site (`harbor-street`: the wrench, fire axe and pickaxe, trees and rocks near home);
   - the safehouse on the garage deck, Scout's spot, four outposts, drop sites on its streets;
   - the grid: two substations and three zones, with home lit from the market;
   - vehicles: four donors and the marina and ferry launches;
   - a chemical yard on the docks (toxic).

   **Smoke and fire:**
   - **Smoke weather** (`smoke: true`): sight 0.6, haze 0.9 in a brown tint, with its own radio note and forecast line.
   - **Street fires** (`hazards.fire.blazes`, optional, `[]` on Pinewood): fixed fires that never go out. Standing in one hurts like a burning wall; each is drawn as a flickering ring of flames with a glow.

   **The Screamer as signature:**
   - the director's roster brings Screamers from night 3 (not 6) at 12% (not 5%);
   - danger rings can carry a `screamers` share of day roamers (10–20% past home's ring).

   Tides, story sites and the shipyard are off (`null`).
8. **Pinewood-only assumptions removed:**
   - the scatter's clearings are taken from the played map's base and site only;
   - tests that walked every street site now walk the played one.

## Consequences
- A third map is a map file, its base, night and site, and an overlay. A section can be turned off, so a map without water or tides costs nothing.
- Decks give height without a 3D collision world. The cost is that a deck is a plateau: nothing walks under a roof, and interiors stay single-storey (a floor deck's loft is cut away rather than entered).
- Ziplines are one way by design. A way up is always stairs.
- Pinewood plays exactly as before. Its content, balance and slot are untouched; the only shared changes are optional fields that default off, and the camera following height (Pinewood's terrain rolls 0.5 m at most).
- **Budgets after B52:**
  - startup 252.4 of 262 kB;
  - all JS 455.1 of 520 kB;
  - the largest lazy chunk 8.7 of 12 kB;
  - the tile worker 60.2 of 72 kB.
