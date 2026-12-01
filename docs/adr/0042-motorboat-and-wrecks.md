# ADR 0042: Motorboat and wrecks (B37)

- **Status:** Accepted (B37, 2026-12-01).

## Context
B37 (BUILD_PLAN §6, GAME_PLAN §14) opens the sea. The plan lists:
- outboard parts and the motorboat;
- the boat HUD (mockup 24);
- wreck salvage;
- access to the lighthouse isle.

It's done when the sea route works. Tests cover fuel and range, and the salvage tables.

B36 left startup at 248.5 of 250 kB and all JS at 335.4 of 340 kB, so the batch started with a startup lever.

## Decision
0. **The startup lever: save slices wait for late parts, and the garage sim loads after startup.**
   - A save slice whose part isn't registered yet is held when the game loads.
     - Saves keep it, so saving before the part arrives loses nothing.
     - When the part registers, it gets the slice, if the slice still fits its schema.
   - With that in place, the garage sim (and its donors) loads in a chunk after startup, as driving already did.
   - Features that only look the garage up use a tiny handle module (`sim/garage/handle.ts`). Its interface lives in `api.ts`.
   - Driving loads once the garage is there.
   - Startup went from 248.5 to 246.1 kB; it's 246.8 kB with B37.
1. **The motorboat** is a boat (ADR 0041) with an engine:
   - **Slots:**
     - required: hull, outboard (kind `engine`), fuel tank, thwart;
     - optional: crates, spotlight.
   - **Stats:** base cargo 10 (16 with crates); draft 0.45 m.
   - **Restored from Gull,** beached on the Gull Bay shore, and worked on at the Dock. A hull can also be made there.
   - **Outboards:**

     | Outboard | Speed | Fuel | Heard at | Where it comes from |
     |---|---|---|---|---|
     | Mk I | 24 km/h | 1.0 L/km | 30 m | crafted at the Dock |
     | Mk II | 33 km/h | 1.4 L/km | 38 m | wreck salvage |
     | Mk III | 42 km/h | 1.8 L/km | 44 m | shipping containers |

   - **The boat fuel tank** holds 15 L (crafted, or salvaged).
   - Fuel, noise, wear, refuelling (hold E) and the horn are B35's driving rules unchanged.
   - **Range:** `rangeOf(litres, rate, kmh)` gives km and minutes. With Mk II on a full tank that's 10.7 km, about 19 minutes flat out.
2. **Who goes on the sea:** a boat's `handling.sea` says which boats may.
   - The raft never.
   - The rowboat (`calm`) only while the sea is calm: the weather's waves are at most 1.2, so not in a storm.
   - The motorboat (`open`) always.
   - A boat stops at the edge of the sea as it stops in the shallows.
   - **Caught out:** a rowboat out on the sea when a storm comes may only head for the shore (shallower).
   - The Garage tab hauls a boat only to the launch spots it may use. Launch spots on the sea are marked `sea`.
3. **The sea route:**
   - A jetty on the Gull Bay shore (a launch spot and a mooring) and a jetty on the lighthouse isle's west side (a mooring), 25 m across the channel.
   - Rook steps out onto the isle jetty, and Relay Mast 4 is a walk on dry ground from there.
   - **The isle is still reachable by swimming** (B33's rule and its tests). The boat is the safe, dry way across, and the only way to bring cargo.
4. **Wreck salvage:**
   - Every wrecked fishing boat has a salvage site on its side: a new lootable kind, `wreck` ("Salvage", needs a wrench, 4 s, loud, restocks slowly: after 81 minutes, half again as long as a shipping container).
   - Its table holds scrap, machine parts, wire, fuel, the boat tank, Mk I and Mk II outboards and a spotlight.
   - **Salvage works from the boat:** the search uses Rook's position, which is the boat's while he's seated.
     - Beside a wreck, holding E salvages instead of trying to step out.
     - The driving prompt gives way to the search's prompt.
   - Shipping containers can now hold a Mk III.
5. **The boat HUD** (mockup 24) replaces the vehicle HUD on the water. It shows:
   - the name, and the boat's name with its outboard;
   - speed in knots and how loud the engine is (HIGH, MEDIUM, LOW, or none: rowed);
   - fuel as a share with minutes left;
   - the hull's condition;
   - the cargo's slots used.
6. **The radio** gained a `radio/debugWeather` command (tests), and driving reads today's waves through `weatherToday`.

## Consequences
- **All JS players can load is 338.8 of 340 kB.** B38 must start by making room there (or by reviewing the budget), as well as keeping startup under 250.
- **Not built yet:**
  - capsizing in storms;
  - the anchor and engine-off buttons from mockup 24 (Space slows the boat; there's no quiet-drift toggle);
  - the shipyard and the trawler (B38+);
  - a salvage hook.
