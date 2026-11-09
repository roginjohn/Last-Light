# ADR 0018: Noise, light and stealth

- **Status:** Accepted (B15, 2026-11-09)

## Context
B15 adds noise and light as systems (BUILD_PLAN §6, GAME_PLAN §5):
- emitters, and AI hearing and sight that use them
- crouch, silent takedowns (not on Brutes)
- the flashlight and batteries
- the noise ring HUD

The tests needed cover hearing scenarios and the takedown rules. It's done when the "?" and "!" markers match AI state.

## Decision
1. **Noise stays a ring buffer of recent emitters** (the B09 `NoiseBoard`, now shared per simulation with `getNoise`), not a tile grid.
   - A grid only pays off with many emitters per tile; we have tens of noises in a few seconds, and a listener checking each is cheap and exact.
   - Noises Rook makes are tagged (footsteps, swings that connect, looting), which gives his **loudness** for the noise ring.
   - **Footsteps:** walking makes 3 m every 0.5 s, sprinting 7 m, crouching nothing. They moved from the zombie AI into the stealth module.
   - A takedown makes no noise.
2. **Light is a field the AI queries through `Perception`, not a grid either.**
   - Today the only artificial light is the flashlight cone (walls block it). Floodlights (power, B18) add sources to the same field.
   - **Darkness:** an unlit Rook is seen at a share of a zombie's sight range: day 1, dusk and dawn 0.8, night 0.55. With his flashlight on he's lit and seen at full range.
   - **Light slows:** zombies in the beam move at 60%.
   - The sim's `senses` module owns the `Perception` registry, so the AI doesn't depend on the stealth module.
3. **Crouching shrinks "notices you from any side"** to 30% of `awareRadius`, so Rook can creep up behind a zombie. The sight cone and range still apply (crouch × darkness).
4. **Silent takedowns** go to the nearest zombie within 1.7 m when Rook is within 70° of straight behind it. It must be unaware, or only suspicious, of him; never a Brute, never a night hunter.
   - E does it, prompted ("E · Takedown, Silent"). It takes the press before scavenging and repairs.
   - Rook plays the swing and is busy for 0.8 s.
   - It's a normal combat hit with id `takedown`, so kills, feed and blood all work, but it makes no noise.
5. **The flashlight is worn in the tool slot** and switched with L or the HUD button (a sim command, so it replays).
   - Its charge is the item's wear (one battery lasts 150 s).
   - When it runs flat, a battery from the backpack goes in; with none, it goes out ("Flashlight battery flat").
   - The starting flashlight has a fresh battery.
6. **Markers:** the brain's `awareness(e)` returns 0 (unaware), 1 ("?": heard something, or lost sight of Rook) or 2 ("!": sees him, or a night hunter).
   - Zombies within 30 m get a billboard: two instanced batches, so two draw calls.
   - Debug values compare what the AI knows with what's drawn, and an e2e test checks they match.
7. **Visuals:**
   - The flashlight is a `SpotLight` that's always in the scene (intensity 0 when off, so switching never recompiles shaders), plus a faint additive beam.
   - The noise ring is drawn on top at Rook's feet and eases to his loudness.

## Consequences
- Rain masking noise (GAME_PLAN §5) comes with weather, which can scale a noise's radius as it's emitted. Crawlers revealed by light come with crawlers.
- The bundle is at 216 of 220 kB. **The next batch must split code**: the menus (pause, inventory) are the natural lazy chunk.
