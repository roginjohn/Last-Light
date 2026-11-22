# ADR 0035: Slice polish (B30)

- **Status:** Accepted (B30, 2026-11-18)

## Context
B30 closes Milestone M3 (the vertical slice). The plan (BUILD_PLAN §6) calls for:
- the compound matching mockups 30 and 33 in the v3 look;
- **roof cut-away and wall dither**;
- interiors;
- VFX polish;
- a perf pass.

It's done at **G3 sign-off**.

Before B30:
- The houses were solid boxes.
- The home compound was a 10 × 8 m ring of walls standing on the main road's asphalt.
- Nothing kept Rook visible behind a house or a tree.

Base levels, with the 20 × 16 m level-1 yard and its cabin and up to level 5's 32 × 28 m compound (GAME_PLAN §8.3), are **B51**.

## Decision
1. **Enterable houses** (`enterableHouse` in `assets/builders/buildings.ts`; the `enterable` option on map houses):
   - The same look outside. Inside: four walls with a **1.3 m door gap**, a plank floor, and a furnished room (bed, table and stool, shelf, rug).
   - **Colliders follow the walls** (plus the bed and the table), so Rook and zombies walk in through the door. The nav grid and the flow field see the room.
   - The four intact street houses are enterable. Their "Search house" spots moved **inside, by the shelf**.
     - Two doors moved half a metre (`doorX: 0.5`), so the 1 m world check sees the doorway.
   - Ruined houses stay solid.
2. **Roof cut-away** (`render/world/cutaway.ts`):
   - An enterable house's roof (gable, ridge, chimney, porch roof) is a group marked with its footprint.
   - `bakeStatic` batches it **on its own, one mesh per building**, named `cutaway|x|z|hw|hd|rot`, which crosses the tile worker unchanged.
   - `WorldModels` collects the roofs when tiles load. Each frame it **hides the roof Rook is under** and shows the rest.
   - The roof's shadow goes with it, so the room is sunlit while he's inside.
3. **Wall dither** (`render/dither.ts`), a patch on the world's standard materials (tiles, base walls and pieces):
   - A fragment is dithered away when it's **between the camera and Rook**, above his knees, and within 1.6 m of the camera-to-Rook line.
   - It's fully gone near the line and fades out through a 4 × 4 ordered dither towards the edge.
   - Shadows are untouched (the depth pass isn't patched).
   - Rook is never lost behind a house, a wall or a tree, on any tier, at the cost of a few ALU instructions per fragment and no extra draws.
4. **The home compound** (`maps/pinewood.json`), towards mockups 30 and 33 within today's starter ring:
   - The main road **stops at the gate** and picks up again east of the compound.
   - The yard is packed dirt, with a path out of the gate.
   - New props stand by the walls: a **rain tank** and a **woodpile**, plus a lamp by the gate, crates and a barrel.
   - Grass keeps off rooms, yards and paths (`noGrass` footprints).
   - **The cabin is B51's**, with base levels and their footprints. A cabin in the 10 × 8 m starter ring would take the space players build in.
5. **VFX polish:** dust when Rook dodges and behind him when he sprints, and spray going into water and while swimming. These share the hit particles' pool, so they add no draws.
6. **Perf pass:**
   - Every tier's budget holds.
   - **Low's worst case is 98.5k of 100k triangles** (the 300-zombie scene zoomed out). The new props' geometry was trimmed to get there: fewer logs, ten-sided tanks, fewer siding courses.
   - Roofs add one batch per enterable house that's near.
7. **Look-dev and golden:** `?lookdev=interior` shows the street tile with Rook inside a house, its roof cut away and the dither on, as a new visual golden.

## Consequences
- **Startup JS is 245.2 of 250 kB; all JS is 297.5 of 320 kB.**
- **G3 is yours:** play the slice and sign it off, or tell me what to fix.
- **The houses have one room each.** Shops, multi-room houses, signature interiors and upper floors come with the full map (B31) and its sites.
- **The cut-away only follows Rook.** Zombies inside a house are seen through the open roof only while he's in there too.
- Low's triangle headroom is thin (1.5k). The next big addition to the street view on Low needs a trim, or a LOD for far props.
