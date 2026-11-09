# ADR 0024: Save/load v1

- **Status:** Accepted (B21, 2026-11-09)

## Context
B21 makes sure progress is never lost (BUILD_PLAN §5.16 and §6):
- a schema
- IndexedDB storage
- gzip
- atomic writes with a backup
- autosave rules
- a migrations framework
- export/import
- the first save fixture

The tests needed: round-trip equality, corruption falling back to the backup, and the fixture loading. It's done at **G2: play 3–4 cycles across reloads.**

## Decision
1. **Each sim module saves its own slice** (`sim/persist.ts`). A module registers a part: a key, a valibot schema, `save()` and `load()`. `save/` gathers them; a module never sees another's slice.
   - **v1 parts:** clock, player, base (every segment by id: built, upgraded, breached, demolished; stations too), inventory (containers, quickbar, dropped bags, zombie drops; the backpack's grown size), survival, stealth (the flashlight), scavenge (each site's state, contents, uses, restock time), night (the day's noise, and tonight's plan at dusk so the forecast holds), crafting (tech, blueprints, station queues), progression (level, XP, points, perks; modifiers are rebuilt from the perks).
   - The envelope holds the version, the time it was written, the night setup, the seed, the day, the sim's **tick** (timers kept as sim time, such as restocks, stay right) and its **random state**.
   - Not saved: zombies (the street's wanderers come back from content), a craft held by hand, and anything at night (see 4).
2. **Loading validates everything before touching the game:** decode → **migrate** → check the envelope → check every slice against its part's schema → then restore. A save only loads into the same night setup; the seed doesn't need to match, because the random state is in the save.
3. **Storage** (`save/storage.ts`): IndexedDB (database `last-light`, store `slots`, keys `slot-1/main` and `slot-1/backup`). There's an in-memory store for tests, and for browsers without IndexedDB (the game runs; nothing persists).
   - **Atomic writes:** one transaction moves the old main save to the backup and writes the new one.
   - **Fallback:** if the main save can't be decoded, migrated or checked, the backup loads and the player is told. The next write then keeps that good backup instead of pushing the bad save into it.
   - Bytes are **gzip-compressed JSON** (`CompressionStream`), with plain JSON as a fallback. A played save is about 3 kB.
   - I used IndexedDB directly instead of the `idb` package the plan names: the wrapper is about 60 lines, so no new dependency.
4. **Autosave at quiet moments only:** when dusk falls, when a new day starts (after the dawn report), every two minutes of day or dusk, and when the page is hidden. **Never at night, at dawn, or while Rook is down**, so a save always restores a calm moment, not the middle of a fight.
5. **Migrations** (`save/migrations.ts`): a chain of `from → from+1` steps. Saves from a newer game, or with a gap in the chain, are refused rather than guessed. The chain is empty at version 1.
   - **Fixtures:** `tests/fixtures/saves/save-v1.json` (a game two days in, at dusk) must keep loading through every future migration.
6. **Only the normal game uses saves.** Test and scenario URLs (`?night=`, `?time=`, `?day=`, `?spawns=`, `?bench`) start fresh and never write, so trying a Big Night can't overwrite a real game.
7. **The pause menu's Save page:**
   - when it last saved, and Save now (greyed with the reason at night)
   - **Export** (a readable JSON file) and **Import** (it's checked first, becomes the slot's save, and the game restarts into it; the old save becomes the backup)
   - **New game**, which asks first
8. The save code loads in its own chunk while the game boots, so startup JS stays near 218 kB. The startup budget is now **240 kB** (raised with your OK, 2026-11-09).

## Consequences
- Every change to a slice's shape bumps `SAVE_VERSION`, adds a migration step, and adds a fixture of the old version.
  - B22 did the first: version 2 saves scavenging as tile deltas (ADR 0025), with `save-v2.json` beside `save-v1.json`.
- The manual slot, several slots, and the profile store (settings and account-wide progress) come with the title screen and maps (B31+). Cloud saves are P08.
- Saving zombies and mid-night state waits for outposts and the siege simulation (B38). Until then, nights always play out live.
