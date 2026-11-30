# ADR 0038: The coast, the marsh, Flooded Lowtown, the islands and the Drowned (B33)

- **Status:** Accepted (B33, 2026-11-30)

## Context
B33 (BUILD_PLAN §6) builds the rest of Pinewood Hollow's water (GAME_PLAN §4.3):
- Gull Bay's coast, the lighthouse isle with Relay Mast 4, the offshore wrecks;
- the reed marsh, Flooded Lowtown and Mirror Lake's island;
- the Drowned, and storm waves.

It's done when every water area is reachable by its intended means, with tests on the depth map and on the Drowned.

Boats come in B34–B37. Until then, "boat only" places are reached by swimming, which is slow, drains stamina and leaves Rook unarmed.

## Decision
1. **Water regions** (`water.regions` in the map):
   - A region is an outline (a polygon) with a surface level. The ground inside is carved below it, deepening from the shore over `shelf` metres to `depth`.
   - Islands are dry holes, their banks sloping up from the water.
   - Its `kind` (sea, marsh or flood) tells fish, the Drowned and the map apart. Its `access` (wade, swim or boat) is how a player is meant to reach it, and the world tests hold the map to it.
   - Lakes can have round islands too.
   - The depth query, carving, the water renderer and the sim all work on regions the same way as on lakes and rivers, so wading, swimming and zombies staying out of deep water behave as before.
2. **The places:**
   - **Gull Bay** is the sea along the east edge (column 11), with a sandy shore in column 10. It runs on past the map's edge: it doesn't fade out there, and the backdrop past that edge is open water.
   - **The lighthouse isle** has the lighthouse and Relay Mast 4. It's a hand-placed tile.
   - **The wrecks:** a beached hull and shipping containers in the shallows. Two can be pried open (new: shipping-container loot).
   - **The reed marsh** (south-west) is wading-deep throughout, thick with reeds.
   - **Flooded Lowtown** (south) is houses, a shop and cars in swim-deep water. The houses are searched by swimming in.
   - **Mirror Lake's island** holds a cache.
   - Kit props can be `wet` (kept only where there's water) and scatter can be `wet` (reeds grow only in water).
   - New models: lighthouse, wreck, shipping container, reeds.
3. **The Drowned** (a new zombie, `behavior: drowned`, a waterlogged grey-blue look):
   - They lurk where the sea, marsh or flood water is wading-deep: 3 per tile past home's ring, placed when Rook comes near, like the day roamers.
   - They're 1.5× as fast in water and 0.55× on land, and unlike other zombies they follow into deep water.
   - Their sight is short (9 m), so a careful wader can slip past.
4. **Storms:**
   - A new weather kind, roughly one day in thirteen: rain, haze, and waves ×2.4. The sea already runs 2.5× rougher than a lake.
   - Storms are dangerous for small boats (GAME_PLAN §4.3), so storm effects on boats come with the boats.
5. **New fish:** catfish (marsh, flood), mackerel and flounder (the bay).
6. **The startup lever (ADR 0028's idea, done here):**
   - The world's prop builders (houses, places, the coast) and its tile builder now load beside the startup bundle. Boot loads them with the maps and hands `worldColliders` to the game; the worker fallback loads the builder only if it's needed.
   - The world-map code's tile helper had been pulling the whole content-schema library into startup since B31. It's moved to a file the game already loads.
   - **Startup JS fell from 249.0 to 243.9 kB** with B33 in.
   - The large sea gets a coarser depth texture and at most 96 × 96 cells of waves.

## Consequences
- **Every water area reaches as intended**, from home (`tests/scenarios/coast.test.ts`):
  - the marsh on foot;
  - Lowtown's and the bay's deep water and both islands only by swimming (later, a boat), never on foot;
  - every place to search, including the wet ones.
- **Boats (B34–B37)** replace swimming as the intended way out to the isle, the wrecks and Lowtown. The `access` values are already set for them.
- **The Drowned** lurk around the bay's shallows, the marsh and Lowtown, so wet loot is now dangerous. Their numbers want playtesting.
