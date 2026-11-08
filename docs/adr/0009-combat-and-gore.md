# ADR 0009: Melee combat, hit-stop outside the sim, pooled gore

- **Status:** Accepted (B08, 2026-11-08)

## Context
B08 is the core verb: weapon data, swing arcs, a damage pipeline, knockback and stagger, durability, feedback tiers (shake, hit-stop, particles, damage numbers), and blood with an Off/Low/Full setting. The tests must cover damage maths, durability, hit-stop not blocking input, and the gore setting; "done when" requires that nothing allocates per hit.

## Decision
1. **Combat is a per-simulation module** (`getCombat(sim, content)`, created on first use) with Health, Defense, Knockback, Stagger and Dead stores. Player, zombies and later survivors share it.
2. **Swings** run a wind-up → impact frame → recovery timeline from weapon data (`windup`, `cooldown`, `arc`, `range`). The impact frame sweeps an arc using an **agent grid** (moving bodies in a 2 m hash, rebuilt each tick, query results reused), which B09 will reuse for crowd separation.
3. **Damage pipeline:** armor (blunt weapons pierce `bluntArmorPierce` of it), then crit, then knockback (resisted per zombie type, spread over whole ticks so the distance matches the data exactly), then stagger, then death. Bodies of the dead stop blocking movement and are cleared after `corpseLinger`.
4. **One reused hit event object** per combat module (`combat/hit`): listeners copy what they need. `EventBus.emit` no longer copies its handler set.
5. **Hit-stop lives outside the simulation**, in `SimDriver`. On impact the fixed-step clock stops for the tier's hit-stop (35–90 ms) and effects freeze, while input keeps queueing as commands. The sim stays deterministic (no wall-clock state), and a press during a freeze plays out on the next tick (tested).
6. **Feedback tiers** (small, medium, large, one tier up on a kill) come from `balance/combat.json`: camera trauma (scaled by the screen-shake setting), hit-stop, and particle count.
7. **Gore** (GAME_PLAN D3), from the `gore` setting (default Full; `?gore=` to test):
   - Full: directional sprays, landing splats, a spreading pool on kills.
   - Low: a short spray and one small splat.
   - Off: dust puffs, no blood.
   - No dismemberment. The settings UI, first-launch warning and parental lock come in B11.
8. **Pools for everything:**
   - particles: 512 instanced cubes, ring-allocated
   - decals: 128 instanced discs; growth and fade in the shader from per-instance timings and a time uniform
   - damage numbers: 24 DOM labels, with cached number strings
   - zombie deaths: dying zombies get priority hero slots for the death clip, with a baked lying-still loop as fallback
9. The `!` exception for in-range typed-array reads (ADR 0003) extends to `src/render/vfx/**`.

## Consequences
- Weapons, feedback and gore are tuned in data and settings, with no code changes.
- What's verified for "nothing allocates per hit": one event object for every hit, pool sizes fixed after 1,000 hits, and no array or temporary objects in the hit paths. Damage-number positions update DOM style strings each frame (a per-frame cost, not per hit); the HUD rework in B11 can move them to a canvas layer if profiling asks for it.
- Zombies don't attack yet (B09), so Rook's health and the dodge's invulnerability frames aren't tested against real hits until then.
