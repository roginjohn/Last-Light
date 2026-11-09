# ADR 0021: Crafting v1

- **Status:** Accepted (B18, 2026-11-09)

## Context
B18 adds crafting (BUILD_PLAN §6, GAME_PLAN §8.2 and §10, mockups 08 and 39):
- recipes and a tech tree (validated acyclic)
- stations: workbench I, sawhorse, kitchen
- craft queues over simulation time
- the crafting UI and a "track on map" hook

The tests needed cover atomic crafting, the "no room" case, and queues advancing while away. It's done when loot → craft → build works.

## Decision
1. **Recipes and tech are content** (`content/recipes/`, `content/tech/`, `balance/crafting.json`).
   - A recipe has a station (`"hand"` or a station structure), an optional tech, a time, inputs and one output stack.
   - A tech node has parents and a cost. `crafting.known` lists what Rook knows at the start (Basic tools).
   - Validation checks every reference, that outputs fit one stack, and that **the tech tree is acyclic**. `techCycle` names the cycle in the error.
2. **Stations are structures** (kind `station`, with a model and a deeper footprint), built in build mode's new **Stations** tab on the same grid.
   - They reuse placement checks, costs, the 50% refund, repair, HP and the maze check.
   - A station can't overlap anything (its whole footprint is checked).
   - A station's structure can name a tech: the workbench needs **Workbench I** learned. The sawhorse and kitchen need only Basic tools.
   - Stations aren't defenses: they don't count toward the defense rating, the weakest wall, or the night card's "Walls n/m".
3. **Two ways to craft** (`sim/crafting`, all sim commands):
   - **By hand:** hold to craft (mockup 39). Progress builds only while the button is held; letting go pauses, and holding again resumes. One craft per hold. This works anywhere, using the backpack, plus the stash at home.
   - **At a station:** recipes are **queued at home** and take their inputs then. They run on sim time **while Rook is away**: one job per standing station of that kind. A finished job goes to the stash, or **waits ("blocked") until the stash has room**. A cancelled job gives its inputs back.
   - This departs from mockup 39, where the workbench's spiked bat is held to craft. Holding for minutes at a station would defeat "stations work while you're away" (GAME_PLAN §8.2), so station recipes say **Add to queue** instead.
4. **Atomic crafts:** the inputs come off copies of the backpack and the stash, and the output goes whole into the first container with room. Both are committed only if everything worked.
   - Inputs used up can make the room ("no room" is checked after taking them).
   - A stack never splits across containers.
   - Nothing is created or lost, which the scenario tests check.
5. **Tech is learned in the Crafting tab** by paying a node's cost once its parents are known: Basic tools → Workbench I → Metalworking (the pickaxe and the wrench). Blueprints and skill points (B20) will be other ways in.
   - Knowledge lives per simulation (`sim/crafting/tech`), so building can ask about a station's tech without depending on the crafting module.
6. **The Crafting tab** (the inventory's second tab, a lazy chunk with the inventory):
   - **Desktop:** three columns: recipes with station chips (✓ built, ✕ not; tap to filter) · the selected recipe (stats, parts as have/need tiles with missing ones in red, Hold to craft or Add to queue, Track) · stations working (progress, Cancel) and the tech tree (Learn).
   - **Phone:** two panes as in mockup 39; the left one switches between Recipes, Working and Tech.
7. **Track** is the hook for the map screen (B32): it pins the missing part in the HUD with where it's found (lootables whose loot tables drop it) or made (station recipes). It clears itself when the item turns up.
8. **New content:**
   - Recipes:
     - by hand: bandage, cloth, planks
     - sawhorse: planks ×3
     - kitchen: hot stew (a new food)
     - workbench I: the **spiked bat** (a new weapon), nails ×6 from scrap, and with Metalworking the pickaxe and the wrench
   - Station costs: sawhorse 4 planks and 6 nails; kitchen 6 stone, 4 scrap metal and 2 planks; workbench 6 planks, 12 nails and 4 scrap metal.

## Consequences
- Station work is saved with the rest of the game in B21 (the queues and the known tech are plain data).
- More stations (furnace, forge, med station, radio bench…) are content: a structure with a model and recipes that name it.
- A breach damaging stations (GAME_PLAN §2) comes with the night director (B19); for now zombies only hit a station that blocks their path.
- Building still pays from the stash anywhere in the build area (B17), while crafting uses the stash only within reach of it. Build mode is effectively "at home"; G2 can revisit this.
