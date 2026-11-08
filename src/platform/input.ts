/**
 * Input actions (BUILD_PLAN.md §5.18): gameplay asks "is `pause` pressed?", never "is Escape pressed?".
 * Bindings are data, so rebinding (B56) and gamepad/touch (B55/B56) plug in without touching gameplay.
 */
export type Action = 'moveUp' | 'moveDown' | 'moveLeft' | 'moveRight' | 'pause' | 'debug';

export type Bindings = Readonly<Record<Action, readonly string[]>>;

const DEFAULT_BINDINGS: Bindings = {
  moveUp: ['KeyW', 'ArrowUp'],
  moveDown: ['KeyS', 'ArrowDown'],
  moveLeft: ['KeyA', 'ArrowLeft'],
  moveRight: ['KeyD', 'ArrowRight'],
  pause: ['Escape', 'KeyP'],
  debug: ['F3'],
};

export class InputState {
  private readonly codeToActions = new Map<string, Action[]>();
  private readonly downCodes = new Set<string>();
  private readonly pressedThisFrame = new Set<Action>();

  constructor(bindings: Bindings = DEFAULT_BINDINGS) {
    for (const [action, codes] of Object.entries(bindings) as [Action, readonly string[]][]) {
      for (const code of codes) this.codeToActions.set(code, [...(this.codeToActions.get(code) ?? []), action]);
    }
  }

  /** Returns true if the key is bound (so the caller can preventDefault, e.g. arrow-key scrolling). */
  keyDown(code: string, repeat = false): boolean {
    const actions = this.codeToActions.get(code);
    if (!actions) return false;
    if (!repeat && !this.downCodes.has(code)) for (const a of actions) this.pressedThisFrame.add(a);
    this.downCodes.add(code);
    return true;
  }

  keyUp(code: string): void {
    this.downCodes.delete(code);
  }

  /** Window lost focus or tab hidden: nothing stays stuck down. */
  releaseAll(): void {
    this.downCodes.clear();
  }

  isHeld(action: Action): boolean {
    for (const code of this.downCodes) if (this.codeToActions.get(code)?.includes(action)) return true;
    return false;
  }

  /** True only on the frame the action went down (edge), for discrete actions like pause. */
  wasPressed(action: Action): boolean {
    return this.pressedThisFrame.has(action);
  }

  /** Screen-space move axis: x = right, y = up, each in -1..1, normalised for diagonals. */
  moveAxis(): { x: number; y: number } {
    const x = Number(this.isHeld('moveRight')) - Number(this.isHeld('moveLeft'));
    const y = Number(this.isHeld('moveUp')) - Number(this.isHeld('moveDown'));
    const len = Math.hypot(x, y);
    return len > 1 ? { x: x / len, y: y / len } : { x, y };
  }

  /** Call once at the end of every frame. */
  endFrame(): void {
    this.pressedThisFrame.clear();
  }
}

/** Wires browser keyboard events into an InputState. Returns a function that removes the listeners. */
export function attachKeyboard(state: InputState, target: Window = window): () => void {
  const down = (e: KeyboardEvent): void => {
    if (state.keyDown(e.code, e.repeat)) e.preventDefault();
  };
  const up = (e: KeyboardEvent): void => state.keyUp(e.code);
  const release = (): void => state.releaseAll();
  const vis = (): void => {
    if (document.visibilityState === 'hidden') state.releaseAll();
  };
  target.addEventListener('keydown', down);
  target.addEventListener('keyup', up);
  target.addEventListener('blur', release);
  document.addEventListener('visibilitychange', vis);
  return () => {
    target.removeEventListener('keydown', down);
    target.removeEventListener('keyup', up);
    target.removeEventListener('blur', release);
    document.removeEventListener('visibilitychange', vis);
  };
}
