# ADR 0019: Survival meters (and the split size budget)

- **Status:** Accepted (B16, 2026-11-09)

## Context
B16 adds needs that matter but don't nag (BUILD_PLAN §6, GAME_PLAN §5):
- food, water, stamina and health regen rules, with graded consequences and warning states
- eating and drinking
- infection as a Hard flag

The tests needed cover decay and threshold math, and that there's never an instant death. It's done when the default rates are tuned for one cycle.

Separately, the size budget (220 kB of brotli JS) counted **all** chunks, lazy ones included, and B15 left it at 216 kB.

## Decision
1. **Survival is a sim module** (`sim/survival`) driven by `balance/survival.json`.
   - **Food** drains 0.075/s and **water** 0.13/s at rest, ×1.6 while active (sprinting, swinging, dodging, working). Both start full.
   - **Graded consequences:**
     - below 25% a need warns
     - below 10% stamina stops regenerating (`Player.regenScale`)
     - at empty, health drains slowly (food 0.35/s, water 0.5/s)
     - from full health with both empty it takes about two minutes to go down: **never an instant death**, and every step shows on the HUD and in the feed first
   - **Health regenerates** at 0.6/s when both needs are at least half and Rook hasn't been hurt for 8 s.
   - Going down lifts low needs to 30% and clears an infection (he wakes at home).
2. **Item use is content.**
   - An item's `use` effect (food, water, health, cures) says what it does: canned food +45 food, a water bottle +40 water, a bandage +25 health, antibiotics cure (a new item in house and shop loot).
   - The inventory announces `inventory/use` (quickbar key, or Use/Eat/Drink in the inventory), and survival consumes the item and applies it.
   - Items without a use still say they can't be used yet.
3. **Quiet damage:** `combat.hurt` removes health without a hit event (no blood, knockback or numbers). At 0 the target dies like any other, so Rook goes down and gets up at home.
4. **Infection (Hard)** is a setting, off by default, and reaches the sim as a command, so replays stay deterministic.
   - A zombie hit infects with a 15% chance.
   - Five minutes later it starts to hurt (0.3/s) and blocks regeneration until antibiotics cure it. The HUD shows a timer.
5. **Tuned for one cycle** (810 s), checked by a scenario: starting full with the starting kit and active a third of the time, eating and drinking when warned keeps Rook at full health all day. Water warns during the day (it matters), food at most once (it doesn't nag), and no need runs empty.
6. **The size budget is split** (`.size-limit.json`): **Startup JS** (`index` + `three.core`, loaded before play) stays at **220 kB**, and **all JS** including lazy chunks is capped at **280 kB**.
   - The menus (pause, inventory, content warning) load on demand and are preloaded 1.5 s after startup, so they still open instantly.
   - Shared menu styles moved into the theme.
   - Startup went from 216 to 199 kB; with B16 it's 201 kB.
   - The plan only budgets the initial download, and splitting is how a growing game keeps it.

## Consequences
- Cold and heat (map rules), cooking and meal buffs, and rain filling bottles come with their batches and only add terms or items.
- New screens should be lazy chunks by default. Startup JS has about 19 kB of headroom.
- **Since the audit (ADR 0028)** "startup" means everything `dist/index.html` loads (the entry and its modulepreloads), not two files by name. The old check missed the shared chunks the bundler split out.
