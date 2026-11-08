# ADR 0011: Walls, breaching and the night director

- **Status:** Accepted (B10, 2026-11-08)

## Context
B10 brings the defense fantasy (BUILD_PLAN.md §6): wall structures with HP, zombies that attack walls, breaching, a repair action, a simple wave spawner, and death → backpack drop → respawn at home. It's done when one night plays start to finish, with a breach scenario and backpack recovery as tests.

## Decision
1. **Walls are data, not entities.** A base (`content/bases/`) lists wall segments (centre, yaw, length, HP), a home point and named spawn points. The sim keeps walls in flat typed arrays (`hp`, `max`, `active`) indexed by wall id. Walls never move, so ECS components would add queries and nothing else. Real building (B16) can grow these arrays or move walls to entities once players place them.
2. **Walls are tagged collision boxes.** `CollisionWorld.addBox(box, tag)` stores a tag (0 = static world). Bodies slide on walls like any box; sight, swings and claws are blocked by them (`segmentClear`, now also checked by `hitOne` and `strike`). The nav grid is built from the static boxes only (`resolve(..., staticOnly)`).
3. **Nav sees walls as costly, not blocked.** `NavGrid.stampWall` marks the cells a wall covers (inflated by the agent radius) with the wall id. The flow field treats those cells as passable at `wallCost` extra metres, with no diagonal squeezing past them. So the horde walks around an open gate if there is one within `wallCost`, and otherwise goes straight for the wall. A breach clears the cells and invalidates the field, and the next build routes everyone through the gap. `getNav(sim)` makes the nav service shared per simulation (the AI and the base both use it).
4. **Breaching is a branch of the zombie tree.** It comes first: when the target is the player, there's no clear line to him, and the flow field leads into a wall cell just ahead, the zombie swings at the wall (`ai/wallHit` with its `structureDamage`). Swings share one timeline with claws (`swingAt`: wind-up, blow, recovery, cooldown), so dodging, stagger and interrupts work the same. Brutes have `structureDamage` 30 against a walker's 6.
5. **Night zombies are hunters.** `brain.alert(e)` sets a blackboard flag: hunters always know where Rook is (as if they'd just seen him) and don't drop to the far LOD. `brain.reset(e)` clears a recycled entity's blackboard on spawn.
6. **Repair is hold-to-interact.** Holding E (`player/input.interact`) within `repairReach` of a damaged or breached wall puts Rook in the Repair state (stands still, faces the wall, plays `rook-build`) and adds `repairRate` HP per second. A breached wall stands again at `rebuildFraction` of its HP, but only once nobody is standing in it.
7. **Going down drops a backpack.** On `player/down` the base stores Rook's weapon and durability at that spot and leaves him bare-handed; he gets up at the base's home (`player.home`). Walking within `backpackPickup` gives the weapon back. Dying unarmed leaves the older backpack where it was. Full death rules come with survival in B14.
8. **The night director is a small state machine** (`sim/base/night.ts`): dusk → wave 1 → gap → wave 2 … → dawn. A wave spawns its groups around the named spawn points and alerts them. It ends when all of its zombies are dead or after its `timeout`. At dawn the leftovers stop hunting and wander back to where they came from. Phase changes emit `night/phase`.
9. **Rendering:** each wall segment is one instance of a baked barricade model (a few instanced draws for all 18 segments), darkened by damage and shaken by hits. Broken segments switch to a rubble instance with a burst of pooled splinters. The backpack bobs where Rook fell. A plain DOM banner shows the phase, countdown, walls standing, zombies left and a context hint until the B11 HUD.
10. **Night mode is opt-in for now:** `?night=first-night`. The default page stays the free-roam street until B12 brings the day/night cycle.

## Consequences
- The breach scenario, repair, backpack and a whole night run deterministically in Node (`tests/scenarios/base.test.ts`). A Rook who just stands and swings loses walls in both waves and goes down many times, so there's balance tuning for G1.
- Adding a night or a base is a data-only change. References are checked: a night's base, zombies and spawn points must exist.
- A wall cell only blocks zombies when the field leads them into it. A zombie already inside the base ignores walls it isn't facing.
