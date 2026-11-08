# ADR 0013: The day/night cycle

- **Status:** Accepted (B12, 2026-11-08)

## Context
B12 adds the loop's rhythm (BUILD_PLAN.md §6, GAME_PLAN §2):
- a clock and phases: Day (scavenge, ~7 min), Dusk (build, ~1.5 min), Night (defend, ~4–5 min), Dawn (recover, ~30 s)
- lighting that changes through the day
- a hook that slows dusk down while building
- a dawn trigger
- a clock in the HUD

The tests needed cover phase timing and lighting presets interpolating. It's done when a cycle feels right at its default length.

## Decision
1. **The clock lives in the simulation** (`sim/time`), is fixed-step and is deterministic.
   - Phase lengths are content (`balance/time.json`): 420 + 90 + 270 + 30 s = 13.5 min, inside the plan's 13–15 min.
   - The phases map onto clock hours: day 06:00–18:00, dusk 18:00–20:00, night 20:00–05:00, dawn 05:00–06:00. The HUD shows a believable time without the phases needing equal lengths.
   - Every phase change emits `time/phase` (dawn is the dawn trigger), and the day number ticks over when dawn ends.
   - At most one phase change happens per tick, with the overflow carried over, so a long frame can't skip a phase.
2. **Dusk build slow-down hook:** `clock.slowdown(key, on)`. While any key is on and it's dusk, time runs at `buildSlowdown` (0.5). It has no effect in other phases. Build mode (B16) is the first caller; using a set of keys lets several systems ask for it without fighting over it.
3. **Nights run off the clock.**
   - The night director (B10) no longer has its own dusk timer. It waits until the clock emits nightfall, runs its waves, then reports "clear" (waves held) and stays quiet until dawn. At dawn it stands down any leftovers, which wander back to where they came from. At day it resets for the next night.
   - The first night's wave timeouts (100 + 8 + 130 s) fit inside the 270 s night.
   - Night scaling, forecasts and Big Nights belong to the night director proper in B19.
4. **Lighting by clock hour** (`render/lighting.ts`):
   - `DAY_KEYS` place the existing presets through the day:
     - night until 04:42
     - dusk tones at 05:36
     - golden at 06:36
     - day from 09:00 to 15:30
     - golden at 17:18
     - dusk at 18:48
     - night from 20:12
   - Presets are resolved to numbers once. Between keys they blend with smoothstep (colors, intensities, fog and sun direction) into one reused object, so there are no kinks at the keys and nothing is allocated per frame. Fog and background are updated in place.
   - Night stays "genuinely dark" (GAME_PLAN D1), with the sun at under a third of its noon intensity.
5. **The default page is now the loop:**
   - Rook starts at home at 06:00 with the base walls standing and the street's zombies about. Night brings the waves to the base.
   - `?time=day|dusk|night|dawn` starts in a phase, and `?night=first-night` starts 15 s before nightfall.
   - `?spawns=…` (arena, the 300-zombie horde, the benchmark) is a **sandbox**: no clock, no base, fixed lighting from `?light=`. Those pages and their tests behave as before.
6. **HUD:**
   - The night card became the clock card (mockup 06): a sun or moon icon with "Day 1 · 15:40", and a line saying what's next ("Dusk in 3:12", "Night falls in 1:05", "Dawn in 2:10"). During a night the waves take over that line, and walls standing are shown alongside.
   - The cycle bar has day, dusk, night and dawn segments and a marker.
   - Auto theme is now light by day and dark from dusk to dawn.
   - Night pause follows the clock: with it off, menus don't stop the game from nightfall to dawn.

## Consequences
- Phase timing, the slow-down hook, the dawn trigger, a whole clock-driven night and the light blends are unit-tested. Whether the default length "feels right" is part of your G1 playtest.
- Scavenging, farming and fishing (B14+) can schedule work on `time/phase`. B16's build mode calls the slow-down hook.
- Changing a cycle's length is a data change. The "short day" option (8–10 min) will scale these lengths.
