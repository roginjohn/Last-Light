# ADR 0008: Animation system: offset poses, phase-synced locomotion, heroes in the crowd texture

- **Status:** Accepted (B07, 2026-11-08)

## Context
B07 needs a clip library, blending without popping, procedural layers, CPU posing for hero characters, and item attachment (BUILD_PLAN.md §5.3). Crowds already play baked loops through one instanced draw call per archetype (ADR 0006). The nearest zombies should blend clips and react, without adding draw calls.

## Decision
1. **A pose is a flat array of joint offsets** (x, y, z rotation plus py height, 11 joints) on the rig's rest pose. Clips, blending, the crowd bake and hero posing all use it. `writeJointMatrices` is the single path from a pose to joint matrices, so the bake and CPU posing can't drift apart (tested against a scene-graph evaluation).
2. **Clips stay TypeScript data**, now with `loop: false` one-shots, `hold` (death stays down) and an `upper` mask (swing, hit, build play over walking legs). The validator enforces closure for loops, mask rules and finite values.
3. **The Animator is pure maths:**
   - Locomotion blends idle → walk → run by speed, on a shared phase that advances with distance travelled (feet don't slide, and walk/run blending never jumps). Crouch blends separately, with its own phase.
   - Actions crossfade in and out; one-shots fade out over their last 20%.
   - Procedural layers: lean from acceleration and turn rate, breathing at rest, head look-at.
   - All inputs are smoothed with frame-rate-independent time constants.
4. **"No popping" is tested by convergence:** halving the time step must roughly halve the largest per-step pose change across a script of every transition. A deliberate pop is shown to fail the check.
5. **Hero zombies:** the batch reserves animation-texture rows. The ~16 instances nearest the player (walker 10, runner 3, brute 3, within 12 m, with hysteresis) are posed on the CPU and written to those rows (one partial texture upload per hero per frame). They stay in the same instanced draw call. Promotion and demotion hand the walk phase across, so there's no pop. 48 heroes measured 0.63 ms/frame in Node on the dev machine; 16 is about 0.2 ms.
6. **Items attach to named sockets** (`weaponHand`, `offHand`). Items are built with their grip offset (`crowbar()`).
7. The `!` exception for in-range typed-array reads (ADR 0003) extends to `src/render/anim/**`.

## Consequences
- Rook is fully animated. Swing, hit, pry and build exist and play in the viewer (`?animdev=1`); gameplay triggers them from B08 (combat) and B10 (building).
- Crowd instances still only loop. Non-looping zombie clips (hit, death) play on heroes. A zombie dying far from the player becomes a hero for its death, or gets a baked death pose, in B08/B09.
- Hero geometry is the crowd level of detail (boxes). Rounded hero geometry for the closest zombies would need a separate batch; not needed so far.
