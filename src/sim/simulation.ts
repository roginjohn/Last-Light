import { addComponent, addEntity, createWorld, entityExists, query, removeEntity } from 'bitecs';
import { CommandQueue, type Command } from '../core/commands';
import { EventBus } from '../core/events';
import { SIM_STEP } from '../core/fixedStep';
import { Rng } from '../core/rng';
import { CollisionWorld } from './collision';
import { createCoreComponents, type CoreComponents } from './components';

type SimWorld = ReturnType<typeof createSimWorld>;

export interface SimContext {
  readonly world: SimWorld;
  /** Static-world colliders. */
  readonly collision: CollisionWorld;
  /** Fixed step in seconds (always SIM_STEP). */
  readonly dt: number;
  readonly tick: number;
  readonly rng: Rng;
  readonly events: EventBus;
  /** Commands queued since the previous tick. */
  readonly commands: readonly Command[];
}

export type SimSystem = (ctx: SimContext) => void;

function createSimWorld() {
  return createWorld({ components: createCoreComponents() });
}

/** Features steer (write Velocity) before this order; anything that reads final positions runs after it. */
export const MOVEMENT_ORDER = 20;
const MOVEMENT_SYSTEM = 'core/movement';

const moved = { x: 0, z: 0 };

/**
 * Moves every entity with a Velocity and faces it along its motion. Entities with a Body slide
 * along static colliders, and their velocity becomes what they actually moved (so pushing into a
 * wall doesn't build up speed).
 */
function integrateMovement(ctx: SimContext): void {
  const { Transform, Velocity, Body } = ctx.world.components;
  for (const e of query(ctx.world, [Velocity, Transform])) {
    const vx = Velocity.x[e]!,
      vz = Velocity.z[e]!;
    if (vx === 0 && vz === 0) continue;
    const x = Transform.x[e]!,
      z = Transform.z[e]!;
    const r = Body.radius[e]!;
    if (r > 0 && ctx.collision.size > 0) {
      if (ctx.collision.move(x, z, r, vx * ctx.dt, vz * ctx.dt, moved, Body.gates[e] === 1)) {
        Velocity.x[e] = (moved.x - x) / ctx.dt;
        Velocity.z[e] = (moved.z - z) / ctx.dt;
      }
      Transform.x[e] = moved.x;
      Transform.z[e] = moved.z;
    } else {
      Transform.x[e] = x + vx * ctx.dt;
      Transform.z[e] = z + vz * ctx.dt;
    }
    Transform.rot[e] = Math.atan2(vx, vz);
  }
}

interface RegisteredSystem {
  name: string;
  order: number;
  run: SimSystem;
}

/**
 * The game rules runner. Pure: no rendering, DOM or audio. Deterministic for a given seed and
 * command sequence, which the scenario tests rely on.
 */
export class Simulation {
  readonly world = createSimWorld();
  /** This simulation's core component stores. */
  readonly c: CoreComponents = this.world.components;
  readonly events = new EventBus();
  readonly commands = new CommandQueue();
  readonly collision = new CollisionWorld();
  readonly rng: Rng;
  private systems: RegisteredSystem[] = [];
  private _tick = 0;

  constructor(readonly seed: number | string) {
    this.rng = new Rng(seed);
    this.addSystem(MOVEMENT_SYSTEM, integrateMovement, MOVEMENT_ORDER);
  }

  get tick(): number {
    return this._tick;
  }

  /** Restores the tick count from a save (B21): timers kept as sim time stay right. Before the first step only. */
  restoreTick(tick: number): void {
    this._tick = Math.max(0, Math.floor(tick));
  }

  /** Lower `order` runs first; equal orders keep registration order. */
  addSystem(name: string, run: SimSystem, order = 0): void {
    if (this.systems.some((s) => s.name === name)) throw new Error(`System "${name}" registered twice`);
    this.systems.push({ name, order, run });
    this.systems.sort((a, b) => a.order - b.order);
  }

  get systemNames(): string[] {
    return this.systems.map((s) => s.name);
  }

  /** Creates an entity with a Transform at the given position. */
  spawn(x = 0, y = 0, z = 0, rot = 0): number {
    const { Transform } = this.c;
    const eid = addEntity(this.world);
    addComponent(this.world, eid, Transform);
    Transform.x[eid] = Transform.px[eid] = x;
    Transform.y[eid] = Transform.py[eid] = y;
    Transform.z[eid] = Transform.pz[eid] = z;
    Transform.rot[eid] = Transform.prot[eid] = rot;
    return eid;
  }

  /** Removes an entity and all its components. The render bridge returns its visual to the pool. */
  despawn(eid: number): void {
    if (entityExists(this.world, eid)) removeEntity(this.world, eid);
  }

  /** Advances the world by exactly one fixed step. */
  step(): void {
    const { Transform } = this.c;
    for (const eid of query(this.world, [Transform])) {
      Transform.px[eid] = Transform.x[eid]!;
      Transform.py[eid] = Transform.y[eid]!;
      Transform.pz[eid] = Transform.z[eid]!;
      Transform.prot[eid] = Transform.rot[eid]!;
    }
    const ctx: SimContext = {
      world: this.world,
      collision: this.collision,
      dt: SIM_STEP,
      tick: this._tick,
      rng: this.rng,
      events: this.events,
      commands: this.commands.drain(),
    };
    for (const s of this.systems) s.run(ctx);
    this._tick++;
  }

  entityCount(): number {
    return query(this.world, [this.c.Transform]).length;
  }
}
