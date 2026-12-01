# ADR 0040: Driving (B35)

- **Status:** Accepted (B35, 2026-12-01). The **driving feel gate** is with you; if it fails, the plan's fallback is Rapier for vehicles (BUILD_PLAN §2).

## Context
B35 (BUILD_PLAN §6, GAME_PLAN §13) makes vehicles drive. The plan lists:
- a raycast vehicle;
- fuel use and engine noise;
- limited ramming (mass ratio, wear);
- headlights;
- a trailer and the motorbike;
- the vehicle HUD;
- parked-vehicle damage at night.

It's done when the driving feels good to you. Tests cover handling regressions and fuel math.

## Decision
1. **Arcade handling, our own code, no physics engine** (`sim/vehicles/handling.ts`, pure):
   - A kinematic bicycle model with grip:
     - Throttle pushes the vehicle along its heading up to its top speed.
     - The front wheels turn it at speed ÷ wheelbase × tan(steer), so it can't turn standing still, and a longer wheelbase turns wider.
     - Sideways slip dies away by its grip. The handbrake keeps a third of the grip, so the tail steps out.
     - Coasting rolls it to a stop.
   - The ground is sampled under it ("raycast" in that sense):
     - Off the road it tops out at `offroad` of its speed; all-terrain wheels add a quarter.
     - Wading-deep water slows it to 30%.
     - Swim-deep water stops it like a wall.
   - The ground under its axles tilts the model (render only).
   - Each vehicle's numbers are data (`handling` in `balance/vehicles.json`): mass, size, wheelbase, acceleration, braking, steering, grip, reverse and off-road shares, and whether Rook rides in the open.
   - Deterministic like the rest of the sim.
2. **"Point where you want to go"** is the same on keys and touch:
   - The stick or WASD (camera-relative) is the way to drive, and its length is the throttle. The wheel turns toward that way.
   - With the stick well behind, it brakes, then backs up turning until the way is ahead: a three-point turn that ends driving forward.
   - Space (touch: Brake, held) brakes. Click or H (touch: Horn) sounds the horn. L (touch: Lights, in the crouch place) toggles the headlights. E (touch: the context button) gets in, and gets out once it's nearly stopped.
   - **On touch there's no separate Gas button:** the stick is the gas. This departs from MOBILE_PLAN §4.5 ("Gas and Brake replace Attack and Dodge"); the feel gate decides.
3. **Getting in, out and around:**
   - E beside a vehicle whose required slots are all filled gets in.
     - Rook sits in it, and the camera follows.
     - In the pickup he's shut inside, where hits can't reach him. On the bicycle and motorbike he rides in the open.
   - A vehicle missing a part (or with one worn out) says what it needs.
   - Holding E pours fuel from the backpack (1 L per can, every half second).
   - A trailer hitches with E when the pickup's tail is at its hitch. It follows on a fixed-length tow (a rope-follow trailer), costs a quarter of the acceleration and 30% more fuel. (B35 added its cargo to the pickup's; since B36 it has its own cargo, reached beside it: ADR 0041.)
4. **Fuel, noise, ramming and wear:**
   - Fuel: litres per km at the engine's rate (×1.3 towing), plus 0.4 L/h idling. A dry tank gives no throttle. A full pickup tank is 24 km.
   - Noise: the engine is heard at its noise × (40% idling … 100% at top speed), twice a second. The horn is heard 60 m off, at most every 1.5 s: a lure.
   - Ramming (`ramOutcome`):
     - Below 3 m/s a zombie is only pushed.
     - Above that it takes 7 per m/s, × the mass ratio, × (1 + ½ per ram level), and the vehicle keeps most of its speed.
     - A Brute, or anything three times too heavy for the vehicle (anything at all for a bicycle), stops it dead and only staggers.
     - Every hit wears the front part: the ram bar while it lasts, else the engine, else the wheels. Wear is divided by (1 + ram level).
   - Wear: driving wears the engine, wheels and chain per km. A hard knock on the world (over 5 m/s) wears the front. Zombies touching a vehicle batter a random part.
   - **A worn-out required part counts as missing:** the vehicle won't go until it's repaired or replaced.
   - **Repair on the Garage lift:** 2 scrap metal and 1 tape give back a quarter of a part's durability, in 10 s.
5. **Night:** each night hour wears every part of a vehicle parked more than 10 m from a standing Garage by 1. Beside the Garage it's safe.
6. **Headlights:**
   - A cone (half-angle 0.45 rad) as far as the vehicle's light reach (the pickup's built-in 14 m, the motorbike's 12 m, plus floodlights).
   - It lights the ground and slows zombies in it to 60%, through the ground fields the floodlights use.
   - One spot light rides on the driven vehicle, always in the scene and dark when off, so switching never recompiles materials.
7. **The motorbike** (restore) is found as Dusty at the Mirror Lake campground: 95 km/h, 12 L, 6 cargo, loud, Rook in the open. **The trailer** is crafted from a frame at the Garage.
8. **Where it lives:**
   - Positions, fuel and the hitch go in the garage's save part (optional fields, so B34 saves load).
   - The driving sim, the vehicles' models, the vehicle HUD, and the garage and driving prompts and feed all load in chunks after startup. The startup bundle keeps only the glue.
   - The player gained a `seated` state. Interact now counts as held for a tick if any frame in it held it, so a one-frame tap is never lost.
9. **Budgets:**
   - **Dev tools** (map editor, look-dev, animation viewer, debug overlay) get their own budget, 14 kB (7.3 kB now). The all-JS budget is now what players can load: **330.8 of 340 kB**.
   - **Startup is 249.5 of 250 kB.** The next batch has to start with a startup lever (touch controls only on touch devices, ADR 0028, with a phone budget; or more of the strings out of startup).

## Consequences
- **The feel gate:** drive the pickup and the motorbike on the road, off it, through a crowd, and into a three-point turn. Every number to tune is in `balance/vehicles.json` (`handling`, `drive`).
- **Boats (B36)** reuse the seated state, the driving input, the HUD and the slots; their handling is buoyancy, not wheels.
- **Cargo storage** (putting things in a vehicle's cargo space) came with boat cargo in B36 (ADR 0041): each vehicle has its own.
- **Not modelled yet:** wheels that spin with speed, skid marks, engine sound (B29's mixer has no engine loop yet), and zombies deliberately going for parked vehicles (they batter what they touch).
