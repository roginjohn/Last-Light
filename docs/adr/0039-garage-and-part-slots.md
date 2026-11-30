# ADR 0039: The Garage and part slots (B34)

- **Status:** Accepted (B34, 2026-11-30)

## Context
B34 (BUILD_PLAN §6, GAME_PLAN §13, mockup 25) starts vehicles:
- the shared **part-slot system**, with part quality and durability;
- the Garage station (GAME_PLAN puts it at base level 3);
- the bicycle (crafted) and the pickup (restored);
- the garage UI.

It's done when a scavenged pickup is assembled, with tests on stats from parts and the required-slot rules. Driving is B35; boats reuse the same slots from B36.

## Decision
1. **Parts are items.** An item can have a `part`:
   - its slot `kind` (engine, drive, wheels, battery, tank, seat, cargo, ram, armor, lights);
   - the vehicles it `fits`;
   - a `quality` (1–3) and its `durability` when whole;
   - the `stats` it adds.

   The item's wear (the inventory's per-slot durability, as weapons have) is what's left of it, so a part keeps its wear in a bag, the stash, or on a vehicle and off again. Parts stack one to a slot.
2. **Vehicles are data** (`balance/vehicles.json`): obtained by craft (from a frame item) or restore (from a donor), a model, base stats and slots (kind, required, an optional tech: lights need Electrics, "needs wiring").
   - **Stats** are the base plus each fitted part's stats: top speed, fuel use, tank, cargo, seats, engine noise, ram (0 none, 1 walkers, 2 runners; Brutes always stop you), armor, headlight reach.
   - Speed and ram wear with the part: full when whole, 60% (`wornShare`) at none left. Fuel and noise don't drop with wear.
   - **A vehicle drives once every required slot is filled.** Optional slots only add.
   - `sim/garage/stats.ts` is pure and holds the rules the tests check.
3. **The Garage** is a station (2 × 2 m, the Vehicles tech after Metalworking). The game has no base levels yet, so the tech stands in for "base level 3"; when levels come, the Garage moves to them.
   - Its **lift** does one job at a time in sim time: fitting a part takes 20 s and taking one off 10 s. A job is started at home and goes on while Rook is away, like a station's queue.
   - A part to fit is taken at once: the least-worn one, from the backpack, then the stash. A part taken off goes to the stash, then the backpack, and waits on the lift if neither has room.
   - Every required check has a named refusal: no garage, not at home, lift busy, wrong kind, doesn't fit, needs its tech, slot taken, empty, none on hand, no room.
   - The Garage also makes the vehicle parts that can be made (frame, bike parts, tank, seat, ram bar, armor, floodlights), so every station has recipes.
4. **The bicycle** starts on the lift from a crafted frame. **The pickup** is restored from a donor: **Rusty**, on the road at Hale Farm.
   - Holding interact beside it for 12 s with a wrench strips it (loud). With a Garage at home it's then hauled onto the lift, with the worn seat and cargo bed still on it. Without a wrench or a garage the prompt says what's missing.
   - Donors are solid while they stand, and stripped for good (saved).
   - Hauling is abstract until B35 brings towing and trailers.
5. **Engines, wheels and batteries** come from car engines and trunks, tool lockers and shipping containers. So the pickup really is scavenged; the bicycle can be fully crafted.
6. **UI:** the inventory's **Garage tab** (mockup 25) shows:
   - each vehicle as a tab;
   - its slots as tiles: empty ones dashed, required ones marked, fitted ones with three quality bars coloured by wear;
   - its stats and what it still needs.

   Picking a slot lists the parts on hand that fit (Install part · 20 s) or offers Take off. The lift's job shows with its time left and Stop.

   The mockup's Paint & decals and Tow trailer are left out: paint is customisation (B49), the trailer comes with driving (B35).
7. **On screen:** the first vehicle sits on the Garage lift and the rest park beside it, each drawn with only the parts it has (hood open on an empty engine bay, bare hubs without wheels). Donors stand where they were found; the map pins them once their tile has been seen.
8. **Saves:** the `garage` part holds the vehicles, their parts and the lift's job; the `donors` part holds which donors are stripped. Unknown vehicles and parts are dropped on load.

## Consequences
- **Boats (B36–B37)** reuse parts and slots: a boat is a vehicle definition with its own slot kinds.
- **B35** gives vehicles a body in the world: driving, fuel use from `fuel` and `tank`, noise from `noise`, ramming from `ram`. Wear then comes from driving and ramming.
- **Budgets:**
  - **Startup JS is 248.0 of 250 kB.** The garage's sim, its content and the lift's model load at boot; the tab, its view and the vehicle models are lazy.
  - **The all-JS budget is raised from 320 to 340 kB** (327.8 kB now). With driving, boats and later systems to come, the lazy menus and dev tools are where the growth goes.
  - Startup needs a lever before B35: touch controls only on touch devices (ADR 0028), or moving more of the content data out of the entry.
