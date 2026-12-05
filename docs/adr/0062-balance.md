# ADR 0062: Balance (B57)

- **Status:** Accepted (B57, 2026-12-05).

## Context
B57 (BUILD_PLAN §6) asks for:
- a dev tuning panel;
- a simulated-night harness;
- economy curves;
- a "can this wall hold" tool;
- difficulty presets.

It should deliver a balance report, with a test that runs the harness over 100 seeded campaigns headless. It's done when win rates and night outcomes are within target bands.

What we already had:
- the night director as pure functions (`planNight`, `adjustPlan`; ADR 0022);
- the siege simulation for one wave against walls, calibrated against real nights (`simulateWave`; ADR 0043);
- loot tables, recipes and structure costs as data;
- run settings with horde and loot knobs (ADR 0044).

Nothing played a whole campaign, and nobody knew how often a typical player would win.

## Decision
1. **A campaign model, pure and headless** (`sim/tuning/`). It reuses the real director and siege rather than a second copy of the rules, so a change to content or the director shows up in the harness.
   - **`economy.ts`:** expected yields from the loot tables, a typical day's income (logs sawn into planks), costs and days-of-income.
   - **`hold.ts`:** a night against walls with Rook defending.
     - **Killing:**
       - groups are killed in arrival order, the hardest hitters first;
       - each kill takes Rook's best weapon's swings for that zombie, with a hit rate;
       - melee cleaves into crowds;
       - allies and traps add damage.
     - **Walls:** a group's wall damage scales with how long it stays alive. Repairs during the wave go to the walls being hit.
     - **Breaches and downs:** a breach lets half the group through (`BREACH_FLOW`), and they hurt Rook while he kills them. He goes down when the damage after healing reaches his health.
   - **`campaign.ts`:** a whole campaign, day by day, for a `Profile` ("typical": the playtests' searches, weapon and help schedules, and when masts start).
     - **Days:** luck on income; masts, wall upgrades and kit bought in that order.
     - **Nights:** planned by the director from the base's real rating and weakest wall.
     - **The end:** a down costs 30% of the stock, or the run with permadeath. The Final Night comes two nights after the last mast.
   - **`harness.ts`:** 100 seeds → a `Report` with:
     - clean wins, rescued and the median rescue night;
     - nights 1–6 and 7–13 held;
     - Big Nights breached;
     - Final Night downs;
     - downs per run.

     `outOfBands` checks it against `bands.ts` (per difficulty).
   - **`tonight.ts`:** `canHold` runs the running game's real walls (`wallsOf(base)`) against tonight's plan, with the walls alone and with Rook defending.

   The model is a guide. It's tuned to be roughly right and consistent, so settings can be compared. G5 (a real campaign) is still the verdict.
2. **Target bands** (`sim/tuning/bands.ts`), one set per difficulty:
   - Normal: clean wins 35–70%; the median rescue on nights 10–16; early nights mostly held, middle nights mostly breached; Big Nights breaching; Rook going down on 25–65% of Final Nights.
   - Easy is gentler; Hard expects downs.
   - A unit test runs 100 seeded campaigns per preset and fails outside the bands.
3. **Two balance changes**, from what the harness found (before: Normal had 0% clean wins and a down on every Final Night):
   - **Director growth per night: 1.12 → 1.10.** At 1.12 the budget doubled by night 7, faster than a day's scrap could upgrade walls.
   - **Final Night: ×1.6 → ×1.35.** Still the biggest night of the run.

   Normal now gives 43% clean wins and 55% Final Night downs, and nights 7–13 held rose from 7% to 21%. The director's own night 1–30 band test still passes.
4. **Difficulty presets** (`core/difficulty.ts`):
   - Easy: horde ×0.85, loot ×1.1;
   - Normal: ×1;
   - Hard: horde ×1.1, loot ×0.95.

   New game's Campaign and Endless show a Difficulty choice, which sets the run's horde and loot knobs and is saved with the run (`run.difficulty`, optional for old saves). Custom keeps its sliders and has no preset. The presets live in `core` so the UI can import them (the UI may not import sim).
5. **The tuning panel** (`dev/tunePanel.ts`, `?tune=1`, a dev chunk):
   - **knobs:** director growth, the Big Night and Final Night multipliers, horde and loot, and a preset to judge against;
   - **"Can tonight’s walls hold?"** on the running game's walls;
   - **"Run 100 campaigns"** on the knobs, each line marked when it's out of the bands.

   The knobs change a copy of the content for the harness, never the running game. It's also on `window.__llTune` for the console.
6. **The balance report** (`docs/BALANCE.md`): the model's assumptions, economy curves, results per preset against the bands, the changes and why, and findings.

## Consequences
- **Win rates and night outcomes are within their bands for all three presets**, and a test keeps them there: a content change that breaks the balance fails `npm test`.
- **Findings left for G5:**
  - planks pile up and scrap metal is the bottleneck;
  - Big Nights always breach;
  - the Final Night is the run's spike, and with permadeath the most common way to lose;
  - electronics pace the masts.

  The report recommends what to change if G5 agrees. Costs aren't changed here.
- **Budget:** the harness is not in the game's bundles. The panel is a dev chunk (dev tools 13.3 of 14 kB). Startup gains only the presets and the Difficulty choice.
- **Not done here:**
  - per-map tuning: Harbor City uses the same director and campaign numbers, and the harness plays Pinewood;
  - Endless difficulty past night 40;
  - tuning outposts, vehicles and the trader: the model's player stays home at night and doesn't trade.
