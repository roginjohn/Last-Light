# ADR 0044: Campaign, relay masts and modes (B39)

- **Status:** Accepted (B39, 2026-12-01). **G4** (you finish a short campaign) is with you.

## Context
B39 (BUILD_PLAN §6, GAME_PLAN §3 and A1) makes the game winnable. The plan lists:
- relay masts (5, one on the isle);
- a signal %;
- the Final Night and a rescue ending;
- Campaign/Endless/Custom setup;
- radio channels unlocked by masts.

It delivers a full Pinewood run. Test: a campaign completion scenario (a scripted bot run in the sim). Done when you finish a short campaign (G4).

Startup was 248.1 of 250 kB.

## Decision
0. **Startup lever: farming and fishing load after startup.**
   - Each feature's whole body (its sim, models, prompts and text) moved to a `…Live.ts` chunk. A small stub stays in startup.
   - Their save slices wait for them (B37's held parts).
   - Startup went from 248.1 to 243.4 kB; it's 244.2 kB with B39.
1. **The run** (`sim/run`, in startup: it's tiny, and the clock, the director and scavenging read it).
   - **Modes:** Campaign (the default), Endless or Custom.
   - **Custom's knobs:**
     - day length (×0.5–2, the day phase only, so nights still fit their waves);
     - horde size (×0.5–2, every wave's counts);
     - what searches give (×0.5–1.5, the loot amount);
     - relay masts needed (1–5);
     - permadeath.
   - **Saved** in its own part (`run`).
   - **New game** (pause menu → Save) now opens a setup panel: the three modes, and Custom's sliders. The choice waits in local storage for the next boot (`last-light:next-run`), which reads it once and starts the run with it.
2. **Relay masts** (`sim/campaign`, after startup): the map's five mast landmarks; Relay Mast 4 is on the lighthouse isle.
   - **Repairing:** hold E for 8 s beside a mast with 2 electronics, 3 wire and a battery. It's loud: heard 26 m off.
   - **Every repaired mast:**
     - opens a radio channel (one more message a morning; the morning still has at most one message of each kind);
     - raises the rescue signal (repaired ÷ needed);
     - shows a blinking red beacon on top.
   - **The map's objectives** show "2 / 5 repaired · signal 40%".
3. **The rescue:** once the run's masts are up, the rescue is called for `rescue.delay` (2) nights later.
   - The radio hears the **rescue frequency** every morning from then on. The feed says it too.
   - **That night is the Final Night:** every wave ×1.6, zombies' health ×1.25, a Big Night led by the horde boss. The clock card and the forecast say "Final Night".
   - **At the next dawn** the helicopter is at home, and it waits there: when Rook is home, he's rescued.
   - **The ending screen** says how many nights he held out and how many masts are up. "Keep playing" or "New game".
4. **Endless** never calls the rescue (masts still open channels). **Permadeath** (Custom) ends the run when Rook goes down, with the ending screen.
5. **Hooks, not imports:** the director and the radio read the campaign through a small hook (`campaign/hook.ts`), like the siege's (ADR 0043). Until the campaign has loaded, there's no Final Night.

## Consequences
- **A short campaign for G4:** New game → Custom, masts 1–2. Repair them, and the Final Night is two nights later.
- **Tuning:** `balance/campaign.json` (mast cost, hold, noise; rescue delay; the Final Night's scale, health, boss).
- **Not built yet:**
  - **A mode chooser on the very first launch.** A first game is a Campaign; New game chooses.
  - **The helicopter model and a cut-scene.** The ending is a screen.
  - **An Endless score screen.** Nights survived show on the ending only when permadeath ends a run.
  - **Hard mode, weekly seeds and leaderboards** (post-launch).
