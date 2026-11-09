# ADR 0017: Scavenging

- **Status:** Accepted (B14, 2026-11-09)

## Context
B14 makes the world lootable (BUILD_PLAN §6, GAME_PLAN §9):
- containers and gather nodes (trees, rocks, scrap)
- weighted drop tables
- tool tiers: crowbar, axe, pickaxe, wrench
- hold-to-interact that makes noise
- restocking and regrowth

The tests needed cover drop-table distribution and tool gating. It's done when scavenging feeds the inventory.

## Decision
1. **Lootables are content.**
   - `content/lootables/` defines kinds. Each kind has a type (`container` or `node`), the tool it needs, its loot table, how long to hold, its noise radius and its restock time; nodes also set `uses`.
   - `content/sites/` places them. The street has 33: three cars (trunk and engine each), crates, barrels, trash, three houses, the shop, 10 trees, 6 bushes, 2 rocks and a dead tree.
   - Containers can hold **fixed** finds the first time they're opened. The street's tools are found this way: a fire axe in the crates, a pickaxe in the ruined house, a wrench in the open car trunk.
   - Validation checks the references, that nodes have a model and uses, and that fixed finds exist and fit.
2. **Tools are an item property.**
   - `tool` on an item: the crowbar counts as a crowbar, the fire axe as an axe, plus a new pickaxe and wrench.
   - Carried anywhere (in hand, on the belt or in the backpack) counts, so nobody juggles slots to open a crate.
   - Fists open brush, trash, houses and the shop.
3. **The scavenge module** (`sim/scavenge`, a sim system) works on the nearest lootable within reach while interact is held.
   - Rook stops, faces it and works (the same animation as repairing), and it makes noise pulses on the shared noise board that zombies hear.
   - **Containers:** a full hold opens one: fixed finds plus a loot roll. Rook takes what fits. The rest stays inside, and a short hold takes it once there's room. Once emptied, the container restocks after its time.
   - **Nodes:** every completed hold gathers one roll. After `uses` gathers the node is spent and grows back after its time.
   - A wall that needs repair in reach takes the key first.
   - It runs inside the fixed step with a forked RNG, so it's deterministic and replayable.
4. **Loot rolls** (`rollLoot`): `rolls` weighted picks with counts in [min, max], merged by item.
   - **Near home** (within 20 m) rolls and counts are halved, but never below one: scarcity pushes Rook outward (GAME_PLAN §9).
5. **Gather nodes are drawn by scavenging, not baked into the street.**
   - `buildStreet(…, { nodes: false })` still builds them, so the seeded street is otherwise unchanged and the look-dev goldens hold.
   - The node layer is one baked batch, rebuilt only when a node changes state, with stumps, cut brush and rubble for spent nodes.
   - All nodes share one reseeded kit, so materials and the grain texture are shared and the batch is a few draw calls: the mobile crowd scene went from 92 to 95.
   - Living nodes' colliders stay with the stumps.
6. **The base gets a gate.**
   - The home was a closed ring of walls, so in the day/night loop Rook couldn't leave to scavenge.
   - A wall can be a `gate`: bodies with `Body.gates` (Rook) walk through it. For zombies it's a breakable wall like the others.
   - It's tinted warmer so the way out reads.
7. **UI:**
   - The context prompt says what and how ("Chop tree"), what's missing ("Needs a pickaxe", "Backpack full"), and fills a progress bar while held.
   - Finds go to the feed ("+3 Logs").
   - On touch, the existing context button holds interact.
   - A debug-only `teleport(x, z)` on the test hook lets the e2e tests stand Rook next to a lootable.

## Consequences
- More areas (B31) only add site files. New tools are items with a `tool`.
- A per-item loot sheet ("Take all" plus rows, MOBILE_PLAN §5.3) isn't needed while containers hand over everything that fits. It arrives if containers start holding choices worth making.
- The bundle is at 213 of 220 kB. The next big UI feature should check the budget, or split a lazy chunk.
