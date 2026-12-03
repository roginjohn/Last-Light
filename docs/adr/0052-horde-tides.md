# ADR 0052: Horde Tides (B47)

- **Status:** Accepted (B47, 2026-12-03).

## Context
B47 (BUILD_PLAN §6, GAME_PLAN §15.2) is the second of the game's two unique features. It asks for:
- tide entities that move on a road/terrain graph, with a forecast;
- lures: car alarms, fireworks, a looping radio, the boat horn and pumpkins;
- water that blocks them, bridges Rook can blow, and the pull of powered zones;
- a tide made of real zombies only near the player.

Tests: tide pathing scenarios, and that tides can't cross deep water. Done when a tide can be steered away from home. GAME_PLAN §15.2: hordes of 100–300 that move about 2 tiles a day, can't be killed (only steered), and are forecast by the radio and the watchtower. Mockup 29 shows the tide's red dotted path, a green dashed steered one, "River blocks them · bridges are chokepoints", and "simulated per zombie near the player".

B45's three roaming hordes are small (8–20) and drift toward noise; tides are a different thing at a different scale. Startup is tight (246.0 of 250 kB), so tides load after it, like the grid.

## Decision
1. **A tide graph** (`sim/tides/graph.ts`, pure):
   - **Nodes:** one per map tile (48 m), at the dry spot nearest its centre, favouring a road.
   - **Edges:** to the eight neighbours, kept only if sampled every 2 m and never deeper than wading (0.3 m), so the Alder River's fords (0.45 m) and the sea block them. Roads cost 0.7.
   - **Bridges** (the Route 9 bridge and a new Mill bridge west of Millbrook): an edge across the deck that carries the bridge's id, joined to the tiles around each end.
   - The graph is built on the map's depth *without* piers, so only the bridge edges cross. Paths are Dijkstra (137 nodes, 421 edges on the real map, about 110 ms to build) and skip blown bridges.
2. **Tides** (`sim/tides/tide.ts`, `index.ts`; `balance/tides.json`):
   - Two of 100–300 form from day 3, at least 260 m from home. They walk about 2 tiles a day on the graph.
   - A tide's goal is, in order: the newest lure within its pull; a lit zone (B46) at dusk or night within 220 m; home (40% when it forms); otherwise a wander.
   - Reaching home's reach, it **camps**. By day it raises the night's budget (`warnTonight`, +2.5 a hundred, at most 120 points). At nightfall it strikes, through the director's wave, and is spent. Lured away before dusk, the night is an ordinary one.
   - Each body Rook kills comes off its size, but there are hundreds: in practice it's steered, not killed. A tide spent on home, or killed to the last, forms again three days later, elsewhere.
   - Day roamers thin where a tide passed (×0.25 for 2 days).
3. **Lures** (new items, recipes and hold-E spots):
   - **A firework** (crafted ×2 at workbench I): pull 420 m for 20 s, loud.
   - **A looping radio** (workbench I): pull 240 m for a day, quieter.
   - **A pumpkin pile** (5 pumpkins, by hand): pull 140 m for three days, silent.
   - **A car alarm:** rig a car with a battery (hold E): pull 300 m for 2 min.
   - **The vehicle horn:** pull 260 m.

   Lure noise is not Rook's (`byPlayer: false`), so it never makes the night bigger. Up to 6 lures at once.
4. **Bridges:**
   - **A bridge charge** (workbench I: fuel, electronics, wire, tape, scrap) set from the pack on a bridge deck. It burns an 8 s fuse, then blows. Within 10 m Rook takes 40 damage, and half of a tide on the deck is lost.
   - A blown bridge is down in the water sim (`Water.setDown`): its deck no longer carries Rook or zombies. Every tide re-plans.
   - **Rebuilding** at either end costs 16 planks, 10 nails and 6 logs (hold E, 8 s, loud).
5. **Near Rook, a tide is its zombies** (`bodies.ts`). Within 70 m it materializes up to 24 crowd zombies around it, refilled as they die (15% runners, 10% crawlers). Past 110 m they melt back into the tide.
6. **The forecast:**
   - The morning radio has a `tide` event: the nearest homeward tide's size, direction, distance and days away (or a tide somewhere else).
   - The Millbrook water tower is a lookout: hold E at its foot to spot every tide within 320 m. Rook also spots any tide within 150 m himself.
   - Spotted tides go on the map.
7. **Startup hooks only** (`sim/tides/hook.ts`, `tidesOf`):
   - the radio asks `forecast(day)`;
   - day roamers ask `sweptAt`;
   - the map asks `map()` and `version()`.

   The map draw now takes several overlays (`addMapOverlay`, in order; the grid's is first).
8. **On screen:**
   - **The map** (`ui/map/tidesOverlay.ts`): each spotted tide is a red mass labelled "Horde tide · ~N" with its path. The path is red and dotted while it walks on its own, and green and dashed once a lure steers it. Lures show as green rings, and a blown bridge as a red cross.
   - **The world** (`render/features/tides.ts`): dust over a far tide; the lure models (a firework battery with bursting sparks, a radio with a blinking light, a pumpkin pile, a flashing car alarm); the charge with its LED; the blast; broken deck stubs.
   - Prompts and feed lines.
9. **Saved:** each tide (where, size, goal, flags), the lures, blown bridges, swept tiles and a lit charge.
10. **Content checks** (`content/validateTides.ts`): lure and charge items exist and are used; bridges match the map's piers; lookouts are on the map; cost items exist.

## Consequences
- A tide set walking on home can be turned by a firework, a radio or a pile in its pull, and its path on the map goes green (scenario and e2e tests). Blowing both bridges cuts the north off, and no tide crosses deep water (scenario tests).
- A camped tide makes that night's horde bigger, and a tide lured away before dusk leaves the night ordinary. So the forecast matters.
- Startup is 246.4 kB (+0.4: the hook, its three callers and the multi-overlay map).
- **Tuning:** `balance/tides.json`.
- **Not built yet:**
  - The tide's approach as a sound.
  - Tides walking into outposts (only home is a target).
  - Scout reacting to them.
