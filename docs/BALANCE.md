# Balance report (B57)

How hard Last Light is, what a day of scavenging buys, and where the economy pinches. The numbers come from the campaign harness (`src/sim/tuning/`, ADR 0062): 100 seeded campaigns per difficulty, played headless by a model of a typical player. Rerun it with `npm test -- tuning`, or in the game with `?tune=1` (the tuning panel).

**The model is a guide, not the verdict.** It plays a typical player well enough to compare settings and find outliers. G5 (a full campaign with every system, played by you) confirms it or sends it back.

## The model
A campaign is played one day and one night at a time until the rescue (or 40 nights).

**A day** (`campaign.ts`):
- Walls are fully repaired by morning.
- The day's income is the expected yield of a typical day's searches, times luck (0.6–1.4, seeded). Logs are sawn into planks.
- **A typical day's searches:**
  - 2 crates, 4 trash piles, 2 barrels;
  - 3 car trunks and 2 engines;
  - 3 houses, 1 shop and 1 tool locker;
  - 6 trees, 4 rocks and 2 dead trees.
- **Spending, in order:**
  1. A relay mast, from day 3, when it can be paid for.
  2. Up to 3 wall upgrades, gates first from day 2. Scrap is turned into nails when nails run short (1 scrap → 6 nails).
  3. The kit: spike strips at the approaches, then a generator and two floodlights.
- **Weapons:** a crowbar from day 1, a machete from day 3 and a fire axe from day 7. Rook uses whichever kills each zombie fastest.
- **Help from survivors and Scout:**
  - from day 4: 2 spike strips;
  - from day 6: 3 strips, a guard and the floodlights;
  - from day 9: 4 strips, 2 guards and a medic.
- **Noise:** 40 s a day of loud work, which feeds the director.

**A night** (`hold.ts`): the real director plans the night (`planNight`, then `adjustPlan` with the base's rating, noise, weakest wall and gate). Then each wave goes through the siege simulation (`simulateWave`, ADR 0043), with Rook defending:
- **Killing:** Rook kills groups as they arrive, the hardest hitters first when they arrive together.
  - He lands 80% of his swings.
  - He fights for 60% of each wave and repairs for the rest.
  - A melee swing cleaves into crowds: up to 1 + 0.8 × arc/120 zombies.
  - Guards, Scout and the spike strips add their damage per second.
  - Each group's walls take damage in proportion to how long it stays alive.
- **Repairs:** half of the gap between waves goes on repairs. In-wave repairs go to the walls that are being hit.
- **Breaches:** a broken wall lets half the group through (`BREACH_FLOW` 0.5).
  - Those zombies hurt Rook while he kills them. 30% of their blows land.
  - Rook heals 40 over the night (bandages, food, the medic).
  - **A down:** the damage after healing reaches his health. A down loses 30% of the stockpile; with permadeath it ends the run.
- Between nights, broken walls go back up at the rebuild fraction, then are repaired by morning.

**The Final Night** is two nights after the last mast. Surviving it is the rescue.

## Economy curves
A typical day brings in about:

| Material | Per day | Used for |
|---|---|---|
| Planks | 58 | wood walls, crafting |
| Nails | 22 | walls, traps |
| Scrap metal | 10 | scrap walls, spike strips, generator, floodlights, nails |
| Stone | 10 | stone walls |
| Wire | 3.4 | masts, generator, floodlights |
| Electronics | 0.9 | masts, floodlights |
| Batteries | 1.9 | masts, the flashlight |
| Machine parts | 1.5 | generator, vehicles |

What a typical day pays for:

| Item | Cost | Days of income |
|---|---|---|
| Scrap wall upgrade | 8 scrap, 8 nails | 0.8 |
| Spike strip | 4 scrap, 10 nails | 0.45 |
| Floodlight | 3 scrap, 3 wire, 1 electronics | 1.1 |
| Generator | 8 scrap, 2 machine parts, 4 wire | 1.4 |
| Relay mast | 2 electronics, 3 wire, 1 battery | 2.1 (electronics) |

So a mast takes about two days of electronics, and five masts take about ten days from day 3. The rescue usually comes around night 13.

## Results
100 seeds each, Campaign settings, with each preset's horde and loot.

| | Easy (horde 0.85, loot 1.1) | Normal | Hard (horde 1.1, loot 0.95) |
|---|---|---|---|
| Clean wins (rescued, never down) | **91%** (target 75–100%) | **43%** (35–70%) | **18%** (10–45%) |
| Rescued at all | 100% (98–100%) | 100% (95–100%) | 100% (90–100%) |
| Median rescue night | 12 (9–14) | 13 (10–16) | 14 (11–20) |
| Nights 1–6 held | 69% (55–100%) | 60% (45–90%) | 52% (30–80%) |
| Nights 7–13 held | 31% | 21% (10–60%) | 13% |
| Big Nights breached | 100% | 100% (50–100%) | 100% |
| Final Night: Rook down | 7% (0–25%) | 55% (25–65%) | 75% (40–90%) |
| Downs per campaign | 0.09 | 0.57 (0–1) | 0.95 |

Every preset is within its bands (`src/sim/tuning/bands.ts`), and a unit test holds them there. With permadeath on Normal, 43% of runs are rescued (a down ends the run): permadeath turns a hard final night into a lost run more than half the time.

**What the bands mean:**
- **Easy:** most players finish without going down.
- **Normal:** the Final Night is a real fight; about half go down once and get back up.
- **Hard:** going down is expected, and a clean win is an achievement.
- **Every preset:**
  - Early nights are winnable with the starting walls and a crowbar.
  - The middle nights mostly break a wall, and the work is repairing it.
  - Big Nights break through. That's their job.

## Changes in B57
Before B57, Normal had no clean wins: Rook went down on every Final Night, and the middle nights almost never held.

| Normal, 100 seeds | Clean wins | Nights 7–13 held | Final Night down |
|---|---|---|---|
| Before (growth 1.12, Final ×1.6) | 0% | 7% | 100% |
| Growth 1.10 only | 11% | 21% | 89% |
| Final ×1.35 only | 16% | 7% | 84% |
| **Both (B57)** | **43%** | **21%** | **55%** |

1. **The director's nightly growth: 1.12 → 1.10** (`balance/director.json`). At 1.12 the budget had doubled by night 7 and grew faster than a day's scrap could upgrade walls. At 1.10 the middle nights are hard but repairable.
2. **The Final Night: ×1.6 → ×1.35** (`balance/campaign.json`). On top of a growing budget, ×1.6 was a Big Night and a half that no typical base held. ×1.35 is still the biggest night of the run.
3. **Difficulty presets** (`core/difficulty.ts`): New game's Campaign and Endless now have Easy, Normal and Hard, which set the horde and loot knobs. Custom keeps its sliders.

## Findings and recommendations
- **Planks pile up; scrap is the choke.** A typical player has hundreds of planks by mid-game. Scrap metal goes into walls, nails, traps, the generator and the floodlights, so it's the bottleneck from day 4 on. **Recommended for G5:** watch whether this feels like a choice or a grind. If it's a grind:
  - give planks a late use (plank-and-scrap walls, or charcoal for the forge);
  - or add a scrap recipe from vehicle wrecks.

  Costs aren't changed in B57.
- **Big Nights always breach.** That's intended (they're named, forecast and survivable), but the first one (night 7) is where Normal's downs start. If G5 finds night 7 a wall, lower `bigNight` (1.5) before the growth.
- **The Final Night is the run's spike.** On Normal, 55% go down there. With permadeath that's the most common way to lose.
- **Masts pace the run.** Electronics, not effort, decide when masts go up. A campaign that drags most likely has thin electronics: they come from tool lockers, shipping containers, car engines, the shop and radio supply drops.

## Tools
- **The harness:** `runHarness(content, nightId, run, runs, profile)` → a report, and `outOfBands(report, BANDS[difficulty])`.
- **"Can this wall hold?":** `canHold(content, nightId, base, walls, day)` takes tonight's real walls and plan, and gives the outcome with the walls alone and with Rook defending.
- **The tuning panel** (`?tune=1`, dev only):
  - the director's growth, Big Night and Final Night multipliers, horde and loot;
  - a preset to judge against;
  - "Can tonight’s walls hold?" on the running game's walls;
  - "Run 100 campaigns" on the panel's numbers. These change the harness only, never the running game.

  It's also on `window.__llTune` in the console.
