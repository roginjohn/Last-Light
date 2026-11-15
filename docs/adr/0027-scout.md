# ADR 0027: Scout the dog

- **Status:** Accepted (B24, 2026-11-10)

## Context
B24 is the companion (BUILD_PLAN §6, GAME_PLAN §8.6, mockup 17):
- a four-legged rig and clips
- a behaviour tree
- a command wheel: follow, stay, guard, lure, fetch
- his nose and guard barks
- bond and hunger
- he never dies

The tests needed: command scenarios, and a state-machine test that Scout never reaches 0 HP. It's done when **Scout is useful, not annoying**.

## Decision
1. **Scout is a sim entity** (`sim/scout`): he has a transform, velocity and body, but no combat health, so Rook's swings never hit him. His own health, bond, hunger and command live in the module, and he saves with the game.
   - He waits at `foundAt` (by the shop) from day `foundDay` (2).
   - He joins when Rook comes within 2.5 m: walking up to him is the whole interaction.
2. **A behaviour tree** (the B09 nodes), in priority order:
   1. limping home
   2. lure, then fetch, guard, stay
   3. follow (the default)
   Lure and fetch run until done and hand him back to Follow. A new command or a bad hurt aborts them: lured zombies go back to what they were doing.
3. **The commands:**
   - **Follow:** he keeps 2.2 m from Rook on his own side, runs when more than 6 m behind or when Rook sprints, and sits after 4 s still.
   - **Stay:** he goes to where he was told and sits.
   - **Guard:** at dusk and night he posts 1.6 m inside the **weakest wall still standing** (audit fix: a breach counted as weakest and sent him into the gap). When zombies come within 10 m of it, he barks (a small noise) and the feed says which wall and how many, at most every 20 s. By day he waits at home.
   - **Lure:**
     - He picks the zombies nearest Rook within 16 m: 1 to 3 by bond level.
     - He runs to them, then away past them, barking every second.
     - He stays just ahead: he waits when they fall more than 6 m behind and trots when they're close.
     - Lured zombies stop hunting, follow the barks **at full speed**, and keep thinking at full detail even far from Rook.
     - At the far point, or after 12 s, they hunt again and he comes back.
     - 30 s cooldown.
   - **Fetch:** he runs to the nearest site that isn't spent (within 15 m) and brings back one roll of `scout-fetch` (cloth, scrap, nails, wire, a can, a battery); what doesn't fit drops at Rook's feet. 90 s cooldown.
4. **Getting around the base** (`sim/scout/steer.ts`): steering goes straight to the goal unless the wall ring is in the way.
   - **In or out:** through the nearest gate (Scout passes gates like Rook). He lines up 1.2 m before it, then goes 1.5 m past it, on the ring's outward normal, so there's no flip-flop on the gate's line.
   - **Outside to outside:** round the nearest corner, preferring one that sees the goal.
   - Progress is measured toward the current waypoint, and he sidesteps after 1.2 s without progress.
5. **His nose:** every half second it marks sites that aren't spent within 10–16 m (by bond). Amber diamonds bob over them.
6. **Bond:** points from time together (fed), commands and feeding. Five levels: Wary, Friendly, Trusted, Loyal, Devoted (at 0, 20, 50, 90 and 140 points). Bond widens his nose and his lure.
7. **Hunger:** it drains 100 → 0 over about two days. At home with hunger below 50, he eats the **plainest** food in the stash. Below 20 he doesn't heal, and his bond doesn't grow with time together.
8. **He never dies:**
   - Zombies close enough to snap at him do 5 damage a second each, and his health never goes below 1.
   - At 15 or less he **limps home** (half speed) and rests, and the feed says so.
   - At dawn he's whole again.
   - He regenerates when fed and not limping.
9. **The rig and clips:**
   - **The rig** (`assets/builders/dog.ts`): a segmented low-poly shepherd mix with joints for the body, head, jaw, ears, tail and each leg.
   - **The clips** (`assets/clips/dog.ts`): stand, walk (trot in diagonal pairs), run (gallop), sit, lie, bark, eat and limp (the right foreleg held up). They're data: sine channels per joint.
   - **Playback** (`render/anim/dogPose.ts`): samples the clip and crossfades from the last one in 0.25 s; gait speed follows his real speed.
   - A "WOOF!" sprite rises when he barks.
10. **The command menu:**
    - **G or the HUD's dog button** opens it. While it's open, **1–5 pick a command and not the quickbar**.
    - It never pauses the game.
    - Lure and fetch are greyed while they recharge; every command is greyed while he limps.
    - On desktop the companion card (command, doing, health, bond, hunger) sits above the weapon. On phones it shows only with the menu open, centred above the quickbar, and passes the hit-target audit.
    - The mockup's "Q wheel" became G, since Q turns the camera.

## Consequences
- Crawlers (which his nose will reveal), Scout riding in the pickup, and the farm's crows come with their batches.
- Zombies don't target Scout on purpose; he's hurt by contact. A real "zombies go for the dog" behaviour can come later if playtests want him in more danger.
- The lure counts on zombies hearing barks: walkers are slow (1.2 m/s), so a lure buys about 10 m. Runners follow faster and further.
