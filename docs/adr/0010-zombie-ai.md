# ADR 0010: Zombie AI v1: reactive trees, utility targets, in-sim flow fields

- **Status:** Accepted (B09, 2026-11-08)

## Context
B09 makes zombies hunt (BUILD_PLAN.md §5.8): behavior trees with a blackboard, utility targeting, sight and basic hearing, a nav grid, a flow-field worker, stuck handling, Walker and Runner archetypes, and simulation LOD hooks. It's done when 300 agents behave stably within budget, and a scenario must show 100 agents reaching the goal with none stuck after 60 s.

## Decision
1. **Reactive behavior trees** (`sim/ai/bt.ts`): selector, sequence, condition, action, inverter. Trees are built once per archetype and evaluated from the root every tick, so a higher-priority branch (attack) interrupts a running one (chase). Per-agent state lives in typed-array blackboards; ticking allocates nothing.
2. **Senses and decisions on a staggered schedule:**
   - Sight: a range and cone per zombie type (shorter when the player crouches), plus an always-aware radius, blocked by walls via an allocation-free segment test.
   - Hearing: a noise board fed by swings that connect (weapon `noise`) and sprint footsteps.
   - Utility scoring picks the seen or remembered player against the newest noise, with hysteresis.
   - Decisions run at `decisionHz` near the player (8 Hz requested, which is every 3 ticks at the 20 Hz sim, so about 6.7 Hz) and `farDecisionHz` further out, staggered by entity id. Steering and attacks run every tick.
3. **Archetypes:**
   - Walkers chase and claw.
   - Runners flank (approach offset to the side, lurch at chase speed).
   - Brutes are walkers with heavier stats (gate smashing comes with walls in B10).
   - Attacks commit to a wind-up from data, so a well-timed dodge makes them miss.
4. **Flow fields run inside the simulation, not in a worker.** This is a deliberate change from the plan. A worker answers at unpredictable times, so the sim would become non-deterministic, and determinism is tested and needed for replays and the siege sim. The field is a 72 m window around the goal, with Dijkstra and 8 directions, no corner cutting, and reused buffers. It's rebuilt only when the goal changes cell. First version 5.6 ms on the street; after copying the window's walls locally and using typed neighbour tables, **1.1 ms** (measured in Node on the dev machine). Chasers seek directly when they can see the target, and follow the field when they can't.
5. **Crowd behavior:**
   - Separation against the agent grid makes zombies spread round Rook instead of stacking.
   - No progress for `stuckTime` triggers a sidestep for `unstickTime`.
   - Simulation LOD: full AI near (`lodNear`), slower decisions out to `lodFar`, plain wandering beyond.
6. **Player downs** (placeholder until survival rules in B14): Rook lies still for `respawnTime`, gets up at the spawn with `respawnGrace` invulnerability, and the crowd forgets him, so there's no spawn-camping.
7. **Visuals:**
   - Crowd instances pick idle, shamble or lurch by speed, at a matching rate, keeping their cycle phase (`CrowdBatch.retime`).
   - Hero zombies claw while attacking.
   - Rook flinches when hit and falls when downed.

8. **Fix found while testing:** GTAO's depth/normal pass uses one override material, so crowd instances went in unskinned and left dark AO ghosts on High (since B05). Two no-op composer passes now hide `userData.noAO` objects (crowds, particles, decals) around GTAO.

## Consequences
- Measured: 100 walkers around the real street all reach Rook within 60 s; 300 aware zombies stay under 4 ms per tick in Node; in the browser the 300-zombie scene ran at 0.87 ms per tick of sim time.
- If a later map needs bigger fields, the field can be time-sliced across ticks, which keeps it deterministic, before a worker is reconsidered.
- Walls (B10) will update nav cells incrementally and add a "weakest wall" target to the utility scoring.
