# ADR 0036: Pinewood Hollow, the full map (B31)

- **Status:** Accepted (B31, 2026-11-22)

## Context
B31 opens Milestone M4 (world and travel). The plan (BUILD_PLAN §6) calls for:
- the whole first map: 12 × 12 tiles of 48 m, 576 m across (GAME_PLAN §4.1);
- every tile kit: town, farmland, forest, highway, gas stop, clinic, quarry, campground, mast sites and substations;
- danger rings, landmarks and a dev map editor.

It's done when no tile is unreachable or broken. The tests: every tile validates, plus a full-map streaming soak.

Before B31 the map was 9 hand-dressed tiles. Five systems assumed a map that small:
- every tile's props were listed by hand;
- the sim built every prop's model at boot just to read its colliders;
- the nav grid was a fixed 192 m square;
- the street's search spots were the only ones;
- the map shipped in the startup bundle.

## Decision
1. **The layout and kit templates** (`maps/pinewood.json`):
   - The map is a 12-row `layout` of characters with a `legend` (character → kit). Layout tiles are named `<kit>-<col>-<row>`.
   - The 9 hand-made tiles keep their ids, props and world positions. They now sit at columns and rows 4–6, so every save, site and test coordinate still holds.
   - A kit carries **template props** in tile-local metres. Each has a `chance`, rolled per tile so tiles of a kit differ, and can carry a `loot` spot (a lootable kind at an offset in the prop's own frame).
   - **A template prop that would land on a road, in water, in a clearing or on a hand-placed prop is left out of that tile.** So one kit fits tiles with or without a road through them.
   - Every copy of a template prop is built from the same seed, so tiles share models and colliders.
2. **Thirteen new kits:** meadow, town (Millbrook), town centre, gas stop, highway (Route 9), clinic (St. Agnes), farm (Hale Farm), farmland, quarry, campground (Mirror Lake), mast site and substation.
   - **New models** (`assets/builders/places.ts`): gas-stop canopy and sign, clinic, barn, hay bale, tent, picnic table, fire pit, relay mast, transformer and water tower.
   - **New search spots:** medicine cabinets, tool lockers, a fuel pump and campsites, each with its own loot table.
   - All built from existing items.
3. **Roads and water:**
   - The main road runs from Millbrook in the west to Route 9 in the east.
   - Route 9 runs the whole map north to south and crosses the river on a **bridge**: a 9 m-wide pier deck.
   - The side road reaches the farms, and a farm lane goes west to the clinic.
   - Millbrook has a high street.
   - **The Alder River now crosses the whole map**, splitting north from south, with six fords.
   - Zombies can't cross it except at the fords and the bridge.
   - The coast, the marsh, Flooded Lowtown, the islands and the second (broken) bridge are B33's.
4. **Danger rings** (`danger`), by distance from home:
   - Each ring sets a loot amount (×1 → ×1.8) and roamers per tile (0 → 7, with a growing share of runners).
   - **Loot:** search spots outside the near-home circle use their ring's amount.
   - **Day roamers** (`sim/zombies/roamers.ts`): by day, when Rook comes within a tile of a tile, it gets its ring's walkers and runners once that day. They're seeded by map, tile and day, so a replay is the same. They appear out of sight on open ground. Roamers more than 120 m behind him are let go, and at most 48 are about at once.
   - The home ring (130 m) has none, so the start and the street stay as they were.
5. **Landmarks** (`landmarks`): four relay masts (22 m, red light on top), Millbrook's water tower and the gas-stop sign.
   - Each is a model in its tile and a named point the map screen will show (B32).
   - **Relay Mast 4 is on the lighthouse isle, so it comes with the coast (B33).**
   - No far-off silhouettes: the play camera sees well under a tile, so landmarks steer by name and map until B32.
6. **Scaling to 144 tiles:**
   - **The collider cache** (`render/world/propColliders.ts`): a prop's footprint depends only on its kind and options (and its scale, for things that grow). So each distinct prop is built once at the origin and its boxes are moved into place. Boot builds 2,600 colliders for 4,100 props in about 135 ms, not about 3 s.
   - **The nav grid** covers the whole map. It stamps a 16 m chunk of cells only when first looked at, since play touches a few chunks of the third of a million cells.
   - **Search spots** come from `worldSites()`: the street's in content order (old saves keep their indices), then each tile's kit spots. Saves key them by tile and index, as since B22. There are 180 spots.
   - **The backdrop tree line** round the map's edge is baked a tile at a time, so only the pieces in view are drawn. As one 2.3 km mesh it put the 300-zombie scene over budget. Low's worst case is now 90.2k of 100k triangles.
   - **The maps load beside the startup bundle** as `virtual:content-maps` (27 kB raw). Boot awaits them before building the world, and tests load them in a setup file.
7. **The dev map editor** (`?editor=1`, `dev/mapEditor.ts`, `dev/mapDraft.ts`):
   - It shows the grid coloured by kit, with roads, water, landmarks and danger rings.
   - Paint a kit onto cells by clicking or dragging (hand-made tiles are kept). Right-click a cell to edit its kit's template: click to add the chosen prop, drag to move, R to turn, Delete to remove.
   - The content checks run live. Export saves the map file to drop over `src/content/maps/`.
   - It's a lazy dev chunk, never in the game's bundle.

## Consequences
- **Startup JS is 247.4 of 250 kB; all JS is 307.2 of 320 kB** (the editor is about 4 kB of it).
- **The checks:** every one of the 144 tiles passes the world checks (footprints, road lanes, crossings, every search spot and spawn point reachable). The two-lap soak (`tests/e2e/map.spec.ts`) shows no growth in GPU memory after the first lap.
- **Kit edits change every tile of that kit.** A one-off place needs a hand tile (like the street) or its own kit.
- **Saves:**
  - New sites are keyed by layout tile ids. Renaming a kit renames its tiles, and their saved site state would be dropped (a fresh restock, nothing worse).
  - Day roamers aren't saved: they're seeded again when Rook comes back.
- **Danger and loot need playtesting** once the map screen (B32) makes the outer rings easy to reach.
