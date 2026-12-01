# ADR 0043: Outposts, fast travel and the siege simulation (B38)

- **Status:** Accepted (B38, 2026-12-01).

## Context
B38 (BUILD_PLAN §6, GAME_PLAN §8.4 and A3) gives Rook a bigger footprint. The plan lists:
- claimable outposts (a 12 × 12 wall budget, a bed, a stash);
- fast travel, by day only;
- the island outpost;
- a siege simulation for when Rook is away at night.

It delivers staying out overnight, safely or unsafely. It's done when staying out is a real choice. Tests: siege outcomes match a simulated real night within bands.

B37 left all JS at 338.8 of 340 kB and startup at 246.8 of 250 kB.

## Decision
0. **Budget review: all JS 340 → 360 kB.**
   - Everything past startup loads after play begins, a chunk at a time, mostly when first needed.
   - Startup is what a player waits for, and it keeps its 250 kB.
   - The other big chunks were looked at for waste: the only modules in two chunks are shared between the main chunk and the tile worker, which has its own budget.
   - Startup stays honest: the siege model, the outposts sim, their models and their text all load after startup.
   - Startup is 248.1 kB after B38; all JS is 345.1 kB.
1. **The siege simulation** (`sim/siege/simulate.ts`, pure). When a wave comes and Rook is more than `siege.away` (40 m) from home, the night director simulates the wave against the home's walls instead of spawning it there:
   - **Targets:** each group walks from its spawn point toward home and batters the first wall near its line. A Brute goes for a gate.
   - **Blows:** they land at each zombie's own structure damage per swing (wind-up, recovery, cooldown, slowed in light). At most `crowd` (4) hit one wall, the hardest hitters first.
   - **Breaches:**
     - When a wall breaks, its group goes through, and `spill` (30%) crowds on to the nearest wall still standing.
     - Groups battering walls within `turn` (4 m) of the new gap turn for it.
     - Later groups whose wall stands within `gap` (25 m) of an open gap go through it.
   - **When it lands:** the wave's blows land when its time is up, as zombie blows (`ai/wallHit`), so walls break and breaches cost as usual (stations near a breach, the dawn bonus).
   - **Hunters:** a share of each wave (`hunters`, 30%) comes for Rook where he is, from `ring` (30 m) off, on dry open ground. Staying out awake is unsafe.
   - **Report:** at dawn, `siege/report` says what the siege did. The feed reads "While you were away: 2 walls broke, 280 damage to the walls".
   - **Calibration:** the model's knobs were set against real headless nights with Rook hiding inside home, untouched. Across ten nights (2–20, several seeds) the model's wall damage was 0.42–1.42× the real night's, 0.94× on average. Real nights themselves vary by about ±50% from seed to seed.
   - **The test** asserts every night between 0.35× and 1.75× of the real one, a mean between 0.7× and 1.3×, and walls broken within 7 of the real count.
   - **A simulation in the sim, not a Web Worker:** a whole night takes well under a millisecond, deterministic and saved like everything else, so it runs inside the sim. The plan's "siege simulation worker" is this module.
   - **It loads after startup** through a small hook (`siege/hook.ts`). Until it has loaded, a night away is simply real.
2. **Outposts** (`balance/outposts.json`, `sim/outposts`), at six spots: Hale Farm, Millbrook, Route 9, the campground, Gull Bay, and Mirror Lake's island.
   - **Claiming:** hold E at a spot's camp for 3 s, paying 6 planks, 8 nails and 2 cloth. **The island outpost needs a boat of Rook's own first** (GAME_PLAN O1).
   - **A claimed outpost has:**
     - **a bed:** hold E at dusk or night to sleep through to dawn. Every wave still to come is simulated against home at once (Rook isn't there to see it), and he wakes rested. Never at home.
     - **its own stash** (12 slots): the inventory's side pane while Rook is on its ground. The side pane now has sources (`'vehicle'`, then `'outpost'`); a vehicle beside him comes first.
     - **room for walls:** up to 4 walls or gates on its 12 × 12 m ground; no stations. They aren't home's defences: no rating, never the weakest wall.
   - **Undefended:** nothing attacks an outpost, but nothing guards Rook there awake.
3. **Fast travel**, by day only, between home and claimed outposts, from the map's pin card ("Fast travel · ~2 h 40 min").
   - The trip moves the clock on by its length at `travel.speed` (3 m/s of clock time), and food and water drain as if walked.
   - It's refused at night, if it would end after dusk, from anywhere that isn't home or an outpost, from a vehicle's seat, and to places not yet claimed.
   - Vehicles and Scout stay where they are.
4. **Saves:** the outposts' claims and stashes go in their own part (`outposts`). It registers after startup, so its slice waits (B37's held parts).

## Consequences
- Rook can stay out: sleep at an outpost and the home takes a simulated siege, or stay awake and fight what comes for him.
- **Tuning:** the siege knobs are in `balance/director.json` (`siege`), the outposts in `balance/outposts.json`.
- **Not modelled:**
  - **Traps in the siege.** The simulated horde doesn't trip or bleed on them yet; the floodlights' slow is counted.
  - **Scout guarding while Rook is away.**
  - **Outposts attacked.**
  - **Mack the trader** (GAME_PLAN §15), who comes later.
