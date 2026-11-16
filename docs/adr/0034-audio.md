# ADR 0034: Audio v1

- **Status:** Accepted (B29, 2026-11-16). Replaces BUILD_PLAN §2's choice of Howler.js.

## Context
B29 is the game's sound (BUILD_PLAN §5.19 and §6, GAME_PLAN §18, RESOURCES §3):
- groups with their own volumes;
- effects with variation;
- ambience by place and time of day;
- adaptive music with ducking;
- a CC0 sound pack.

It's done when **you approve the mix at the gate**.

Kenney, Freesound and Sonniss are blocked from this environment; OpenGameArt is reachable. All JS was 289 of 300 kB.

The decisions below are the defaults recommended before the batch and approved with "Go B29":
- OpenGameArt CC0 sounds;
- CC0 stand-in music, with music decision O6 still open;
- plain Web Audio instead of Howler, and the all-JS budget raised to 320 kB;
- the iPhone silent switch respected.

## Decision
1. **Sources:**
   - 93 files from **26 OpenGameArt packs, all CC0**. The build refuses any page whose licence isn't exactly "CC0" (two candidates were turned away: one OGA-BY, one CC-BY).
   - `tools/audio/sources.json` names the pack, the file and an optional trim for every take.
   - `tools/audio/build.py` downloads each pack after checking its licence, converts with ffmpeg and rewrites the audio table in `docs/CREDITS.md`. It also writes `src/audio/files.json`, which the game loads from.
   - The music is a **stand-in** until O6 is decided (at the latest by the polish milestone, B52). Swapping it changes only `sources.json`.
2. **Format and size:**
   - **AAC in .m4a only.** Every target browser plays it, so there's one copy of each file.
   - Effects are mono 48 kbps. Ambience and music are stereo 80 kbps, with 0.5 s fades baked in for crossfaded repeats.
   - In all: **3.4 MB, inside a 4 MB budget** (a new `size-limit` entry). Nothing loads before play.
3. **Loudness:**
   - Effects are normalised so their **true peak stays under −1.5 dBTP after encoding**. The build measures each encoded file and backs off until it does; transient-heavy hits overshoot otherwise.
   - Loops are loudness-normalised to **−24 LUFS integrated**.
   - `npm run loudness` (ffmpeg, in `maint`) checks every file: true peak ≤ −1 dBTP, loops at −24 ± 2 LUFS.
   - **Phones play 6 dB louder** (GAME_PLAN's −18 LUFS on phones). A limiter on the master catches the peaks.
4. **The engine** (`src/audio/engine.ts`): plain **Web Audio**, about 5 kB.
   - Howler's extras (an HTML5-audio fallback and the iPhone unlock dance) aren't needed for iOS 17+ and current browsers. Its size would have broken the JS budget.
   - **Groups:** music (through a duck node), effects, ambience and UI, under the master and limiter. Each has a volume slider with a perceptual curve (half the slider ≈ −12 dB).
   - **Effects:**
     - several takes each, never the same take twice running;
     - pitch spread;
     - per-sound volume, range and voice limit (`src/audio/catalog.ts`).
   - **Where sounds come from:** the **listener is Rook, not the camera.** A sound fades to nothing at its range, and pans to the side of the camera it's on, centred close up.
   - **At most 24 voices** at once, and a per-sound limit (6 zombie groans). A full slot goes to a newcomer only if it's louder (nearer) than the quietest voice playing (`mix.ts`, unit-tested).
   - **Loops** (ambience and music) are decoded when first wanted, repeat crossfaded, and are **let go when silent** (a decoded minute is about 20 MB). That keeps memory down on phones.
     - They're decoded, not streamed. A streamed `<audio>` loop gaps on Safari, and the per-phase set peaks at about 35 MB.
   - **Effects** decode when sound first starts (0.4 MB of files).
   - **Starting:** sound starts on the **first tap or key**, as browsers require; the content warning's tap does it for new players.
   - **Background:** it pauses in the background (a setting, on by default).
   - **Silent switch:** on iPhone the audio session is "ambient", so **the silent switch silences the game.**
5. **Music** (`src/audio/director.ts`, pure and tested):
   - **Threat (0..1)** comes from:
     - the night (a little more on Big Nights);
     - zombies near Rook that are chasing him;
     - his health;
     - alarms (a breach, the Brute's roar, a tripwire).
   - Threat rises in about 1.5 s and falls over about 8 s.
   - **Night:**
     - a dark bed all night (half at dusk);
     - **drums** from 0.3 threat (off below 0.2);
     - **tension** from 0.65 (off below 0.55).
     - The hysteresis keeps it from flickering.
   - **Day:** the guitar for about 70 s, then 150 s of rest; a chase by day brings the drums in.
   - **Dawn:** a short resolve.
   - **Ducking:** music dips about 6 dB under the bell, a breach, the Brute, a crate landing, an alarm, and when a menu opens.
6. **Ambience:**
   - birds by day and crickets at night (both give way to rain on rainy days);
   - wind always, quietly;
   - water lapping within about 11 m of the lake or river.
7. **What makes sound** (`src/features/audioRoutes.ts`, its own chunk after startup; the audio layer imports nothing from the game). This module is the bridge from game events to sound:
   - **Rook:**
     - footsteps by distance walked (silent when crouching), wet in shallow water;
     - splashes going in, and strokes while swimming;
     - swings, dodges, getting hit, going down.
   - **Zombies:**
     - groans now and then from those within 24 m;
     - a growl when one notices Rook;
     - attacks and deaths;
     - the Brute's roar.
   - **Base:**
     - walls being hit and breaking;
     - building and repairs;
     - the bell;
     - traps and the tripwire alarm.
   - **World:**
     - scavenging, by the tool it takes (pry, chop, mine, dig, rummage);
     - the crate landing, radio static in the morning;
     - fishing (cast, bite, catch, snap) and farming (plant, water, fill, harvest);
     - Scout's barks, growl and whine.
   - **UI:** clicks on any button, menus opening, refusals, and a chime for crafts, catches and level-ups.
8. **Settings → Sound:** master, music, effects, ambience and interface sliders (defaults 80, 60, 90, 70 and 60%), **Mute in the background**, and a note about the silent switch.
9. **Debug values:** `audio.state`, `.voices`, `.played`, `.loops`, `.threat`.

## Consequences
- **Startup JS is unchanged (242.6 of 250 kB)**: the audio engine and routes load after startup. **All JS is 294.6 of the raised 320 kB.**
- **The mix needs your ears.** Headless browsers only check that sound starts and plays. The volumes in `catalog.ts`, the threat weights and the loop levels are first guesses for the gate.
- **The stand-ins don't share a key or tempo.** The night layers were chosen to be mostly unpitched (a drone, drums, a dark texture) so they don't clash; real layered music comes with O6.
- No generator hum, rain on roofs, footsteps by surface (road, wood) or voice yet. Captions for important sounds come with accessibility (B53).
- Rebuilding the audio needs Python, ffmpeg and network access to OpenGameArt; the shipped files are committed.
