# ADR 0071: Night light and atmosphere: a moon key, a rim on what matters, a dusty flashlight and a grade, all picture-only (B66)

- **Status:** Accepted (B66 · Night light, 2026-12-07).

## Context
In 1.0 the night was a darker, bluer copy of the day. The night preset dropped the sun to a dim blue and the hemisphere fill almost to black, so at midnight with no flashlight Rook, a walker and a fence all sat at the ground's brightness: measured in look-dev, a walker 10 m from Rook was 1.03:1 against what was behind it, and Rook 1.19:1. You could only see what was coming by its shadow, or by switching the flashlight on, which tells every zombie where you are. The flashlight itself was a spotlight with no visible beam. Weather changed fog and particles but not the colour of the light.

The 1.1 roadmap's B66 asks for nights that stay dangerous but readable, without touching the simulation's light field (stealth reads it), without resizing the canvas (the B61 iPhone fix), within 1 ms a frame on Medium, and with Low getting only the cheap parts.

## Decision
**Rule: everything here is picture-only. The light field the zombies use, the clock and the weather are read, never written; and every effect is neutral at its rest value, so a clear day looks exactly as it did.**

1. **The grade** (`render/grade.ts`, pure): `gradeAt(hour, weather)` gives an exposure, a key-light tint, a fill tint and a rim strength. Night (smooth from 18:36 to 20:12, out from 04:42 to 05:48) is a cool moon key; dawn is a little brighter; rain and storms cool and darken; heat warms; fog softens the rim. A clear day is exactly 1 in every channel.
2. **The moon key** (`render/lighting.ts`): the night preset's sun is a pale blue moon high enough to light tops and edges, and the hemisphere fill is lifted from near-black to a dark blue, so shapes read without the night looking like day. `lighting.set()` multiplies both by the grade each frame, and the renderer's exposure follows it (`BASE_EXPOSURE × grade`).
3. **The rim light** (`render/rim.ts`): an edge glow in the moon's colour, added to the emissive term by a shader patch (fresnel, `pow(1 − N·V, power)`). One shared pair of uniforms drives every patched material, so it costs nothing to change per frame and is exactly 0 by day. Characters get a tight edge (Rook, the crowd's instanced zombies, survivors, the skinned rigs); structures (fences, barricades) get a softer edge with a small lift, because flat planks face the camera at wide angles. Kits patch materials by role (`char`) or by a `rim` tag; tiles built in the worker carry the tag in the material name (the 8th field) and get it back in `unpackTile`.
4. **Material looks** (`render/looks.ts`), the same pattern: **glow** (emissive windows and lamps ×1 by day, up to ×2.3 at night), **sway** (grass, pines, broadleaf and bushes bend in the wind; the wind follows the weather, and an instanced tuft takes its phase from its position), **wet** (roads turn glossy and a little darker in rain and storms; High only). Each is a few ALU per pixel or vertex.
5. **The flashlight beam** (`render/features/beam.ts`): a soft additive cone along the spotlight with dust drifting in it, fading along its length and at its edges. The spotlight, and so the stealth light field, are unchanged.
6. **Atmosphere** (`render/atmosphere.ts`, a lazy chunk): up to four large transparent mist planes that follow the camera at dawn and on fog days; one points cloud of particles (fireflies on clear nights, leaves by day, dust on hot days, embers near smoke; none in rain at night or in fog), sized in metres; on High, five light-shaft sheets along the sun at the golden hours. Anything at zero strength is hidden, so it doesn't draw.
7. **A switch per tier for each feature** (`quality.look`):

   | Tier | Rim | Grade | Beam | Windows | Mist | Particles | Sway | Shafts | Wet roads |
   |---|---|---|---|---|---|---|---|---|---|
   | Low | ✓ | ✓ | | | | | | | |
   | Mobile | ✓ | ✓ | ✓ | ✓ | | 48 | ✓ | | |
   | Medium | ✓ | ✓ | ✓ | ✓ | ✓ | 96 | ✓ | | |
   | High | ✓ | ✓ | ✓ | ✓ | ✓ | 220 | ✓ | ✓ | ✓ |

8. **Reduced flashing** (B56): fireflies stop pulsing and hold steady, and the beam's dust slows to a fifth and thins.
9. **Shader patches don't change startup's shape.** The module-level objects in `rim.ts` and `looks.ts` are marked `/* @__PURE__ */`. Without it the bundler saw `new THREE.Color()` at module level as a side effect, which made every builder that imports the kit "side-effectful", and the map's prop builders (about 35 kB) moved from the lazy tile builder back into startup.
10. **Test hooks:** `?lookdev=1&hour=&weather=` grades the look-dev street at a fixed moment (sway and particles frozen); `&look=off` turns every switch off for comparisons; `&contrast=1` keeps the street unbaked and exposes `__lookdev.contrast(name)` (the scene drawn with and without one object, its own shadow off in both, and the mean luminance of the pixels it covers against what's behind it, with a dark-adapted floor of 0.005 instead of WCAG's daylight 0.05) and `__lookdev.bench(frames)`. In the game, `__lastLight.holdLight(hour, weather)` pins the picture's hour and grade and the debug readers show `look.hour`, `look.weather`, `look.exposure` and `look.atmosphere`.

## Consequences
- At midnight with no flashlight, in look-dev on Medium, Rook stands out from the ground at 3.3:1 (was 1.2:1), a walker 3.3 m away at 4.2:1 (was 1.0:1) and the near fence at 2.3:1 (2.7:1 before, but darker than what was behind it; now lighter). Low is the same within a few per cent. Night 1 at 20:06 is graded as full night, so the same holds then.
- The day is unchanged: the four existing look-dev goldens (all daytime, High) pass without an update.
- Startup grows by 2.9 kB (grade, rim, looks, the beam and the light's new fields); the atmosphere is a 2.6 kB lazy chunk. Startup has 0.56 kB of its 262 kB left: B67 needs a trim or a decision before it adds to startup.
- The rim and sway are vertex/fragment patches on existing materials: no new draws. The beam is one draw while the flashlight is on; the atmosphere adds at most one particle draw, four mist draws (dawn and fog only) and five shaft draws (High, golden hours only).
- Tests: the grade's curves and neutral day; the scene lighting at midnight and noon, the hold, and High's wet roads; the rim and looks patches (once only, cache keys, tags through the kit and the worker's names); every tier's switches; the atmosphere's particle kinds, shafts, mist and reduced flashing; the beam; 12 lighting goldens (4 times × 3 weathers on Medium); the midnight contrast check on Low and Medium (each ≥ 2:1); fireflies pulsing and steady with reduced flashing in the game.
