# ADR 0031: Water v1

- **Status:** Accepted (B26, 2026-11-16)

## Context
B26 is lake and river (BUILD_PLAN §6 and §5.15, GAME_PLAN §4.3, mockup 24):
- a water shader (waves, depth tint, foam)
- depth queries
- wading and swimming
- zombies blocked by deep water
- Mirror Lake and a river segment
- fish shadows

The tests needed: the depth query, the swim rules and a visual golden. It's done when **zombies can't follow you into deep water.**

The map is still the 3×3 slice (B22); the full Pinewood Hollow, with the Alder River splitting it, is B31.

## Decision
1. **Water is part of the map** (`maps/pinewood.json` `water`; `world/water.ts`).
   - Lakes are wobbly ellipses; rivers are centre lines with a width and **fords** (shallow stretches).
   - Each body has a surface level and a depth.
   - **The ground is carved below the surface** inside the shared height function, so the heightmaps, the drawn terrain and the sim all agree.
   - Banks slope to the shore over 4 m. The carving fades out over the last 12 m before the map's edge, where the backdrop's flat ground starts.
2. **The depth query** is `WorldMap.depthAt(x, z)`: the body's surface minus the drawn ground, 0 on land. Everything uses it: the sim, the nav grid, the renderer's depth texture, the tests.
3. **The slice's water:**
   - **Mirror Lake** in the field south-east of home: 15 × 10.5 m half-axes, 2.6 m deep in the middle, with a shelving shore.
   - **The Alder River** across the north forest, east to west: 9 m wide, 1.9 m deep, with fords 45 cm deep at x = −28 and x = 38. No road crosses it yet, so there's no bridge; B31 brings the bridges (one working, one broken).
4. **Depth bands** (`balance/water.json`):

   | Band | Depth | Rook | Zombies and Scout |
   | --- | --- | --- | --- |
   | Dry | under 0.3 m | as normal | as normal |
   | Wading | 0.3–1.0 m | 0.65× speed; footsteps 1.6× as loud | 0.7× speed |
   | Swimming | 1.0 m and more | see below | can't enter |

   **Swimming:**
   - 0.55× walking speed, and up to 35% slower with a full backpack;
   - no swings, dodges, sprinting or crouching;
   - stamina drains 6 a second with no regeneration;
   - with no stamina left, health drains 5 a second: never at once, and the shore is always a few strokes away;
   - footsteps are half as loud.

   GAME_PLAN's "deep water needs a boat" waits for the boats (B36). Until then Rook can swim any depth.
5. **Zombies can't follow** (the done-when):
   - Bodies on land (`Body.land`: zombies and Scout) never step into swim-depth water. The movement step slides them along the shore, and they may always step toward shallower water.
   - The nav grid marks swim-depth cells as blocked, so the flow field routes round them, to a ford.
   - A chaser that sees Rook across deep water follows the flow field instead of running straight into the bank.
   - Scout wades but doesn't swim: he waits on the shore.
6. **Bodies stand on the drawn ground** (a sim system after movement): characters used to stand at height 0 everywhere. They now follow the terrain, wade on the lake bed, and a swimming Rook floats with his head above the surface.
7. **Rendering** (`render/world/water.ts`, its own chunk after startup):
   - One lit surface per body at its level. It's the standard material, so light, fog, shadows and night all work.
   - A depth texture baked from the depth query (0.5 m texels, 8-bit) gives:
     - the **depth tint** (light teal shallows, dark blue middle);
     - **shore foam** (a gently moving band where it's shallowest);
     - see-through shallows;
     - small **waves** and faint ripples.
   - Low tier: flat water, one quad a body. No planar reflections.
   - **Fish shadows:** 7 dark ovals circling in Mirror Lake's deep water.
   - Grass and scatter keep off water and banks. Drop sites, sites, spawn points and home are all dry (tested).
8. **The visual golden** is a static scene, `?lookdev=water` (Mirror Lake's tile, the water at a fixed time, a swimmer and a wader), so it doesn't flake on the game's moving parts.
9. **On screen:** feed lines when Rook starts swimming and when he runs out of breath. Debug values `player.water` and `water.depth`.

## Consequences
- **Startup JS +1.8 kB** (to 235.9 of 240): the water rules in the sim, the map's water and the feature. The water's look loads after startup. Headroom is now about 4 kB; the levers in ADR 0028 are next.
- **All JS is 277.4 of 280 kB.** The next batch will need either a lever from ADR 0028 or your OK to raise that budget.
- There's no swim animation yet: Rook uses his walk, shoulder-deep. A proper swim clip comes with the B30 polish, or earlier if playtests want it.
- Rain raising rivers and closing fords (B44), the Drowned (B33), boats (B36–B37) and fishing (B27) all build on the depth query.
- The nav grid still covers −96..96 m (B09). B31's larger map moves it to per-tile grids; water cells come along.
