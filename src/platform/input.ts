/**
 * Input actions (BUILD_PLAN.md §5.18): gameplay asks "is `pause` pressed?", never "is Escape pressed?".
 * Bindings are data, so rebinding (B56) and gamepad/touch (B55/B56) plug in without touching gameplay.
 */
export type Action =
  | 'moveUp'
  | 'moveDown'
  | 'moveLeft'
  | 'moveRight'
  | 'sprint'
  | 'crouch'
  | 'dodge'
  | 'attack'
  | 'interact'
  | 'inventory'
  | 'quick1'
  | 'quick2'
  | 'quick3'
  | 'quick4'
  | 'quick5'
  | 'pause'
  | 'zoomIn'
  | 'zoomOut'
  | 'toggleCamera';

export type Bindings = Readonly<Record<Action, readonly string[]>>;

const DEFAULT_BINDINGS: Bindings = {
  moveUp: ['KeyW', 'ArrowUp'],
  moveDown: ['KeyS', 'ArrowDown'],
  moveLeft: ['KeyA', 'ArrowLeft'],
  moveRight: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  crouch: ['KeyC', 'ControlLeft'],
  dodge: ['Space'],
  attack: ['Mouse0', 'KeyF'],
  interact: ['KeyE'],
  inventory: ['Tab', 'KeyI'],
  quick1: ['Digit1'],
  quick2: ['Digit2'],
  quick3: ['Digit3'],
  quick4: ['Digit4'],
  quick5: ['Digit5'],
  pause: ['Escape', 'KeyP'],
  zoomIn: ['Equal', 'NumpadAdd'],
  zoomOut: ['Minus', 'NumpadSubtract'],
  toggleCamera: ['KeyV'],
};

export class InputState {
  private readonly codeToActions = new Map<string, Action[]>();
  private readonly downCodes = new Set<string>();
  private readonly pressedThisFrame = new Set<Action>();
  private wheel = 0;
  /** Last pointer position in CSS pixels, or null before the pointer has moved. */
  pointer: { x: number; y: number } | null = null;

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

  /** Mouse-wheel input in "notches" (positive = scroll down = zoom out). */
  addWheel(deltaY: number): void {
    this.wheel += Math.sign(deltaY) * Math.min(3, Math.abs(deltaY) / 100 || 1);
  }

  /** Zoom steps this frame from wheel + zoom keys (positive = out). */
  zoomSteps(): number {
    return this.wheel + Number(this.wasPressed('zoomOut')) - Number(this.wasPressed('zoomIn'));
  }

  /** Call once at the end of every frame. */
  endFrame(): void {
    this.pressedThisFrame.clear();
    this.wheel = 0;
  }
}

/** True when an event comes from inside a UI dialog (elements marked `data-ui-dialog`). */
function inDialog(e: Event): boolean {
  const t = e.target;
  return typeof Element !== 'undefined' && t instanceof Element && t.closest('[data-ui-dialog]') !== null;
}

/** Wires browser keyboard and wheel events into an InputState. Returns a function that removes the listeners. */
export function attachInput(state: InputState, target: Window = window): () => void {
  const wheel = (e: WheelEvent): void => {
    if (!inDialog(e)) state.addWheel(e.deltaY);
  };
  const down = (e: KeyboardEvent): void => {
    // Keys typed into a menu belong to it (Tab, arrows, Space, digits); only Esc still reaches the game.
    if (inDialog(e) && e.code !== 'Escape') return;
    if (state.keyDown(e.code, e.repeat)) e.preventDefault();
  };
  const up = (e: KeyboardEvent): void => state.keyUp(e.code);
  // Mouse buttons are bound like keys ("Mouse0" = left button).
  const pdown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && !inDialog(e)) state.keyDown(`Mouse${e.button}`);
  };
  const pup = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') state.keyUp(`Mouse${e.button}`);
  };
  const pmove = (e: PointerEvent): void => {
    if (state.pointer) {
      state.pointer.x = e.clientX;
      state.pointer.y = e.clientY;
    } else state.pointer = { x: e.clientX, y: e.clientY };
  };
  const release = (): void => state.releaseAll();
  const vis = (): void => {
    if (document.visibilityState === 'hidden') state.releaseAll();
  };
  target.addEventListener('keydown', down);
  target.addEventListener('keyup', up);
  target.addEventListener('blur', release);
  target.addEventListener('wheel', wheel, { passive: true });
  target.addEventListener('pointerdown', pdown);
  target.addEventListener('pointerup', pup);
  target.addEventListener('pointermove', pmove);
  document.addEventListener('visibilitychange', vis);
  return () => {
    target.removeEventListener('wheel', wheel);
    target.removeEventListener('pointerdown', pdown);
    target.removeEventListener('pointerup', pup);
    target.removeEventListener('pointermove', pmove);
    target.removeEventListener('keydown', down);
    target.removeEventListener('keyup', up);
    target.removeEventListener('blur', release);
    document.removeEventListener('visibilitychange', vis);
  };
}
