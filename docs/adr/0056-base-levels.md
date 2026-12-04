# ADR 0056: Base levels and decor (B51)

- **Status:** Accepted (B51, 2026-12-04).

## Context
B51 (BUILD_PLAN §6, GAME_PLAN §8.3) is visible home progress. It asks for:
- base levels 1–5 with their footprints and visuals;
- the bunkhouse, the second floor and the roof mast;
- decor, the med station, and the radio bench at full.

Tests: level unlock rules. Done when G5 (a full campaign with all systems) can be handed off.

GAME_PLAN §8.3 sets the levels:

| Level | Core | Wall segments | Adds |
|---|---|---|---|
| 1 | 20×16 | 36 | cabin, rain tank, garden bed |
| 2 | 24×18 | 42 | workbench, generator |
| 3 | 26×22 | 48 | watchtower, bunkhouse (2 beds), garage |
| 4 | 28×24 | 52 | greenhouse, solar, 3rd bed, concrete walls |
| 5 | 32×28 | 60 | second floor, roof radio mast, 4th bed, second tower |

"Every expansion means more wall to defend. Upgrades are visible in the world."

Until now, home had no building of its own, and building had one fixed radius (14 m) and only the global cap of 256 pieces.

## Decision
1. **Levels are data** (`balance/levels.json`, `content/schemas/levels.ts`). Each level has:
   - a name, the core it's meant for, and its wall cap;
   - its build radius (14, 16, 18, 20, 22 m);
   - per-piece limits (one watchtower, two from level 5);
   - the beds and radio channels the safehouse itself gives;
   - a cost, its needs (tech, pieces standing, walls of a tier or better, survivors), and one line for each thing it adds.

   Content checks prove that every id is real, the levels run 1…n in order, a level never shrinks the radius or the cap, and no piece asks for a level past the top.
2. **The safehouse** is the home building: a 4 × 2.6 m cabin in the yard's north-east corner, its door facing the yard.
   - It blocks like any building (a fixed collider). It is baked into one draw per surface (the mast light apart), so a phone's night stays within its draw budget.
   - It is placed clear of Rook's spawn and of every spot the tests build on. Survivors now idle in the yard's south half.
   - Levels load only in a game with a clock. The `?spawns=` sandbox (fixed light, no days) has none: its test scenes put zombies about home, where the safehouse would stand.
3. **Raising the base** (`sim/levels`) means holding E on the safehouse door step (1 m) for 2.5 s, by day, with every need met.
   - The cost comes from the backpack, then the stash. Raising is loud (12).
   - One level at a time; the level is saved.
   - Refusals are explained, in this order: top, night, needs, cost.
   - The door's prompt lists each need with ✓ or ✗ (for example "✗ Workbench I", "Scrap walls 3/8", "survivors 1/2"), then the cost, or what is still short.
4. **What a level changes**, reached through a level hook (`sim/base/levelHook.ts`, a WeakMap per sim, like the other hooks), so the startup modules never import the lazy levels module:
   - **Building:**
     - the build radius (the grid and the maze-safety flood fill follow it);
     - the wall cap: walls and gates standing near home;
     - per-piece limits;
     - `level`-gated pieces (new refusal: "Needs a higher base level").
   - **Survivors:** beds are the bunk (1) plus the bunkhouse (2) plus the second floor (1 at level 5), capped at 4 as before.
   - **The radio:** the roof mast (level 5) adds one channel, so one more message each morning, on top of the campaign's masts.

   Without the hook (the sandbox, the unit tests of other modules) building keeps its old single radius and no caps.
5. **New pieces** (structures with `level`):

   | Piece | Level | What it does |
   |---|---|---|
   | Med station | 2 | Rook heals 2 HP/s beside it; injured survivors mend a dawn faster; makes first-aid kits (a new item: 70 health) |
   | Bunkhouse | 3 | Two beds |
   | Watchtower | 3 | One until level 5, then two. The guard posts up it and sees 1.5× farther. At night it calls out zombies within 40 m, by the side of home they come from, at most every 30 s |
   | Decor: bench, planter | 1 | A new Decor build tab |
   | Decor: flagpole, picnic table | 2 | |
   | Decor: string lights | 3 | They glow |
   | Decor: wind chimes | 4 | |

   Each decor piece at home adds 5% to the survivors' work (up to 5 pieces). Three or more cheer them up (the happy mood).
6. **The needs** follow the plan's order, so every system has to have been touched to reach level 5:

   | Level | Name | Needs |
   |---|---|---|
   | 2 | Workshop | a workbench |
   | 3 | Homestead | Metalworking and a bunk |
   | 4 | Stronghold | Electrics, a radio bench, and 8 walls of tier 2 or better |
   | 5 | Haven | a watchtower, 12 walls of tier 3 or better, and two survivors |

   Concrete walls are not gated by level (old saves and tests build them already). Level 5 asks for them instead.
7. **On screen** (`features/levels.ts` → `levelsLive.ts`, `render/features/levels.ts`, `assets/builders/levels.ts`; all after startup):
   - **The safehouse, rebuilt per level:**
     - 1: a log cabin with a stone chimney;
     - 2: a porch with an awning, and a lean-to of firewood;
     - 3: shutters and a stovepipe;
     - 4: steel cladding, a tin roof and a solar panel;
     - 5: a second floor with a ladder, and a lattice radio mast with a blinking red light.
   - **Models** for the new pieces.
   - **Build mode** shows the base level and the walls at home against the cap (amber at the cap).
   - **Feed lines:** a raise (with its "adds" lines), refusals, and the watchtower's warnings.
   - **Debug:** `levelUp()` and the debug value `levels`.

## Consequences
- More home means more wall: the cap and radius grow together, and later levels ask for better walls, so a bigger base is a costlier one to hold.
- A new level, piece limit or decor piece is data. A new kind of effect is one method on the level hook.
- The levels chunk is small; it loads after startup like the shipyard's.
- **Budgets after B51:**
  - startup 250.2 of 262 kB (the new structures' content);
  - all JS 445.4 of 520 kB;
  - the largest lazy chunk 8.3 of 12 kB;
  - the tile worker 58.5 of 72 kB.
