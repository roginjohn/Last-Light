# ADR 0026: Power, traps and the Brute

- **Status:** Accepted (B23, 2026-11-10)

## Context
B23 is the night toolkit (BUILD_PLAN §6, mockup 14):
- a generator (fuel), solar, a battery, cables and a load budget
- floodlights (capped shadowed spots)
- traps: spike strip, barbed wire, tripwire alarm
- the Brute targeting gates

The tests needed: the power graph, trap damage and rearm, and Brute targeting. It's done when **losing the generator matters**.

## Decision
1. **Every new piece is a base structure** (`content/structures/power.json` and `traps.json`; kinds `power`, `light`, `trap`). They place on the build grid like stations and have HP, refunds, saves and breach damage the same way.
   - A breach wrecks pieces near it, the generator included.
   - **Traps have no collider** (`walls.solid` 0): they lie on the ground, never block a path, and never count against maze safety.
2. **Cables are automatic:**
   - Power pieces and lights within `cableRange` (10 m) of each other form a **network**.
   - A cable is drawn on the ground for each joining pair (a spanning tree).
   - There's no separate cable piece to place. This saves a lot of fiddly building on phones and still makes layout matter: a light 11 m away is on its own.
3. **The load budget, each tick per network** (`sim/power`):
   - Lights draw only in `lightsOn` (night, dawn).
   - **Solar first:** its watts scale by phase (day 1, dusk and dawn 0.35, night 0).
   - **Then the generators:** they start when solar can't cover the load. Each burns fuel in proportion to its load, at least 30% idle, and is **heard** (a noise every second).
   - **Then the batteries,** up to their rate and charge.
   - Spare power charges the batteries.
   - Lights light in build order while the watts last; the last built go dark first.
   - The numbers: a 400 W generator carries two 150 W floodlights, and its 10-unit tank lasts a full night at that load.
4. **Fuel** is a new item (cars and barrels drop it; the stash starts with 6).
   - To refuel, hold E beside the generator with fuel in the backpack, or in the stash within its reach.
   - So a generator **inside the walls, near the stash** is the easy one to keep running.
5. **Light changes the fight** (`sim/ai/senses`: ground fields that combine with the stealth module's perception):
   - In a lit area Rook is seen at full range.
   - Zombies there are slowed to 0.6: both their **movement and the gap between their blows**, the same as the flashlight's beam.
6. **Traps** (`sim/traps`): each zombie that sets one off spends a use; at none left the trap shows an orange ring until Rook rearms it.
   - **Spike strip:** 35 damage per crossing, at most once per zombie every 3 s; 6 uses.
   - **Barbed wire:** slows to 0.45 (a ground field) and does 6 damage a second while a zombie wades; 10 uses.
   - **Tripwire:** rings an alarm (the feed says which side); 1 use.
   - **Rearm:** hold E beside it for 1.5 s, paying `rearm` (nails or wire).
   - Rearming and refuelling claim the interact key before scavenging does (`base.claim`); repair still comes first.
7. **The Brute goes for the gate** (`sim/ai/gates.ts`):
   - A hunting Brute picks the nearest standing gate once (the feed says "Brute heading for the gate"), walks to it and batters it.
   - When that gate falls, it hunts like the rest.
   - If Rook is in sight and within 6 m, the Brute fights him instead.
8. **The rating counts the toolkit:**
   - 3 per armed trap
   - 4 per light that will light (in a network with fuel or charge)
   So the dusk forecast responds to it.
9. **Rendering** (`render/features/power.ts`):
   - **A fixed pool of spot lights per tier:**

     | Tier | Spot lights | Shadowed |
     | --- | --- | --- |
     | Mobile | 2 | 0 |
     | Low | 2 | 0 |
     | Medium | 4 | 0 |
     | High | 6 | 1 |

     The pool goes to the lit floodlights nearest the camera. It **grows as floodlights are built** (up to the tier's cap) and never shrinks: spot lights cost every pixel even when dark, so a base without floodlights has none, and adding one recompiles the lighting once, while building. **Nightfall never recompiles the lighting**. The shadowed spot redraws its (static) shadow only when it moves to another floodlight.
   - Every lit floodlight also gets a warm additive glow on the ground, so lights without a spot still read as lit.
   - All pieces are **one baked batch**, rebuilt when the set changes. A full base at night costs 227 draws on High (budget 250).
10. **The HUD** (mockup 14):
    - chips under the vitals: fuel (orange while running, red when low), battery, lights lit and traps armed
    - feed lines: fuel, dry, lights on and out, alarm, spent, rearmed, the Brute
    - E prompts with a progress fill
    - build mode's **Traps** and **Light & power** tabs

## Consequences
- **Trap kills (audit, 2026-11-15):** traps damage through `combat.hurt` with cause `trap`, which ignores armor (spikes are a Brute counter, GAME_PLAN §6). Every death emits `combat/death`; a trap kill rolls the zombie's drop and gives `trapKillShare` (0.5) of its XP, so the dawn's defense XP (which already counts armed traps) isn't doubled.
- **"Losing the generator matters"** is a scenario test: ten walkers against the east wall at night. The wall holds **27.8 s with the floodlights on and 19.3 s in the dark** (the test requires 1.25×).
- **Power and traps save** their fuel, charge and uses. Old saves load with none (additive parts, no version bump).
- **Still to come:**
  - lightning knocking out floodlights (weather, B44)
  - electric fences and fire trenches (later traps)
  - sprinklers drawing power (full farming, B42)
- Startup JS grew to 231.7 of 240 kB. The split planned for slice polish (B30) is becoming necessary. (ADR 0028: the check missed shared startup chunks, so the real figure was higher. The audit's bundle work fixed both.)
