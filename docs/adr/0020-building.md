# ADR 0020: Building v1

- **Status:** Accepted (B17, 2026-11-09)

## Context
B17 adds build mode (BUILD_PLAN §6, GAME_PLAN §8.1, mockups 07 and 40):
- a grid with sockets, ghost validation, costs
- demolish and repair, wall and gate tiers
- a maze-safety check
- the defense rating and the weakest wall

The tests needed cover placement validity, maze safety and refund math. It's done when you can build and upgrade a compound.

## Decision
1. **Structures are content** (`content/structures/`): kind (wall or gate), tier, HP, cost, the next tier and a tint.
   - Walls: plank (120 HP) → scrap (220) → concrete (360) → reinforced (520).
   - Gates: plank (140) → scrap (240) → reinforced (420).
   - Materials that need crafting (B18) don't exist yet, so costs use scavenged ones (planks, nails, scrap metal, stone, machine parts).
   - The base's walls name their structure; the 18 starting segments are plank walls and the west gate a plank gate, so they can be upgraded and demolished like anything built.
2. **Grid and sockets:** segments are 2 m long, with their centre on whole metres and running along x or z, so their ends meet at grid points (the sockets).
   - **Shift chains** the next piece from the nearer end of the last one, in the direction of the cursor.
3. **Every action is a sim command** (`build/place`, `build/upgrade`, `build/demolish`, `build/mode`), checked again inside the sim before anything is paid, so it's deterministic and replays.
   - Placement is refused if it is:
     - at night
     - outside the build area (14 m from home)
     - over or crossing another wall
     - against the static world (buildings, cars, trees, rocks)
     - over someone standing there
     - not maze-safe
     - unaffordable (backpack, then stash)
   - Upgrading pays the next tier's full cost and rebuilds at full health; breached walls must be repaired first.
   - **Demolishing refunds 50% of the current tier's cost, rounded down per item** (into the backpack, the stash when full).
   - Building makes noise (8 m). The base holds up to 256 segments.
4. **Maze safety** (GAME_PLAN §8.1: you can't seal the base off from its own gate) is a **synchronous flood fill**, not the flow-field worker the plan described.
   - It runs on 0.5 m cells around home, testing Rook's own radius against the collision world (gates let him through) plus the new piece, until it leaves the build area.
   - It takes about 0.7 ms, so the ghost checks it as it moves.
   - The nav grid is deliberately too coarse for this: it inflates walls for the horde, and that closes a 2 m gate.
5. **Walls are a growable list with stable ids.** A demolished wall leaves a hole, so the nav grid, the AI's wall hits and the renderer keep their ids.
   - Walls render as two instanced batches with capacity for 256 segments, tinted by tier.
6. **Defense rating:** 5 points per 100 HP of standing walls and gates (traps and light join it in their batches).
   - **Weakest wall:** the one with the least HP, with a breach counting as 0. It's outlined in build mode and named by side ("West side · 40%"). The night director targets it in B19.
7. **Build mode** (a lazy UI chunk):
   - **Desktop:** B opens it; Esc, B or Done leave. WASD still moves Rook, and the ghost follows the mouse. Click places, R rotates, Shift chains, U upgrades, X demolishes the wall under the cursor, and hold E repairs as everywhere.
   - **Phone:** a Build button in the top bar. Walking stops; one finger drags the ghost; two fingers (landing together) turn and zoom the camera; ↻ and ✓ sit by the carousel.
   - In build mode only, R and X mean rotate and demolish (outside it they turn the camera and swap weapons).
   - **Dusk slows to half speed** while it's open (the B12 hook, through a command). It closes at nightfall.

## Consequences
- Traps, lights and power, gardens, stations and storage join `structures` with their own kinds. The carousel already shows their tabs as coming later.
- A per-piece build time and the "Repair all" action from mockup 07 are left for balancing at G2.
