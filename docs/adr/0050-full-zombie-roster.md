# ADR 0050: The full zombie roster (B45)

- **Status:** Accepted (B45, 2026-12-03).

## Context
B45 (BUILD_PLAN §6, GAME_PLAN §7) asks for threat variety:
- the Crawler, the Screamer and the Bloater, and the horde boss's escorts;
- zombies that evolve on nights 15, 20 and 25;
- roaming hordes on the map.

It delivers mockup 10 (the roster). Tests: each type's counter works (a scenario per type). Done when nights 1–30 show the intended variety.

Before B45 there were the walker, the runner, the Brute, the Drowned (B33) and the horde boss (B19's Big Nights). Startup is tight (244.6 of 250 kB), so everything new loads after it.

## Decision
1. **Four new zombie types** (`zombies/common.json`), with new visuals and behaviours:
   - **Crawler** (40 HP, slow, 12 damage): hides under cars and in the grass, and grabs Rook's legs.
   - **Screamer** (35 HP, sight 22 m): its shriek calls every zombie within 100 m.
   - **Bloater** (90 HP, slow): bursts into a toxic cloud when it dies.
   - **Armored walker** (70 HP, armor 0.45): a walker in scrap armor.

   Day roamers include Crawlers by danger ring (`crawlers` per ring in the map, 10–15% out of town).
2. **The director's roster** (`balance/director.json`) adds the Crawler (from night 4), the Screamer (night 6) and the Bloater (night 8), each with a share and a cost.
   - Three optional rules carry the evolution (GAME_PLAN §7):
     - `armor` (night 15): 40% of the walkers come armored.
     - `packs` (night 20): Screamers come in whole packs of three (counts are rounded up to packs and never split between waves).
     - `escorts` (night 25): the boss brings two Brutes and four runners. Room is kept for them in the last wave, so a wave never passes `maxPerWave`.
   - Placement: walkers and Bloaters mass at the target, runners, Crawlers and Screamers spread out (packs together), others come by the gate.
   - The radio warns at dusk of the night each rule starts.
3. **A roster module** (`sim/roster`) loads after startup with its feature, like hazards. Its balance is `balance/roster.json` (optional, late content). Each type's counter is in its rules:
   - **Crawler** (`crawler.ts`): every Crawler hides when it spawns (no visual, no ?/! marker, still). Night-wave Crawlers (hunters) come out in the open.
     - Light finds it (a flashlight or a floodlight), so do Scout's nose (15 m) and any hit. Found, it is an ordinary slow zombie.
     - If Rook walks within 2.2 m of a hidden one with a clear line, it grabs: he is pulled in, takes 1.5× its damage and is held for 1.2 s.
   - **Screamer** (`screamer.ts`): one that sees Rook stops and draws breath for 1.4 s, then shrieks.
     - A shriek alerts every zombie within 100 m and makes a 100 m noise. It waits 15 s before the next.
     - Killing or staggering it while it draws breath cuts it off (a quarter of the wait).
   - **Bloater** (`bloater.ts`): when one dies it leaves a toxic cloud (3.2 m, 8 s).
     - Rook takes 6 a second inside, unless he wears the gas mask (B44). Zombies inside take 5 a second.
     - So kill it with a trap or a long reach, or wear the mask. Ranged weapons are B50.
   - **Roaming hordes** (`hordes.ts`): three hordes of 8–14 drift across the map, at least 200 m from home and never within 120 m of it.
     - They move toward noises they hear (160 m) or to a waypoint, on land.
     - Within 55 m of Rook a horde gets bodies (spawned zombies with a share of runners and Crawlers). Beyond 95 m it is a dot again, keeping its size.
     - Within 60 m it is spotted and goes on the map. A horde wiped out comes back two days later.
   - **The field guide:** a type is met when one comes within 12 m in sight, or when Rook kills one.
   - Saved: the field guide and the hordes (position, size, spotted, gone).
4. **On screen** (the roster chunks):
   - each new type's crowd archetype (`assets/builders/roster.ts`): the Crawler on its belly, the thin Screamer with its head thrown back, the swollen Bloater, the armored walker's plates and bucket helmet. Late archetypes register into the crowd system after startup (`addLateZombieCrowds`); the render bridge skips a zombie whose visual isn't registered yet and picks it up once it is;
   - a ring spreading from a shriek and a green dome for each cloud;
   - the **field guide** on the Character page (mockup 10): every type, its threat (1–3), what it does, and its counter once met;
   - roaming hordes on the map (a new pin kind);
   - feed lines for every event.
5. **Crowd rigs are pluggable:** `createZombieCrowd` takes a rig builder, and the crowd registry is per sim, so a late chunk adds archetypes.
6. **Content checks:** the evolution rules' zombies and the Bloater's mask must exist.

## Consequences
- Nights 1–30 change: night 4 adds Crawlers, 6 Screamers, 8 Bloaters (five or more kinds from night 8, six or more from 15), 15 armor, 20 Screamer packs, 25 boss escorts. Days have Crawlers in the grass and hordes to steer round.
- Every type has a counter that works in a test: the flashlight or Scout for Crawlers, a quick kill for Screamers, traps, reach or the mask for Bloaters, blunt weapons (half through armor) and traps (all the way) for armor, defenses for the boss.
- Startup is 245.6 kB (+1.0: the director's rules, the spawn event, the roster hook and the store's field-guide signal).
- **Tuning:** `balance/roster.json` and the roster in `balance/director.json`.
- **Not built yet:**
  - **Ranged weapons** (B50): the Bloater's best counter today is a trap.
  - **Crawlers placed under specific cars** (they hide where they spawn).
  - **Hordes pathing round water** (they stay on land by stepping, not by the nav grid).
  - **Hordes joining the night's waves** (B47, Horde Tides).
