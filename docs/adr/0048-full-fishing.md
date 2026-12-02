# ADR 0048: Full fishing, and late balance content (B43)

- **Status:** Accepted (B43, 2026-12-02).

## Context
B43 (BUILD_PLAN §6, GAME_PLAN §12) completes B27's fishing. The plan lists:
- all species (coast, deep, marsh, night);
- lures;
- traps;
- a cast net;
- a spear;
- junk and treasure (bottles → lore, cases → blueprints);
- fish oil;
- a cleaning table.

It delivers the full fish log. Test: species availability rules. Done when every species is catchable as designed.

Startup was 246.5 of 250 kB and the new content pushed it to 247.7.

## Decision
0. **Startup lever: late balance content.** The balance sections only after-startup features read are served apart, as `virtual:content-late`, and load with the maps beside the startup bundle: `loadMaps()`, which boot awaits before building anything. The sections are:
   - vehicles, fishing, farming;
   - the trader, survivors, outposts, the campaign.

   Nothing reads them before that; they're all read inside the features' register functions. Startup went 247.7 → 243.9 kB.
1. **Species availability** (`canBite`, pure; the water is checked by the caller). On top of their waters, species may be:
   - `rare`: dawn or dusk, with bait, never quick-fishing (as before);
   - `when: night` or `when: day`: by the hour (night means the night phase);
   - `lure`: predators bite only while a lure is carried;
   - `boat`: deep-sea fish bite only when cast from a boat's seat into water at least 3 m deep.
2. **Sixteen species** (GAME_PLAN §12's ~24 catches with junk):

   | Water | Species |
   |---|---|
   | River and lake | perch, pike (lure), eel (night) |
   | River | trout, grayling (day) |
   | Lake | carp, golden carp (rare), largemouth bass (lure) |
   | Marsh and flooded streets | catfish (night, per §12), bullhead |
   | Coast | mackerel, flounder, sea bass (lure), squid (night) |
   | Deep sea, boat only | cod, halibut (also needs a lure) |

   Every water has something biting at any hour with plain bait.
3. **Junk and treasure** (7 kinds):
   - tackle box (now with a spinner);
   - sealed case (a blueprint or the carbon rod);
   - message in a bottle;
   - old boot;
   - drifting crate (sea);
   - snagged lure;
   - sea chest (rare, sea).

   **A bottle reveals the next unread lore note** (four, in `fishing.lore`), kept in the save and shown in the fish log.
4. **Gear:**
   - **Rods:** improvised, fiberglass (workbench) and carbon (found only: sealed cases, the trader). The best one carried widens the sweet spot (+0.04 or +0.08) and casts further (+2 m or +4 m).
   - **Lures:** spinner and spoon (workbench). They're never used up; one is lost when the line snaps. Carried, a cast gets a bite bonus (×1.3) and opens the predators.
   - **Fishing from a boat:**
     - From a boat's seat out on the water, with a rod, E casts. The driving module asks `seatFishing(sim)` and doesn't try to get out.
     - The boat drifting off (more than 0.8 m) takes the line in.
   - **Fish traps** (workbench), used from the inventory at the shore:
     - Use sets one in water at least 0.6 m deep within 3 m (at most 4 traps).
     - Each dawn it fills by 1–2 of its water's trap species, up to 3.
     - E beside it empties it; E beside an empty one takes it back up.
     - Traps are saved.
   - **The cast net** (by hand), used from the inventory on a pier or from a boat: a 2.5 s haul brings up 2–4 of the water's net species. Moving loses the throw.
   - **The spear** (by hand), a new `spear` tool: standing in the shallows (wading depth) with one, E is the spear's. Holding it 1.5 s strikes, with a 55% chance of a spear species. It's silent.
   - Traps, the net and the spear only ever take the plain species, never rare, lure or boat ones.
5. **Fish oil** comes from the new **cleaning table**:
   - 3 raw fish → 1 fish oil;
   - 2 raw fish → 3 fish chunks (bait).

   The generator burns fish oil like fuel (`power.also`), and the trader takes it.
6. **The fish log** (the Character page) lists every kind. Kinds not caught yet show as "???" with where and when to look ("river, lake · on a lure", "coast · from a boat, deep water"), and the lore read is shown below.
7. **On screen:**
   - **Trap floats** bob on the water where traps are set.
   - **The cleaning table's model** comes with the fishing chunk (`addPieceModels`, ADR 0047).
   - **Prompts:** "E · Empty the trap (2)", "E · Spear (hold)", "Hauling the net…".
   - **Feed lines** for the gear and for lore.
   - **New text** is in `enFish.ts`, loaded with fishing.
8. **Using gear from the inventory:** item `use` gains `fish: trap | net`. Survival ignores it, and fishing places the trap or throws the net. That keeps E free of conflicts between the rod, the trap and the net.

## Consequences
- Every species is catchable as designed. The test checks each one bites under its own conditions in each of its waters, and never outside them.
- Fishing now has a late game: night trips, lures, a boat out at sea, traps checked daily, and fish oil for the generator.
- **Tuning:** `balance/fishing.json` (species flags, rods, lures, trap, net, spear, lore).
- **Not built yet:**
  - **The net winch on a trawler.**
  - **Fish oil as lamp fuel** (no lamps yet).
  - **The journal and challenges** fed by the fish log.
  - **Shorelines drawing wanderers, and the Drowned at night docks.**
  - **A spear-throwing animation** (Rook uses the repair pose).
