# ADR 0023: Progression: XP, perks, blueprints and the dawn report

- **Status:** Accepted (B20, 2026-11-09)

## Context
B20 gives the player reasons to keep going (BUILD_PLAN §6, GAME_PLAN §10, mockup 11):
- the dawn report
- XP
- 4 skill trees (as data)
- perk modifiers
- blueprints

The test needed: perks apply and stack correctly. It's done when the loop closes.

## Decision
1. **Modifiers** (`sim/progression/modifiers.ts`): one store per simulation of named sources (each perk now; gear, survivors and blueprints later).
   - A stat's value is `(base + Σadd) × Πmul`. The order of sources never matters.
   - Modules read a stat where they use it, so nothing caches a stale number. The exceptions rebuild on change: the player's tuning watches the store's version, and the backpack grows on `progress/modifiers`.
2. **16 stats** (`content/schemas/progression.ts`), each wired at its point of use:
   - looting: time and noise
   - backpack slots
   - movement and combat: sprint speed, stamina per swing, melee damage, stamina per dodge, armor
   - base and building: repair rate, the demolish refund share, wall HP (for pieces built or upgraded from then on)
   - crafting time (by hand and at stations)
   - survival: food and water drain, healing amount, stamina regeneration
3. **Perks are content** (`content/skills/`): **4 trees × 4 tiers** (Scavenger, Fighter, Engineer, Survivor).
   - A perk costs one skill point. Tier n needs n − 1 perks of its tree.
   - Validation rejects gaps in a tree's tiers.
4. **XP:**
   - **Kills:** the zombie's `xp`, +20% in a wave called by the bell (B19's promise).
   - **Crafting:** 2 per item.
   - **Blueprints:** 25 each.
   - **The dawn:** (40 + 5 × the night's number) for surviving, plus 10 per 100 defense rating, **all × the dawn bonus** (B19's breach cost).
   - **Levels:** level n → n+1 needs 100 × 1.3^(n−1) XP (cap 30). Each level gives a skill point.
5. **Blueprints are items** (category `blueprint`, with the recipe they teach). A recipe marked `blueprint` can't be crafted until one is found.
   - They're **learned the moment one is picked up**, and the item is used up.
   - Sources:
     - the **Big Night boss** (it always drops one)
     - rare finds: the shop (batteries), houses (antibiotics) and car engines (the fire axe)
   - New recipes: fire axe and batteries at the workbench, antibiotics at the kitchen.
6. **Zombie drops (a fix found in the review):** zombie loot tables have been in content since B04 but were never rolled.
   - Now Rook's kills roll them.
   - Loot tables gained a `chance`: walkers 25%, runners 30%, Brutes and the boss always.
   - A drop is a small pouch on the ground. Drops within 1.5 m join; they're picked up by walking over them and gone after 5 minutes.
7. **The dawn report** (mockup 11):
   - At dawn the game **pauses** behind the report: the night's rows, the XP with its breakdown, the level, new blueprints and tonight's number.
   - With points to spend, the four skill trees sit beside it (on phones, a Report / Skills switch).
   - **Start day** (or Esc) closes it.
   - Perks taken while the sim is paused apply at once, between ticks, so replays stay deterministic.
8. **UI:**
   - The inventory's **Skills** tab: four columns on desktop, one tree at a time on phones.
   - A **level badge** on Rook's avatar, orange with points to spend.
   - The pause menu's **Character** page: level, XP, points and the perks taken.
   - Feed lines: level up, a perk learned, a new blueprint, items picked up.
9. **The startup budget:** view builders (crafting, build mode, skills, the dawn) moved into small chunks loaded right after startup, from `features/views/`.
   - They import only leaf modules (`views/shared.ts`). A view chunk that imports a feature module makes Vite split most of the game into a shared chunk that the startup budget doesn't count, which happened during this batch and was caught.

## Consequences
- Save/load (B21) stores level, XP, points, perks and learned blueprints (all plain data); the modifiers are rebuilt from the perks.
- Account-wide carry-over (skills and blueprints across maps, GAME_PLAN §10) comes with maps (B31+).
- More stats join the list as features need them (traps, power, Scout).
