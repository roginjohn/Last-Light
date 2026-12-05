# ADR 0064: Onboarding and bug bash (B59)

- **Status:** Accepted (B59, 2026-12-05).

## Context
B59 (BUILD_PLAN §6) asks for:
- a tutorial on Pinewood (teach → test);
- tooltips;
- P0/P1 bug fixes;
- content complete.

It should deliver a release candidate, tested by the full regression suite and a new-player playtest (you). It's done when there are no P0/P1 bugs.

What we already had:
- contextual prompts (hold E, the build mode's hints, the dusk forecast card, the next-wave card);
- the Help page (keys and touch gestures);
- every system from B12 to B58, with its own tests.

A new player had nothing that said where to start. The first night came with no warning that it was the point of the first day. The HUD's icon buttons had only `aria-label`s, so a mouse user couldn't tell what an icon did.

## Decision
1. **The tutorial is a coach card, not a scripted level.** The first day on Pinewood is the real game; a small card says what to try next.
   - **Teach:** move → search → craft → build, four steps counted "Step n of 4".
   - **Test:** at dusk the card says "Night is coming: get home". At night it says "Survive until dawn", with the repair and bell keys. Dawn completes it ("Tutorial complete · you made it through the night").
   - **Steps come from marks, in any order.** Game events become marks:
     - Rook walks 5 m: moved.
     - `scavenge/looted`: looted.
     - `craft/done`: crafted.
     - `base/changed` built: built.
     - `time/phase` dusk: dusk; dawn after it: dawn.

     The step is the first teach step whose mark is missing. A player who builds before searching isn't asked to build again. Dusk ends the teaching whatever is left: the night doesn't wait. The logic is pure (`features/tutorialSteps.ts`) and unit-tested.
   - **Text per input:** keyboard, gamepad or touch, with the bound key in a `<kbd>` (the B56 bindings: a rebind changes the card).
2. **Where it runs.**
   - It's a feature module (`tutorial`, on by default) whose live half is a lazy chunk (`tutorialLive.ts`, `Coach.tsx`), so startup pays a few hundred bytes.
   - Boot turns it off (`withTutorialGate`) for other maps and for test and scenario pages (`?seed=`). The rest of the e2e suite never sees the card; `?flags=tutorial` turns it back on.
   - The sandbox (no clock) skips it.
3. **What remembers it.**
   - **The save:** a `tutorial` slice (marks seen, skipped), so a reload mid-tutorial carries on.
   - **The account:** `last-light:tutorial` = `done` in localStorage once it's finished or skipped, so the next new game doesn't teach again.
   - **An old save:** one from before B59, past day 1, with no slice, counts as skipped.
4. **Skip and replay.**
   - The card's **Skip** button ends it and the feed says "Tutorial skipped · Help can replay it".
   - Pause → Help → **Play the tutorial again** clears the marks and the account flag, and starts over from step 1 in this game.
5. **Placement.**
   - On desktop the card sits in the right column above the minimap.
   - On phones it sits under the vitals at 250 px. In the right column it pushed the minimap onto the touch buttons. "Skip" is short so the heading fits (its accessible name is "Skip tutorial").
6. **Tooltips.**
   - `tip(hud, label, key)` gives a `data-tip` with the label and the bound key ("Build · B"). On touch it gives the label alone.
   - CSS draws it: on hover with a mouse or pad, on keyboard focus anywhere, never on a tap.
   - It covers the top buttons (build, light, map, inventory, pause), Scout's command button and the quickbar slots (above them, `data-tip-up`).
   - No JS runs per frame for it, and nothing changes for touch.
7. **The bug bash: a new player's first day and night**, played in the browser at desktop and phone sizes, with every finding sorted.
   - **Found and fixed:**
     - "Walk 5 m" never advanced: the camera focus is one object moved in place. The tutorial copies it.
     - Completion at dawn wasn't stored: the dawn report pauses before another frame, so completion happens when the mark lands, not in the frame hook.
     - The phone card overlapped the minimap.
     - The quickbar tooltip was drawn under the bar.
   - **Found, by design:**
     - The backpack doesn't pause, so opening it among day roamers can get Rook downed (and the bag dropped). The craft step now says "Somewhere safe… the world keeps going while it's open".
   - **Help** lists every hold-E verb, M (map), G (Scout) and the touch hand button.
   - **Audit:** `npm audit fix` cleared a critical and a high advisory in dev tooling (cross-spawn, ws). Production dependencies have none.
   - **Content complete:** every 1.0 feature through B59 is built: 52 of 57 are Done, and four more are built and wait on your gates (G3, G4, the driving and boat feel). F57 (release build, hosting, store page) is B60.
   - **Known issues** were refreshed: budgets, tuned curves, save slots per map, boats.
   - **No P0 or P1 bug is open** after the full regression suite.
8. **Save fixtures:** B58's real saves (Pinewood and Harbor City) were captured as ADR 0063 requires, and the newest one, B58, is the save the browser test continues.

## Consequences
- A new player gets one small card for their first day and night, and never again unless they ask (Help).
- Every other test page is unaffected, because the gate is at boot.
- The card costs nothing at startup beyond the module stub and its strings in the lazy chunk.
- Your new-player playtest is the real check. It's in PROGRESS's handoff.
- Harbor City has no tutorial: it's a second map, played after Pinewood.
