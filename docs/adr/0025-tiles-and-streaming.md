# ADR 0025: Tiles and streaming

- **Status:** Accepted (B22, 2026-11-09)

## Context
B22 is the open world's backbone (BUILD_PLAN §5.5 and §6):
- the tile format and kit assembly
- seeded variation
- validators
- a worker tile builder
- streaming rings and dispose
- terrain heightmaps
- tile deltas
- the home tile and its neighbours

The tests needed: the validators, and no leak across 50 load/unload cycles. It's done when Rook **crosses tiles seamlessly, within budget**.

## Decision
1. **A map is a grid of square tiles** (`content/maps/`, schema `content/schemas/world.ts`).
   - **Pinewood:** 3×3 tiles of 48 m (144 m square), centred on the old street.
     - The middle row is the street: `street-west`, `street` (the mockup-16 street, prop for prop) and `street-east`, the **home tile** with the base and the shop.
     - North is forest (`forest-*`), south is fields (`field-*`).
   - **Roads and the ground's height belong to the map,** so they run across tile edges. Each tile draws the road pieces inside it.
   - **A tile is:**
     - a **kit** (its grass and seeded scatter rules)
     - its own **hand-placed props**, each anchored inside the tile. The tile owns it, builds it and streams it. A footprint may reach up to 6 m past the edge.
   - `render/world/kitProps.ts` maps each prop kind to the game's builders.
2. **Seeded variation:** scatter is a Poisson-disc spread, seeded by the map's seed and the tile's id. It keeps off:
   - roads (a margin per rule)
   - clearings: every site, the base and every spawn point
   - hand-placed props
   - the tile's edge, by half a spacing
   Every prop is built from its **own seed**, so it comes out identical wherever it's built and in any order.
3. **Terrain heightmaps:**
   - The height is one function: gentle noise, eased flat along roads, in flat areas (the base) and at the map's edge.
   - Each tile samples it into a 25×25 heightmap (2 m; 1 m cost the Low tier its triangle budget with the crowd zoomed out). Neighbours share their edge samples, so terrain meets without seams.
   - `heightAt` interpolates the heightmaps, so what's set on the ground sits on the drawn ground.
4. **The sim never waits on streaming.**
   - At boot the main thread builds every tile's props once, for their **colliders** only (about 230 boxes), and drops the geometry.
   - Invisible walls close the map's edge.
   - The sim stays deterministic and complete whatever is loaded.
5. **The tile worker** (`render/world/tile.worker.ts`):
   - It builds a tile's models: the terrain patch, road pieces, props set on the ground, and grass kept off roads and footprints.
   - It batches them by surface. For tiles, roughness and metalness snap to a few steps, so small shiny parts share draws.
   - The arrays come back **transferred, not copied**. The main thread only wraps them (materials per tile, plus the shared surface-grain texture, which needs a canvas).
   - If the worker can't start or fails, tiles build on the main thread. `world.inline` counts these, and the e2e test checks it stays 0.
6. **Streaming rings** (`render/world/streaming.ts`):
   - **Load:** tiles within 1 step of the camera's tile (the 3×3 ring), nearest first.
   - **Unload:** tiles 2 or more steps away are removed and disposed: geometries, materials and instance buffers. The shared grain texture stays.
   - A build that lands after its tile left the ring is disposed at once.
   - Boot waits for the first ring, so the world appears whole.
   - **The backdrop:** past the map's edge, flat ground, the roads running on, and a pine tree line. It's built once.
7. **Validators** (`world/validate.ts`, run in the tests on the built footprints):
   - footprint overhang
   - a free lane at least 2.5 m wide along every metre of every road
   - home on open ground in the home tile
   - from home, a way across every shared tile edge
   - every site and spawn point reachable
   The content check also covers what needs no models: a complete grid, real kits, prop anchors inside their tile, roads on the map. It ran into a real problem: a fence in front of the new east house made its door unreachable.
8. **Tile deltas (save v2):**
   - Scavenging now saves **only the sites that changed**, keyed by tile and index within the tile. Adding sites to one tile never shifts another's saved state.
   - Migration 1 → 2 converts the old single list.
   - Both fixtures (`save-v1.json`, `save-v2.json`) must keep loading.
9. **The tile worker has its own size budget** (60 kB brotli; it's 51.5 kB). It carries its own copy of three.js and loads beside the game, not before play. Startup JS is 224.8 of 240 kB; all JS without the worker is 259 of 280 kB.

## Consequences
- **Budgets:** the worst case is the 300-zombie crowd with the camera fully zoomed out:
  - High: 240 draws, 433k triangles (budget 250 and 500k)
  - Medium: 122 draws, 225k triangles (150 and 250k)
  - Low: 61 draws, 98k triangles (80 and 100k)
  - Mobile: 118 draws, 166k triangles (120 and 250k)
  The first full run went over on Low, Medium and High. Terrain at 2 m and thinner grass per kit fixed it. High's draw calls and Low's triangles have the least headroom. A bigger map keeps the 3×3 ring, so this doesn't grow with the map.
- **The full Pinewood Hollow (B31)** adds tiles, kits and POIs to the same format. **Cross-tile travel (B39)** may want a ring of 2 and LOD tiles.
- **Content and tests:**
  - New sites go at the end of a tile's list.
  - Changing a tile's props or scatter changes its colliders, so the world tests must stay green.
  - `buildStreet` remains for the look-dev goldens and the B14 node-order check.
