import type { SimContext } from '../simulation';

/** Rook's input for one tick, from the `player/input` commands. */
export type Input = {
  mx: number;
  mz: number;
  sprint: boolean;
  crouchPresses: number;
  dodge: boolean;
  attack: boolean;
  aimX: number;
  aimZ: number;
  interact: boolean;
};

/** Interact is held if any frame in this tick held it (a one-frame tap isn't lost when two frames share a tick); null without input. */
function heldInteract(ctx: SimContext): boolean | null {
  let on: boolean | null = null;
  for (const c of ctx.commands) if (c.type === 'player/input') on = (on ?? false) || (c.payload.interact ?? false);
  return on;
}

/** This tick's input; what isn't sent this tick (several ticks in one slow frame) carries over. */
export function readInput(ctx: SimContext, held: Input): Input {
  held.crouchPresses = 0;
  held.dodge = false;
  held.attack = false;
  const interact = heldInteract(ctx);
  for (const c of ctx.commands) {
    if (c.type !== 'player/input') continue;
    held.mx = c.payload.move.x;
    held.mz = c.payload.move.z;
    held.sprint = c.payload.sprint;
    if (c.payload.crouch) held.crouchPresses++;
    if (c.payload.dodge) held.dodge = true;
    if (c.payload.attack) held.attack = true;
    held.aimX = c.payload.aim?.x ?? 0;
    held.aimZ = c.payload.aim?.z ?? 0;
  }
  if (interact !== null) held.interact = interact;
  return held;
}
