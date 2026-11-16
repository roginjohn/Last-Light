/**
 * Shared ECS components (BUILD_PLAN.md §3.3). Hot data lives in typed arrays sized to MAX_ENTITIES,
 * indexed by entity id. Each Simulation owns its own stores (so tests and the future siege-sim
 * worker can run several simulations side by side). Feature components live in their feature folder.
 */
const MAX_ENTITIES = 16384;

export const f32 = (): Float32Array => new Float32Array(MAX_ENTITIES);
export const u16 = (): Uint16Array => new Uint16Array(MAX_ENTITIES);

export function createCoreComponents() {
  return {
    /** World position (metres, y up) and yaw (radians), plus the previous tick's values for render interpolation. */
    Transform: { x: f32(), y: f32(), z: f32(), rot: f32(), px: f32(), py: f32(), pz: f32(), prot: f32() },
    /** Planar velocity (metres per second). */
    Velocity: { x: f32(), z: f32() },
    /** Collides with the static world as a circle of this radius (metres), sliding along walls. `gates` = 1 walks through gates (Rook, B14). */
    /** `land` 1: can't go into swim-depth water (zombies, Scout; B26) and is slowed wading. */
    Body: { radius: f32(), gates: new Uint8Array(MAX_ENTITIES), land: new Uint8Array(MAX_ENTITIES) },
    /** Something zombies hunt (Rook now, survivors later). `crouched` makes it harder to see (B09). */
    Prey: { crouched: new Uint8Array(MAX_ENTITIES) },
    /** Which visual the renderer shows for this entity (e.g. "sandbox/probe"). Presentation decides how it looks. */
    Visual: { kind: [] as string[] },
  };
}

export type CoreComponents = ReturnType<typeof createCoreComponents>;
