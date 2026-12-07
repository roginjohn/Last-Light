# ADR 0069: Roads follow paths, roads are checked at both ends, and the map edge shows what stops you (home lot, B64)

- **Status:** Accepted (B64 · Home lot, 2026-12-07).

## Context
In 1.0 the starting home sat on the end of a straight road, and the map ended at invisible walls:
- **Roads were straight bands.** Every road was a centre, a length and an axis. Pinewood's main street ran straight through where the home lot's gate opened, so the lot was a fenced yard on the tarmac, not a house on a street.
- **No check on where roads end.** The world validator checked that roads didn't cross lots, but not where they stopped. A road could end in a field, against a wall, or inside a lot.
- **The edge was invisible.** `boundaryWalls` stopped Rook just inside the tree line, and roads ran on into the backdrop where he couldn't follow. 1.0 listed this as a known issue.

The 1.1 roadmap puts Rook's home on a real street (B64), before the intro (B65) and the night streets (B66–B67) build on it.

## Decision
**Rule: a road is a centre line (straight, or a path with rounded corners); both of its ends must lead somewhere; and every metre of the map's edge has something standing on it.**

1. **Roads can follow a path.** A road is either the old `{x, z, len, axis}` band or `{ path, radius, width }`. A path's corners are rounded with circular arcs of the given radius, cut back where a leg is too short (`core/roadLine.ts`, shared by the world, the tile worker and the map screen). Distance to a road, the terrain's flattening and the road meshes all read the same centre line. The tile worker builds a path as mitred bands (`assets/builders/roadPath.ts`), so a bend costs no extra draw calls.
2. **The road check walks every end** (`world/roadLogic.ts`, run by the content validator on both maps). An end must meet another road, a bridge or the map edge, or have room to turn; no end may lie in or against a lot. Pinewood's street now bends south of the home lot onto the cross street.
3. **The edge plan** (`world/edges.ts`) splits each side into runs, sampled every metre: a **roadblock** where a road leaves the map; a **buoy line** on the sea or water deeper than 0.8 m; otherwise the kit's `edge` style: **fallen trees** (default for wild kits), **farm fence** or **quarantine hoarding** (default for paved kits). Runs shorter than 4 m fold into a neighbour. The invisible walls stay; the barriers stand 0.9 m outside the edge, against them, so what stops Rook is what he sees.
4. **The barriers load after startup** (`render/world/edges.ts`, imported after the backdrop), batched by side and tile chunk: under 25 meshes a chunk.
5. **The home lot is dressed** on Pinewood's street tile: the gate slab is a driveway, with a mailbox, a shed, two garden beds and the Crew 7 utility van (`assets/builders/lot.ts`, in the tile worker). The walls and gate keep their coordinates.
6. **Pieces stay off roads.** Stations, lights, beds and yard pieces can't be placed on a road (refusal `road`). Walls, gates and traps can, because barricading the street is fair.
7. **A load fix-up, not a format change.** After a save loads, a piece that now stands on a road moves to the nearest open cell to home that is off the road and keeps the maze safe. If there is no such cell, it's taken down and its whole cost goes to the stash. One feed line says what happened. Ids, HP and state are kept. `SAVE_VERSION` stays 2.

**Balance.** The east-road spawn stays at (44, 0), on the verge inside the bend. A spawn on the bent street is at least 16.6 m from home, against 14 m before, and that dropped the 100-seed clean-win rates out of their bands on all three difficulties. With the spawn kept, Night 1 and the campaign are unchanged.

## Consequences
- Roads can curve wherever later maps need them. A road that ends nowhere fails the content check on both maps.
- "The map ends at invisible walls" is gone from the known issues: each edge has a reason you can see.
- A new kit can set `edge`; without it, the kit's paved flag picks quarantine hoarding or fallen trees.
- **Size.** Startup grows by 1.36 kB: the shared road centre line (0.74 kB) and the build check, load fix-up and feed line (0.62 kB). The edge barriers load after startup. Path roads and the lot's props add 2.05 kB to the tile worker.
- **Limit:** the barriers are scenery. The invisible walls still do the stopping, so a vehicle stops at the same line as before, just behind the barrier.
