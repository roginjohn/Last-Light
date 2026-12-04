# ADR 0054: Shipyard, trawler, full vehicles (B49)

- **Status:** Accepted (B49, 2026-12-04).

## Context
B49 (BUILD_PLAN §6, GAME_PLAN §13–14) is the late-game travel tier. It asks for:
- the Shipyard location and a 3-day trawler restoration;
- the trawler as a mobile outpost, with a net winch;
- full boat upgrades (hull, motors, sail, crates, hook, spotlight, paint and name);
- the van and the armored truck;
- vehicle customization (paint, decals, armor, floodlights).

Tests: upgrade stat math; trawler outpost save/load. Done when the full roster works. It completes mockups 25 (the Garage tab) and 26 (the boat and its upgrades).

After B48, all JS was at 418.3 of 420 kB, startup at 247.0 of 250 kB and the tile worker at 58.1 of 60 kB. ADR 0045's policy is to review the budgets before a batch that can't fit.

## Decision
1. **Budgets, raised with your approval** ("go high on the budget"), for M5's last batches (`.size-limit.mjs`):
   - startup 250 → 262 kB;
   - all JS 420 → 520 kB;
   - the largest lazy chunk 10 → 12 kB;
   - the tile worker 60 → 72 kB.

   Vehicles, the shipyard and their text still load after startup. Startup is what a player waits for, so it keeps the most headroom pressure.
2. **The part-slot system grows** (`content/schemas/vehicles.ts`), so every new thing is data:
   - **Part kinds:** sail, winch, hook, cabin.
   - **Stats:** `sail` (km/h under sail), `haul` (fish per net), `salvage` (a share off search time from the seat).
   - **Handling:** `top` (a top-speed cap for big vehicles) and `bed` (a bunk aboard).
   - **Vehicle flags:** `outpost` (a mobile outpost).
   - **Sections:** `looks` (paints, decals, their cost) and `aboard` (sleep and winch rules).
   - Armor and salvage are capped at 0.9 in the stat sum, so stacking never makes a vehicle immune.
3. **The van and the armored truck:**
   - **The van** ("Moby") is restored from a donor behind the Millbrook police station. It has a 12-slot body, a cargo hold, and a bunk (sleep aboard at dusk or night). Its top speed is capped at 68 km/h.
   - **The armored truck** is crafted: its frame is a Garage blueprint (scrap metal, machine parts, nails). It is built armored (0.35) with a 30-slot body and a plough, and is slow and loud (58 km/h).
   - Both take armor plates, a ram and floodlights. Roof floodlights (Electrics) give a light of 40.
   - Armor cuts the wear from zombie blows and nights left outside: `unarmored = 1 − armor`.
4. **Boat upgrades** (all crafted at the Dock):
   - **Sail:** C (or the touch Sail button) raises or lowers it. Under sail a boat is silent and burns no fuel, at the wind's pace: `windShare(heading, wind)` runs from 0.3 into the wind to 1.0 with the wind behind.
   - **Hull plating** (Metalworking): 0.33 armor on the water.
   - **Salvage hook** (Metalworking): searching from the boat is faster (a `loot.time` modifier while aboard).
   - **Spotlight** and **crates.** Motors and hulls are the B36–B37 parts.
5. **Looks** (`garage/look`, `garage/name`):
   - Any road vehicle or boat can be repainted (6 paints) with a decal (stripe, flames, number, skull) for a paint can, at the Garage or the Dock.
   - It can be renamed for free (up to 20 characters).
   - The models take the paint, and the decal is drawn on the body's side.
6. **Aboard** (`sim/vehicles/aboard.ts`). Hold E while stopped:
   - **The bunk** (the van, the trawler) sleeps through to dawn at dusk or night. The home's night is simulated, as at an outpost.
   - **The net winch** (the trawler), by day over at least 2 m of water, hauls a net of fish into the hold. The fish come from the same tables as fishing (`netHaul`), 3 hauls a day, and each haul wears the winch.
   - A tap of E still gets out where there's land.
7. **The shipyard** (`sim/shipyard`, `balance/shipyard.json`, `content/validateShipyard.ts`):
   - **The place:** a new map kit at Gull Bay's south shore, with a concrete slipway running into the sea, its cradle and gantry crane, a boat shed, crates and a container. It has a new outpost, the **Gull Bay shipyard**, and a new launch spot at the slipway's foot (3.7 m deep).
   - **The hulk** of a trawler stands on the cradle (a collider).
   - **Three stages:** patch the hull, rebuild the engine, raise the wheelhouse. Each is paid from the backpack and then the yard's stash. Each needs the yard claimed and Metalworking, and is started by holding E at the hulk.
   - **Timing:** a stage is done at the next dawn, so the restoration takes three days at least. A stage begun at dawn waits for the next one. The stage stores its due day, so a save loaded at dawn can't finish it early.
   - **The launch:** the last stage launches the trawler at the slipway, moored, with every required part and a quarter tank. The hulk's collider goes.
   - **The checks:** stage parts must fit the trawler's slots, kinds and vehicle; no slot is filled twice; the stages cover every required slot.
8. **The trawler is a mobile outpost** (`outposts.mobiles()`):
   - A vehicle flagged `outpost`, placed in the world and with every required part, is a fast-travel destination named after the boat, with a map pin.
   - Travelling to it boards it at the wheel (`vehicle/board`). Travelling away from it, even at sea, leaves it at anchor where it lies.
   - It is not a camp: it has no walls, siege or stash. Its hold is the boat's own cargo, kept in the save with the vehicle.
   - Its bunk is its bed. A trawler missing a part is no outpost.
9. **On screen:**
   - **Models:** the van, the armored truck and the trawler, drawn part by part (`assets/builders/bigVehicles.ts`). Boat upgrades are drawn on every boat (a sail, plating, a hook).
   - **The hulk** shows its stages: bare ribs, then the hull, the engine and the wheelhouse, with a work lamp while a stage is underway.
   - **The slipway and the shed** (`assets/builders/yard.ts`) are built in the tile worker.
   - **The Garage tab:** Looks behind a toggle (swatches, decals, apply with its cost, rename; 44 px targets on touch) and the new stats (sail, nets, salvage, bunk).
   - **HUD and prompts:** the boat HUD shows the sail. Prompts cover sleeping aboard, hauling the net (hauls left) and why not (night, shallow, done, worn), and the hulk's stage and its cost or why not.
   - **Feed lines** for each of these.
   - **Debug:** `shipyardStage()` and `travel(to)` (B49).

## Consequences
- New vehicles, parts and boats are data. A new stage, or another shipyard project, is a list in `shipyard.json`, and the checks prove it builds a whole vehicle.
- Mobile outposts are any vehicle flagged `outpost`. A later houseboat or bus is one flag.
- The trawler is slow to turn and needs 1.2 m of water. The launch and the open sea suit it; the lake and the river don't (it can't get there).
- **Budgets after B49:**
  - startup 247.4 of 262 kB;
  - all JS 428.1 of 520 kB;
  - the tile worker 58.5 of 72 kB;
  - the largest lazy chunk 8.0 of 12 kB.
