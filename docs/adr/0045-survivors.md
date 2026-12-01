# ADR 0045: Survivors, and a per-chunk budget (B40)

- **Status:** Accepted (B40, 2026-12-01).

## Context
B40 (BUILD_PLAN §6, GAME_PLAN §8.5) opens Milestone M5 · Depth. The plan lists:
- recruitment via distress calls;
- seven roles;
- needs, beds and mood;
- job behaviour;
- injuries;
- the roster (mockup 18).

It delivers up to four survivors. Tests: role effects; neglect gives half the effect, and they never leave. It's done when survivors matter at dawn.

B39 left all JS at 351.9 of 360 kB, and every batch from here adds a lazy chunk.

## Decision
0. **Budget policy: all JS 360 → 420 kB, and a cap on each lazy chunk (10 kB brotli).**
   - What players wait for is startup (still 250 kB) and the one chunk a feature loads when it starts. The total only grows as features are added, and none of it blocks play.
   - So the total gets the room M5's twelve batches need. A new check stops any single lazy chunk passing 10 kB, so no feature can load a big lump mid-game. The High tier's post pass and the dev tools are excepted: they have budgets of their own.
   - After B40: startup 244.8 kB, all JS 359.6 kB, the largest lazy chunk 6.8 kB.
1. **Distress calls** are a new kind of radio message (`distress`, from day 2, weight 3). It names one of the drop sites.
   - The survivors module hears the morning: someone (a name and a role not already at the base, where it can) waits at that site until dusk. The feed says so, and the Radio tab has a card for it.
   - **Recruiting:** Rook holds E beside them for 2 s. With a free bunk at home, they join and walk home. Without one, the prompt says to build a bunk first. Unanswered, the call goes quiet at dusk.
2. **Bunks** are a new station (6 planks, 8 nails, 4 cloth; Workbench I). The base holds one survivor per standing bunk, up to 4 (`cap`).
3. **The seven roles**, whose work lands at dawn (`night/dawn`):
   - **Mechanic:** undoes 30% of the night's damage to walls still standing (from their HP at dusk). Breached walls still need Rook.
   - **Medic:** heals Rook 40, mends the injured and cures an infection.
   - **Cook:** meals stretch: Rook's hunger × 0.75 and stamina regen × 1.25 (modifiers), and the survivors' upkeep × 0.75.
   - **Guard:** stands watch at night, at a post inside the weakest wall. Every 3 s, a shot (14 damage) at the nearest zombie within 18 m.
   - **Scavenger:** a bundle from `survivor-finds` into the stash.
   - **Farmer:** every planted bed watered (`farming/tend`).
   - **Fisher:** 2 raw fish into the stash.
4. **Needs:**
   - At dawn each survivor eats 30 food points from the stash. Food is any item with `use.food`, taken in slot order.
   - Each needs a bunk: the first survivors get the standing bunks, in the order they joined.
   - **Neglect:** hungry or without a bunk, they do `neglect` (half) of their job. Injured, likewise.
   - **Mood:**
     - happy: fed, a bunk, and a cook at the base;
     - steady: fed and a bunk;
     - low: neglected;
     - hurt: injured.
   - **They never leave and never die.** No code path removes one.
5. **Injuries:** a wall broken at night within 10 m of a survivor injures them half the time, for 2 dawns. Injured, they rest in their bunk. A medic mends them at the next dawn.
6. **Jobs as behaviour:** each survivor walks (1.4 m/s) to where their role works by day:
   - the mechanic to the most damaged wall;
   - the cook to the kitchen;
   - the farmer to a garden bed;
   - the fisher to the smoker or the dock;
   - the guard to the post;
   - the medic and the scavenger stay by the house.
   With no workplace, they take a break near the house. At night they sleep in their bunk (the guard watches). This is a small state machine in `sim/survivors/jobs.ts`; full behaviour trees weren't needed for four people with one job each.
7. **On screen:**
   - **In the world:** a figure each, with a pill over their head ("Mara · repairing a wall").
   - **The Survivors tab** (mockup 18): cards with the role, what it does, and chips (Fed or Hungry, Bed, Injured, Mood, Half effect), plus a dashed card for the caller.
   - **The dawn report:** a row each ("Wes · Mechanic: +84 wall HP", or "(hungry, half)").
   - **The feed** tells of calls, joins, losses and injuries.
   - All of it loads after startup. The save part (`survivors`) waits for it (B37's held parts).
8. **Hooks, not imports:** the medic and the farmer send commands (`survival/cure`, `farming/tend`), so the survivors module doesn't import those modules. The cook is a modifier source.

## Consequences
- Survivors matter at dawn: walls come back, Rook wakes healed and fed for less, and the stash gains finds and fish. Feeding them is a real cost (30 food points each, every dawn).
- **Tuning:** `balance/survivors.json` (cap, upkeep, neglect, injury, each role's numbers, names).
- **Not built yet:**
  - **Base levels and visible base upgrades** (mockup 18's left panel): the plan's base level comes with later batches. For now beds are just bunks.
  - **The mechanic maintaining vehicles.**
  - **The guard's earlier warnings.** The dusk forecast already says what comes.
  - **The fisher using traps.** Fish traps come with full fishing in B43.
  - **Survivors in the siege simulation** (a guard shooting while Rook is away).
  - **Survivors as speaking characters** (barks, a portrait).
