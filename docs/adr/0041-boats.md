# ADR 0041: Dock, raft, rowboat (B36)

- **Status:** Accepted (B36, 2026-12-01). The **boat feel gate** is with you; if it fails, the plan's fallback is Rapier for boats (BUILD_PLAN §2).

## Context
B36 (BUILD_PLAN §6, GAME_PLAN §13) puts Rook on the water. The plan lists:
- a Dock station;
- a crafted raft and a restored rowboat;
- buoyancy;
- rowing on stamina;
- mooring;
- boat cargo.

It's done when the boats feel good to you. Tests cover buoyancy stability and mooring.

Startup was 249.6 of 250 kB at the end of B35, so B36 had to start by freeing startup space.

## Decision
0. **The startup lever:**
   - The touch controls load beside the startup bundle at boot, not inside it. `main.ts` imports them alongside the map's colliders and hands the class to the game.
   - The touch overlay UI is a lazy component that loads only in touch mode.
   - Startup went from 249.6 to 247.5 kB before the boats. It's 248.5 kB after them.
1. **A boat is a vehicle** whose `handling` has a `draft` (metres under the water) and a `row` (stamina a second while the oars pull). Everything from B34/B35 carries over:
   - part slots, the stats that come from them, wear and repair;
   - getting in and out with E, the seated state;
   - "point where you want to go" steering and the vehicle HUD.

   New part kinds: **hull** and **oars**. Both wear with distance, as an engine and wheels do.
2. **The Dock** is a station (Basic tools; 8 planks, 12 nails, 4 logs):
   - It makes the boats' parts: the raft's deck, a paddle, oars, crates, a thwart (seat) and a rowboat hull.
   - Boat lift work happens there, the way car work happens at the Garage: `station` on a vehicle definition names where it's worked on.
   - Without a Dock, a boat donor says "build a Dock at home first".
3. **The raft** (craft) is a log deck with a paddle and optional crates: 7 km/h, 6 cargo. **The rowboat** (restore) is Molly, beached on Mirror Lake's east shore, stripped with a wrench like Rusty. With oars it makes 12 km/h.
4. **Buoyancy** (`sim/vehicles/buoyancy.ts`, pure, with stability tests):
   - The hull's heave and roll ride a critically damped spring. Heave settles to half its draft under the surface; roll settles to the swell's lean.
   - Each tick takes the spring's exact step, so it settles without ringing at any tick length, and both are clamped.
   - The swell sways 0.08 rad, more in a storm (the weather's `waves`). A hard turn leans it.
   - The sim keeps the hull's height and roll. The renderer sets the boat's y and roll from them, not from the ground, and Rook sits at the hull's height.
5. **On the water:**
   - A boat is afloat where the water is at least its draft deep. Rowing into shallower water runs it aground: it stops there, the way deep water stops a car. It can always back off toward deeper water.
   - A boat that isn't driven and isn't tied up **drifts**: 0.03 m/s down a river (the river's points run downstream), or with the wind on still water.
   - Rowing drains Rook's stamina at `row` a second while the oars pull, and stamina regen waits as usual. Out of stamina, the boat crawls at 35% of its top speed.
6. **Getting out and mooring:**
   - Rook gets out of a boat only beside land or a pier: there must be dry ground (or wading-deep water) within 1.6 m of a side or an end. Out on open water the prompt says "Row to the shore or a pier".
   - A boat left within 4 m of a mooring (the Mirror Lake pier, the Alder River bank) is **tied up**. A tied-up boat doesn't drift, and the night doesn't batter it. One left elsewhere drifts and wears at night like a parked car.
   - New boats wait at a **launch spot**, tied up. The Garage tab hauls a boat that isn't in use to any launch spot.
7. **Cargo:** every vehicle with cargo space has its own container, saved with it.
   - In the vehicle or within reach of its side (as for getting in), its cargo takes the home stash's place in the inventory, under the vehicle's name. At home the stash shows unless Rook stands right beside a vehicle. The usual moves (drag, shift-click, To stash) load and unload it.
   - The trailer now has its own cargo, reached beside it. It no longer adds to the pickup's cargo stat (B35's choice, reversed).
8. **Saves:** a vehicle's cargo and whether it's tied up are optional fields in the garage's save part, so B35 saves load.

## Consequences
- **The feel gate:** row the raft and the rowboat on Mirror Lake and the river. Tune with `handling` (accel, steer, grip, draft, row) and `water` (drift, wind, roll, settle) in `balance/vehicles.json`.
- **Not modelled yet:**
  - **Waves don't push the boat.** The swell only rolls it.
  - **Swimmers don't climb aboard from the water.** E works from the shore, a pier or the shallows.
  - **Zombies don't board boats.**
  - **Scout doesn't ride along yet.** Seats are a stat.
- **B37** adds the outboard and the motorboat on this model. A motorboat is a boat with an engine slot and fuel.
