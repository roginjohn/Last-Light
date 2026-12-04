# ADR 0053: Signature sites (B48)

- **Status:** Accepted (B48, 2026-12-03).

## Context
B48 (BUILD_PLAN §6, GAME_PLAN §4.2) is set-piece exploration. It asks for:
- two sites: a water treatment plant and a police station;
- a lock-and-key route, teach → test rooms, and safe rooms;
- a reachability check in CI.

Tests: a key-before-lock validator. Done when both sites can be finished. GAME_PLAN §4.2 says signature sites are mostly interiors, each with a lock-and-key route, a room that teaches one threat before a room that tests it, and a safe room, and that reachability is checked automatically. There is no mockup.

Startup is tight (246.5 of 250 kB) and the tile worker is at 56.9 of 60 kB, so the sim, the models and the text load after startup, like the grid and the tides. Only the building builder sits in the worker.

## Decision
1. **One floor plan, three readers** (`core/siteLayout.ts`, pure):
   - A site's plan is a `site` prop on the map: `w × d` metres, `rooms` (x0, z0, x1, z1 per room) and `doors` (x, z, axis, width per door) as flat number lists, in the building's own metres from its north-west corner.
   - `planOf` reads it and works out which rooms each door joins (−1 is outside). `planIssues` reports overlapping rooms, rooms outside the footprint, narrow doors and doors that join nothing. `wallRuns` unions the rooms' sides (each shared wall once) and cuts the door gaps. `planToWorld` and `worldToPlan` follow the props' yaw.
   - Readers: the tile builder (walls and their colliders), the simulation (rooms, locks) and the content checks (the route). They can't disagree.
2. **The building** (`assets/builders/sites.ts`):
   - It draws every wall run on a concrete floor, as an outside or inside wall, with lintels over the doorways, windows along the outside walls, a trim band and a front step.
   - A flat roof with a parapet sits in its own `userData.cutaway` group, so B30's cut-away hides it while Rook is inside.
   - Each wall run is a collider, so Rook and zombies only pass through doorways.
   - The map gets a terrain flat under each site so its floor sits level.
3. **The sites** (`balance/sites.json`, late balance). Each one names its plan's rooms (`safe`, `teach` with a `lesson` zombie and a `hint`, `test`), describes its doors, and places its points and residents:
   - **Doors:** locked by a key (`lock.item`, used up in the lock), shut until a switch opens them (`lock.switch`), or barrable (`bar`).
   - **Points:** search (gives items once, with a note), switch (needs a part, opens a door), goal, and bed.
   - **Residents:** zombies placed in rooms.
4. **The two sites:**
   - **Millbrook police station** (west of Millbrook): lobby, break room (safe), hallway, records (teach: one Screamer), cells (test: a Screamer and walkers), armory. The route: the cell keys are in the records cabinet; the cells hold the sergeant's desk with the armory key; the armory lockers are the goal (the **riot vest**, +0.25 armor while worn, a machete, bandages).
   - **Pinewood water treatment plant** (north-east): office, locker room (safe), pump hall (teach: one Bloater), filtration hall (test: Bloaters and Crawlers), control room. The route: a fuse in the filtration hall's maintenance cabinet fits the breaker in the pump hall, which raises the control room's shutter; the plant controls are the goal. Restarting the plant is loud (40 m), and from then on it puts **3 bottles of water in the home stash each dawn**.
   - Each front desk's log says where the keys are.
5. **The content checks** (`content/validateSites.ts`, run by `npm run content`, which is in CI and `verify`):
   - each site has exactly one `site` prop and its counts match the plan;
   - the plan is sound;
   - points and residents sit inside rooms, at least 0.4 m from the walls;
   - items and zombies exist;
   - a bed is in the safe room, nothing waits in it, and its door bars;
   - every key comes from a search, and every switch has a part and a switch-locked door;
   - a teach room holds its lesson alone, and a test room holds it too;
   - **the key-before-lock route** (`siteRoute`): from outside, through open doorways, searching what's reached and opening what its keys and switches open, until nothing changes. Every room must be reached, every lock opened and the goal reached, so a key behind its own lock fails the build;
   - **teach before test:** the same walk that never enters a test room must still reach each teach room and the safe room.
6. **The simulation** (`sim/sites/`):
   - **Locked and barred doors** are thin collision boxes added and removed as they open. They carry their own tag, so the nav grid (which stamps only untagged boxes) never bakes a closed door in.
   - **Hold E**, as the other hold actions do (a wall repair or a search near Rook goes first):
     - searching, the switch and the goal, in Rook's own room only, never through a wall;
     - a key in a lock, from either side;
     - the bar, from inside the safe room only;
     - the cot at dusk or night, which sleeps through to dawn like an outpost bed.
   - **Residents** come out within 45 m and go back past 95 m. The dead stay dead.
   - **Hints:** the first step inside names the site, and a room with a hint gives it the first time.
   - **The vest:** worn armor is a modifier (`sites:armor`).
   - **Saves:** the points used, doors opened and barred, residents killed, rooms seen, and whether each site is done.
   - When Rook is far away, a bar is lifted (nobody is inside to hold it), so a site never locks him out.
7. **On screen** (`render/features/sites.ts`, a lazy chunk; `features/sitesLive.ts`; `ui/strings/enSites.ts`):
   - furniture at each point (a desk, filing cabinet, lockers, a breaker box, a control console, a cot) turned to face its room;
   - a steel door with a lock, a roll-up shutter, or planks barred across, shown while shut;
   - the plant's console light once it runs;
   - prompts with progress and their reasons (find the key, no power, it needs a fuse, the cot is for nights);
   - feed lines;
   - both sites pinned on the map.
8. `FeatureContext.featureOn(id)`: a site's residents come out only where zombies are on (not with `?flags=-zombies`). Other modules create the zombie store anyway, so its presence isn't enough to tell.

## Consequences
- New sites are data: a `site` prop on a kit and an entry in `balance/sites.json`. The checks catch a broken route before it ships.
- A plan is rectangles. Diagonal walls, two floors and stairs would need new plan shapes.
- The debug teleport (`siteGo`) skips walking. The scenario test walks the real colliders: from outside only the rooms the route allows without keys can be reached, and once everything is open every room and point can.
- **Budgets after B48:**
  - startup 247.0 of 250 kB;
  - all JS 418.3 of 420 kB;
  - the tile worker 58.1 of 60 kB;
  - the largest lazy chunk 7.9 of 10 kB.

  All JS is nearly full: B49 opens with a budget review (ADR 0045's policy).
