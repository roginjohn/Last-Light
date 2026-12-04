# ADR 0055: Full weapons (B50)

- **Status:** Accepted (B50, 2026-12-04).

## Context
B50 (BUILD_PLAN §6, GAME_PLAN §6) is the combat toolkit. It asks for:
- the bow, crossbow, slingshot, pistol, shotgun and rifle;
- throwables: the bottle, firecracker, molotov and pipe bomb;
- mods (grip tape, nails, a scope, a short-lived silencer);
- the forge (advanced metal parts and weapon mods, late Metalworking).

Tests: guns emit noise that pulls hordes; ammo crafting. Done when every weapon has a niche.

GAME_PLAN §6 sets the split: quiet ranged weapons (slingshot, bow, crossbow) whose ammo can be recovered or crafted; loud ranged weapons (pistol, shotgun, rifle) with rare ammo whose shots call hordes; throwables for crowd control and luring.

Melee already had an equipment slot named `ranged` (B13) that nothing used.

## Decision
1. **Ranged weapons are weapons with a `shot`** (`content/schemas/arsenal.ts`, `weapons/ranged.json`):
   - **The shot:** its ammo item, speed, pellets, spread (degrees), recover chance, pierce, armor pierce, and `gun` (loud).
   - **The rest is the usual weapon stats:** damage, wind-up (the draw), cooldown, range, noise, stamina, durability, knockback, crit and stagger.
   - The schema checks that a weapon is `ranged` exactly when it has a shot. The content checks ensure the ammo is an ammo item and a mod's `fits` names weapons.
2. **The second hand** (`sim/inventory`, `sim/arsenal/hand.ts`):
   - A ranged weapon is worn in the `ranged` equipment slot. The swap key (X, the touch Swap button) **toggles** between it and the melee weapon in the belt. Lowering always returns to the same melee weapon, so a ranged weapon never steals the melee slot.
   - Quickbar keys raise or lower it too. Down, or with the slot empty, the hand is lowered. The raised hand is saved with the inventory.
   - Attack, raised, is a draw then a shot. It doesn't buffer, can't be dodged out of mid-draw, and slows Rook to `moveScale` (0.55).
   - **Aim assist:** the shot snaps to the nearest zombie within 7° of the stick or mouse aim (40° with no aim), only where the line is clear.
   - **With no ammo** it clicks dry (`arsenal/empty`).
   - Every shot costs one durability. At 0 the weapon breaks and the hand drops to melee.
3. **Projectiles** (`hand.fly`, after movement):
   - Each tick a projectile sweeps a segment. A wall stops it (found by bisection). Zombies along the segment are hit in order through `combat.land`: the usual damage, crit, knockback, stagger and death rewards, without melee's reach check.
   - `pierce` lets it go on through more bodies (a crossbow bolt through one, a rifle round through two).
   - `armorPierce` takes a share off the target's armor (the bolt 0.5, the rifle 0.8, a pistol 0.2), so the armored walker isn't only for blunt weapons.
   - A stopped arrow, bolt or pebble is dropped on the ground (by its recover chance) as a pick-up, 0.3 m short of what it hit.
4. **Noise is the cost of a gun:**
   - A gun's shot emits its noise (55–95) at Rook as his own noise, so it feeds the night's size like any other. That is more than any zombie's hearing (at most 28) and reaches the roaming hordes (who hear at 160 m).
   - A bow is 4 and a slingshot 3: under half a walker's hearing.
   - A ranged hit makes the noise of a hit (2), not the weapon's.
   - **The silencer** cuts a gun's noise to a quarter for 12 shots, then wears out (`arsenal/broke` with the mod).
5. **Throwables** (`sim/arsenal/throws.ts`). An item with a `throw`: used from the backpack, it is thrown toward the aim (the aim stick's length sets the distance) and lands short of walls. There are four kinds:
   - **Lure** (the bottle): a noise where it lands.
   - **Cracker** (the firecracker): noises there for 6 s.
   - **Fire** (the molotov): a 2.5 m patch for 7 s that burns zombies (14/s) and Rook (6/s).
   - **Blast** (the pipe bomb): after a 2 s fuse, 150 damage at the centre falling to 40% at 5 m, with knockback and stagger. Walls shield. Rook takes half. Its noise (100) is a gunshot's.

   Kills by fire count as traps (a share of the XP); a blast's kills are Rook's own hits.
6. **Mods** are items with a `mod` (`sim/arsenal/mods.ts`), stored on the weapon's stack (`Stack.mods`, saved):
   - **The mods:** grip tape (stamina ×0.75; melee, bow, slingshot), a nail wrap (damage ×1.25; crowbar, bat), a scope (range ×1.4, crit +0.1; bow, crossbow, pistol, rifle) and the silencer.
   - **Fitting:** a mod is used from the backpack and fits the weapon in hand (the raised one first), else the other. A mod that fits nothing isn't used up. Fitting the same mod again replaces it.
   - **Melee mods** apply through the modifiers store (`weapon:mods`). **Ranged mods** are read when a shot is fired.
7. **The forge** (a station; tech `forging` after Metalworking) makes the late kit:
   - gunpowder (compost and logs) and every round (pistol rounds, shells, rifle rounds; scrap and gunpowder);
   - the crossbow and its bolts, the pipe bomb, the scope and the silencer;
   - glass bottles.

   **At the workbench:** the slingshot, the bow, arrows, grip tape, the nail wrap and firecrackers. **By hand:** pebbles and the molotov.

   **In loot:** guns and ammo are rare finds:
   - **Police:** the pistol, rounds and gunpowder in lockers, and the shotgun with shells in the armory.
   - **Camps:** the rifle and the bow.
   - **Supply drops:** shells and the scope.
   - **Sealed cases:** the silencer.
8. **The niches** (tested as a table):
   - **The slingshot** is the quietest and cheapest (pebbles by hand; most come back).
   - **The bow** is quiet, and its arrows are crafted and recovered.
   - **The crossbow** hits hardest per quiet shot, through armor.
   - **The pistol** fires fastest.
   - **The shotgun** hits most bodies in one shot (8 pellets over 24°).
   - **The rifle** reaches farthest and passes through a line.
9. **On screen and in the ear** (`features/arsenal.ts` → `arsenalLive.ts`, `render/features/arsenal.ts`; all after startup):
   - **Models:** the forge, and each ranged weapon in Rook's hand while raised (the melee weapon hidden).
   - **Shots:** streaks for arrows, bolts and pebbles, a tracer for rounds, and a muzzle flash.
   - **Throwables:** arcs in the air, the pipe bomb blinking on its fuse, flames, firecracker sparks, a blast's flash and smoke.
   - **The HUD:** the weapon card shows the ammo left (the touch Attack button too). The inventory's details show shot noise, pellets, range and the fitted mods, with a Throw or Fit verb.
   - **Feed lines:** empty, broke, a worn silencer, mod fitted or nothing it fits, and the first loud shot's warning.
   - **Sounds:** from the existing takes; no new audio.
   - **Debug:** `arsenalKit(weapon, ammo)`.
   - Touch aim's reach counts only melee weapons, so the rifle's 48 m doesn't swamp it.

## Consequences
- A new ranged weapon, throwable or mod is data. A new throwable *kind* is one branch in `throws.ts`.
- A gun is always a trade: it solves the fight in front of Rook and makes a later one bigger (the night's noise, hordes walking in). The quiet weapons are slower and cheaper and never draw a crowd.
- Ammo is the economy's new sink: gunpowder needs compost (farming) and logs, rounds need scrap.
- **Budgets after B50:**
  - startup 249.3 of 262 kB;
  - all JS 437.6 of 520 kB;
  - the largest lazy chunk 7.9 of 12 kB;
  - the tile worker 58.5 of 72 kB.
