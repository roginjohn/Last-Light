# ADR 0030: Radio events v1

- **Status:** Accepted (B25, 2026-11-16)

## Context
B25 is daily variety (BUILD_PLAN §6, GAME_PLAN §16, mockup 19):
- a radio bench
- seeded weighted event tables
- a supply drop, a horde warning and a weather report
- the event screen

The test needed: event selection reproducible by seed. It's done when **each day offers 2–3 events**.

The weather system itself is B44 (rain, storms, lightning, a 5-day forecast). A weather report about weather that does nothing would be a lie, so v1 needed a little real weather.

## Decision
1. **The radio bench** is a station (`structures/stations.json`; tech Electrics; planks, electronics, wire, scrap). It also salvages electronics (2 batteries + 1 wire), so it isn't a station with nothing to craft.
2. **No bench, no radio.** A standing bench hears 2–3 messages at 06:00. A bench built later in the day hears that day's messages at once (by day only: dusk's forecast is already set).
3. **The messages are rolled, not stored** (`sim/radio/roll.ts`, pure). They come from the world's seed and the day, so the same world and day always hear the same ones:
   - the **weather report** always comes first;
   - then `messages.min`–`messages.max` in all, rolled by weight from `balance/radio.json`'s table, **at most one of each kind**, only events open that day (`from`).
   - No horde warning on a Big Night (it's announced anyway).
   Saves keep only the day, whether it was heard and the crate's state; the messages are rolled again on load.
4. **Supply drop:**
   - It names a site (five, spread over the map: roads, fields, woods) and a whole hour (09:00–14:00).
   - At that hour the crate lands. Its landing is a 34 m noise, and 2–4 walkers spawn 14–22 m out to come and look.
   - Rook holds E beside it for 2 s to open it. The loot is rolled once (`supply-food`, `supply-tools`, or from day 4 `supply-rare`, which can hold a blueprint). What doesn't fit stays in the crate (a short hold takes more).
   - Emptied, it's gone; unopened, it's gone at the next morning.
   - Opening claims the interact key before scavenging, like refuelling and rearming (ADR 0026).
   - Drop sites are kept clear of tree and rock scatter, and the world validator checks each is reachable from home.
5. **Horde warning:**
   - It names one of the base's spawn points.
   - Tonight's threat budget is ×1.25, and the horde's bulk (the walkers that would mass at the weakest wall) comes from the warned side instead.
   - It goes to the director (`warnTonight`), which plans with it at dusk: **the forecast still equals what spawns.**
   - The reward is knowing where. You can wall, light and trap that side.
6. **Weather, every day, heard or not** (`weatherOn`): one kind a day from the seed, day 1 always clear.

   | Weather | Effect |
   | --- | --- |
   | Clear | none |
   | Fog | zombies see 0.65× as far; the fog closes in on screen |
   | Heat | water drains 1.5× as fast |

   The report gives today and the next two days.
7. **The Radio tab** (mockup 19): a new tab in the inventory, beside Crafting and Skills, rather than a sixth top-bar button on phones.
   - The bench's display (frequency, signal).
   - A card per message: what, when (in 4 h 30 m, tonight), danger dots; the forecast row for the weather.
   - A locked "Static… (repair a relay mast)" card for the channels that come with the masts (B39).
   - Without a bench the tab says how to get one.
8. **On screen:** the crate falls in under an orange parachute when it lands, and a red smoke column rises from it so it can be found from afar. Feed lines say when the messages come in, the weather if it isn't clear, where the crate landed and what it gave. The tab's view, text and the crate's visuals load after startup.

## Consequences
- **Startup JS grew 3.4 kB** (to about 233.9 of 240): the radio sim, the director hook, its feed strings and the bench model. Headroom is about 6 kB. The levers in ADR 0028 come next if B26–B29 need room.
- The mockup's "Mark on map" waits for the map screen (B32). The card says how far and which side of home the crate is instead.
- Distress calls (survivors, B40), the trader's location (B41), outages (B46) and more channels from relay masts (B39) join the same table later; each kind adds one rule here.
- Weather has no rain, storms or particles yet (B44). Heat has no visual cue apart from the report and the feed.
- The radio doesn't need power. When the radio drains a battery (GAME_PLAN §8.1), a dead network will silence it.
