# ADR 0058: The journal, challenges and cosmetics (B53)

- **Status:** Accepted (B53, 2026-12-04).

## Context
B53 (BUILD_PLAN §6, GAME_PLAN §16) asks for:
- notes, photos and tapes, about 40 per map;
- clues to hidden stashes;
- rewards for completed sets;
- Rook's lineman logbook;
- 3 daily and 2 weekly challenges that work offline, seeded by the date;
- cosmetics;
- mockup 22's screens.

Tests: date-seeded challenges are reproducible. Done when the journal's sets complete.

B52 already had pieces of this:
- the account (`last-light:account`), with a `cosmetics` list nothing filled yet;
- the vehicle paints in the Garage tab;
- decor pieces (B51), the fish log's lore bottles (B43), and the `progression` module's XP.

## Decision
1. **Content: `balance/journal.json`** (schema `content/schemas/journal.ts`, checks `content/validateJournal.ts`).
   - **Sets** (`notes`, `tapes` or `photos`), each with its entries in order and a reward: XP and a decor piece.
   - An entry has a title, its words, who wrote it and the **kit** whose containers hold it. A set can be **locked**: it stays under "Locked" in the Journal until its first find.
   - **Stashes:** a spot on the map, a hint, and what's buried there. An entry can be a **clue** to one.
   - **The logbook's lines**, each written when a track passes a threshold (night 1, the first mast, level 5…).
   - **Survivor stories**, one per role, with the survivor's name.
   - **Challenges:** a pool for each of daily and weekly, and how many of each to pick. Each has a track, a target and a cosmetic for its reward.
   - **Cosmetics:** a slot (`rook`, `scout` or `paint`), a shape (badge, bandana, cap or paint) and a colour.
   - **Per map:** Harbor's overlay replaces `sets` and `stashes`. The logbook, stories, challenges and cosmetics are shared.
   - **The content checks:**
     - every entry's kit is on its map and has containers of the journal's kinds;
     - every clue names a stash on that map, and every stash has a clue;
     - every stash is reachable on foot, dry and off the decks;
     - every set's decor exists and names the set, and every decor `set` is a real set on some map;
     - every challenge reward is a cosmetic; paint cosmetics are vehicle paints and the reverse;
     - each pool has more challenges than are picked;
     - ids are unique, and story roles are real roles.
2. **Finding entries** (`sim/journal`, lazy, after startup).
   - A finished search of a container of the journal's kinds reveals the next entry not yet found in its kit, in the order the sets list them, until the kit has none left. So every entry can be found, and a map's 40 are spread over its places.
   - The find goes in the feed. If it's a clue, the stash's hint goes there too, and the stash goes on the map as a pin.
   - **A complete set** gives its XP (`progression.earn`, a new `journal` source) and unlocks its decor. A decor piece with a `set` can't be built until the set is complete (a new build refusal, `set`; the Decor tab hides it until then).
   - **Digging a stash:** within 1.8 m of a known stash, hold E for 2 s. The items go to the backpack (the rest to the ground), and the pin goes. The dig claims E only near a known stash, so searching works as before.
3. **Rook's own pages.**
   - **The logbook** is written by the journal's tracks. Its feed line ("Logbook: …") echoes something the feed has just said (a level, a night), so it waits for an empty feed instead of pushing that line out of the feed's four.
   - **Survivor stories:** when a survivor joins, their role's story is added with their name.
   - Both persist with the journal's save slice (`journal`: what's found, sets done, stashes dug, track counts, logbook, stories).
4. **Challenges** (`sim/journal/challenges.ts`, `save/challenges.ts`).
   - Account-wide, outside the sim and outside any save (`last-light:challenges`). They count what happens in any game on any map.
   - **The picks come from the date alone:** a seeded RNG (`challenges:daily:<YYYY-MM-DD>`, `challenges:weekly:<Monday's date>`, local time). They prefer different tracks. There's no server, so they work offline and are the same for everyone on that day.
   - Every journal track (searches, trunks, takedowns, kills, nights and quiet or clean nights, masts, fish, harvests, crafts, trades, the grid, recruits, finds and stashes) emits `journal/track`, and the feature adds it to the current challenges.
   - A new day clears the daily progress, a new week the weekly.
   - **Claimed at once:** a challenge done adds its cosmetic to the account and says so in the feed.
5. **Cosmetics** (`save/look.ts`, `render/features/looks.ts`).
   - What Rook and Scout wear is kept in the browser (`last-light:look`), one id per slot.
   - On screen, the cosmetic is attached to the character's rig: a badge on Rook's chest, a bandana or cap on his head, a bandana at Scout's neck. It's re-applied when the look changes or a rig is rebuilt.
   - **Paints** are vehicle paints: a paint tied to a cosmetic shows in the Garage tab once the account owns it (the other paints stay free).
   - Cosmetics change a look, never a number.
6. **The Journal tab** (mockup 22, `ui/journal`, lazy).
   - **The left side:**
     - the sets by kind with their counts;
     - then Rook's own (the logbook, newest first, and the survivor stories);
     - then the locked sets not begun.
   - **The page:** the found entries, with who wrote them and the day; the ones not found yet as gaps; the clue's line; the set's reward.
   - **The right side:** the challenges, with a Daily, Weekly and Rewards tab.
     - Daily shows today's three, with progress bars and the reward, then this week's below.
     - Rewards lists the cosmetics, with Wear or Take off for the ones owned.
     - The time to each reset is shown.
7. **Bundle.** The journal's content (about 8 kB of text) is its own chunk (`virtual:content-journal`), loaded when the journal feature starts. Startup carries only the small feature module and the build check's hook (`sim/journal/hook.ts`).

## Consequences
- **Finds come from search.** The journal rides on searching: no new world objects, no extra draw calls. The cost is that entries aren't visible lying around; the feed and the Journal say where they came from.
- **Challenges are honour-system.** They live in the browser and read its clock, so they can be gamed by changing the date. That's fine for cosmetics, which change nothing in play.
- **A shared pool.** Both maps use the same challenge pool and cosmetics, so a day's challenges are the same wherever you play.
- **Adding to the journal** is a JSON edit; the build checks it.
- **Budgets after B53:**
  - startup 253.0 of 262 kB;
  - all JS 472.9 of 520 kB;
  - the largest lazy chunk 8.7 of 12 kB.
