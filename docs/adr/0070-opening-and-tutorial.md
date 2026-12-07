# ADR 0070: A title over a live scene, an intro made in the engine, and a three-day tutorial that teaches by doing (opening, B65)

- **Status:** Accepted (B65 · Opening, 2026-12-07).

## Context
In 1.0 the game started right after the content warning, in Rook's yard, with a four-step coach card (walk, search, craft a bandage, build a wall) and the first night as its test (B59, ADR 0064). There was no title screen and no story: nothing said who Rook is, why he's at a cabin, or what the masts are for. The tutorial left Scout, water, weapons, eating and the campaign goal for the player to find. A new player had nothing to read on Day 2.

The 1.1 roadmap puts a real opening in B65, after the home lot (B64) gave the intro a street to drive down.

## Decision
**Rule: the content warning stays the first frame; everything after it is the game's own engine, skippable with one press; and the tutorial asks only for things the player does anyway, in any order.**

1. **The title screen** (`ui/opening/Title.tsx`, `app/opening/index.ts`) opens on every start after the warning: Continue · Day N (with a save), New game, Settings and Credits over a live dusk scene of home. The camera orbits Rook's yard slowly with the light held at 19:20. With a save, New game opens the existing setup (Campaign, Endless or Custom, the map and difficulty), and Keep playing goes back. The title and intro are lazy chunks; they load after the warning, so it is still the first thing drawn.
2. **The camera is borrowed, not forked.** `game.director` (`{focus, frame(dt)}`) drives the camera while it's set: the world streams around its focus, the game draws at full rate, and the frame calls it instead of following Rook. Photo mode's host (`game.stage()`) is shared: the rig, the light hold and the post look. When the director lets go, light and camera go back to Rook.
3. **The intro** (`app/opening/intro.ts`, `beats.ts`) is 45 seconds in six beats, timed by a pure shot table: the Crew 7 radio call on black; Pinewood's town at dusk, then its lights going out west to east; the utility van on the bend road; the cabin, settling into the game's own camera; the relay mast blinking on the ridge; the Day 1 objective card. It's made from the real world: glows at the town's windows, porches, shop fronts and lamps (found from the map's props), the B64 van on a curve along the street, a beacon toward the mast. Captions are on screen for every beat (`role=status`). It plays once for a new Pinewood game (Harbor City starts at the title's end) and `?intro=1` replays it.
4. **One press skips** (any key, a click or tap, or a pad's A/B/X/Y/Start in pad mode), after a 0.4 s grace so the click on New game doesn't skip it. With reduced motion, each beat is a still panel and the lights go out at once.
5. **The objective line** under the clock says what the current step asks (from the tutorial, then the campaign's next goal).
6. **Tutorial 2.0** (`features/tutorialSteps.ts`, pure; `tutorialLive.ts` wires it):
   - **Day 1:** move, search, pick a weapon (2), fight a walker, eat and drink, craft a bandage, repair the gate, then "Get ready for dusk". Dusk ends the teaching whatever is left, and Night 1 is the test.
   - **Day 2:** Scout's Follow, Stay and Guard, then water (drink from a source, fill a bottle), then a free afternoon.
   - **Day 3:** set a waypoint on the first relay mast. The tutorial ends there, or when Day 4 starts.
   - A step is done once all its marks are seen, in any order. The card counts "Step n of 7" (Day 1), and parts ("1 of 3 done") for steps with several.
   - Its words follow the input in use: keys from the bindings, the pad's buttons, or touch's buttons.
7. **Saves carry on.** The saved slice is a list of marks. B59's `looted` and `built` are renamed to `searched` and `gate`; unknown marks (a later build's) are dropped. A game saved mid-B59-tutorial continues at the matching Day 1 step. `SAVE_VERSION` stays 2.
8. **Hints** (`features/hintRules.ts`, pure; `hintsLive.ts`): low stamina, hunger, thirst, a weapon about to break, the first Brute, Scout hurt. Each shows once a game, at most one every 90 s (others wait their turn), only while no menu is open, for 12 s. A Hints switch in Settings → Gameplay turns them off.
9. **Field notes** in the Journal: every hint shown, newest first, with its day, so a hint missed in a fight can be read later.
10. **Off on test pages.** `?seed=` and `?debug=` turn off the opening, the tutorial and the hints (`withPageGates`); `?flags=opening,tutorial,hints` turns them back on.

## Consequences
- A new player hears why they're here, sees the mast before they're told about it, and has something to do on each of the first three days.
- Returning players see one extra screen (the title), one press from their game.
- The intro reuses the world, the rig and the light: no video, no new models. It costs 0.44 kB at startup (the title's hook in boot, the director hook, the objective line); the title, intro and tutorial's new words load after the warning.
- Later batches that need a cinematic (the night streets, B66–B67) can set `game.director` the same way.
- Tests: the shot table (beats, black dips, lights-out timing), the step table (order, any order, dusk, Day 2/3, renamed marks), the hint queue (gap, once, order), and e2e for the title, the intro and its skip, reduced motion, Continue after a reload, every Day 1 step, Days 2 and 3, touch and pad wording, hints and their switch, and Field notes.
