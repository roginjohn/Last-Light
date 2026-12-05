/**
 * Input actions (BUILD_PLAN.md §5.18): gameplay asks "is `pause` pressed?", never "is Escape pressed?".
 * Bindings are data, so rebinding (B56) and gamepad (B56) plug in without touching gameplay. Touch (M1)
 * drives the same actions through the "virtual" API below: one gameplay path for every device.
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
  | 'toggleCamera'
  | 'turnLeft'
  | 'turnRight'
  | 'swapWeapon'
  | 'flashlight'
  | 'build'
  | 'upgrade'
  | 'bell'
  | 'scout'
  | 'map'
  | 'photo'
  | 'capture';

/** Which kind of input the player used last (button hints and the touch controls follow it). */
export type InputMode = 'keyboard' | 'touch' | 'gamepad';

export type Bindings = Readonly<Record<Action, readonly string[]>>;

/**
 * Default bindings. Keys are `KeyboardEvent.code`s, mouse buttons `Mouse<n>`, gamepad buttons
 * `Pad<n>` in the standard mapping (B56: A interact, B dodge, X swap, Y build, LB Scout, RB light,
 * LT crouch, RT attack, View inventory, Menu pause, L3 sprint, R3 bell, the d-pad the quickbar).
 */
export const DEFAULT_BINDINGS: Bindings = {
  moveUp: ['KeyW', 'ArrowUp'],
  moveDown: ['KeyS', 'ArrowDown'],
  moveLeft: ['KeyA', 'ArrowLeft'],
  moveRight: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight', 'Pad10'],
  crouch: ['KeyC', 'ControlLeft', 'Pad6'],
  dodge: ['Space', 'Pad1'],
  attack: ['Mouse0', 'KeyF', 'Pad7'],
  interact: ['KeyE', 'Pad0'],
  inventory: ['Tab', 'KeyI', 'Pad8'],
  quick1: ['Digit1', 'Pad12'],
  quick2: ['Digit2', 'Pad15'],
  quick3: ['Digit3', 'Pad13'],
  quick4: ['Digit4', 'Pad14'],
  quick5: ['Digit5'],
  pause: ['Escape', 'Pad9'],
  zoomIn: ['Equal', 'NumpadAdd'],
  zoomOut: ['Minus', 'NumpadSubtract'],
  toggleCamera: ['KeyV'],
  turnLeft: ['KeyQ'],
  turnRight: ['KeyR'],
  swapWeapon: ['KeyX', 'Pad2'],
  flashlight: ['KeyL', 'Pad5'],
  /** Build mode (B17); inside it R rotates, X demolishes, U upgrades, Shift chains. */
  build: ['KeyB', 'Pad3'],
  upgrade: ['KeyU'],
  /** Ring the bell (B19): the next wave now. */
  bell: ['KeyH', 'Pad11'],
  /** Scout's command menu (B24); while it's open, 1–5 pick a command. */
  scout: ['KeyG', 'Pad4'],
  /** The map (B32). */
  map: ['KeyM'],
  /** Photo mode (B54, mockup 21): P opens it and P leaves it; inside it G shows the grid, Enter takes the shot. */
  photo: ['KeyP'],
  capture: ['Enter', 'NumpadEnter'],
};

export class InputState {
  private readonly codeToActions = new Map<string, Action[]>();
  private readonly downCodes = new Set<string>();
  private readonly pressedThisFrame = new Set<Action>();
  /** Actions held by a non-key source (touch buttons, on-screen buttons clicked with a mouse). */
  private readonly virtualHeld = new Set<Action>();
  private wheel = 0;
  private turn = 0;
  private pinch = 0;
  /** Analogue move from the touch stick (screen space, length ≤ 1), or null when it's not in use. */
  analog: { x: number; y: number } | null = null;
  /** Screen-space aim from dragging the attack button (touch), or null. */
  aimOverride: { x: number; y: number } | null = null;
  /** Last input used. */
  mode: InputMode = 'keyboard';
  /** A camera-turn gesture or right-drag is in progress (the camera snaps when it ends). */
  turning = false;
  /** Last pointer position in CSS pixels, or null before the pointer has moved. */
  pointer: { x: number; y: number } | null = null;

  private current: Bindings = DEFAULT_BINDINGS;

  constructor(bindings: Bindings = DEFAULT_BINDINGS) {
    this.setBindings(bindings);
  }

  /** The bindings in use. */
  get bindings(): Bindings {
    return this.current;
  }

  /** New bindings (rebinding, B56): applies at once; nothing stays held from the old ones. */
  setBindings(bindings: Bindings): void {
    this.current = bindings;
    this.codeToActions.clear();
    this.downCodes.clear();
    for (const [action, codes] of Object.entries(bindings) as [Action, readonly string[]][]) {
      for (const code of codes) this.codeToActions.set(code, [...(this.codeToActions.get(code) ?? []), action]);
    }
  }

  /** Returns true if the key is bound (so the caller can preventDefault, e.g. arrow-key scrolling). */
  keyDown(code: string, repeat = false): boolean {
    const actions = this.codeToActions.get(code);
    if (!actions) return false;
    this.mode = code.startsWith('Pad') ? 'gamepad' : 'keyboard';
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
    this.virtualHeld.clear();
    this.analog = null;
    this.aimOverride = null;
    this.turning = false;
  }

  /** A non-key source pressed an action (touch button, on-screen button). Counts as a press this frame. */
  virtualDown(action: Action, mode: InputMode = 'touch'): void {
    if (!this.virtualHeld.has(action)) this.pressedThisFrame.add(action);
    this.virtualHeld.add(action);
    this.mode = mode;
  }

  virtualUp(action: Action): void {
    this.virtualHeld.delete(action);
  }

  /** A one-shot press (tap) that isn't held. */
  tap(action: Action, mode: InputMode = 'touch'): void {
    this.pressedThisFrame.add(action);
    this.mode = mode;
  }

  /** Camera turn from a gesture, radians (positive = clockwise from above), and pinch zoom in wheel steps. */
  addTurn(radians: number): void {
    this.turn += radians;
  }

  addPinch(steps: number): void {
    this.pinch += steps;
  }

  /** Gesture turn this frame (radians); keyboard turns are separate presses (turnLeft/turnRight). */
  turnRadians(): number {
    return this.turn;
  }

  isHeld(action: Action): boolean {
    if (this.virtualHeld.has(action)) return true;
    for (const code of this.downCodes) if (this.codeToActions.get(code)?.includes(action)) return true;
    return false;
  }

  /** True only on the frame the action went down (edge), for discrete actions like pause. */
  wasPressed(action: Action): boolean {
    return this.pressedThisFrame.has(action);
  }

  /** Screen-space move axis: x = right, y = up, each in -1..1, normalised for diagonals. */
  moveAxis(): { x: number; y: number } {
    if (this.analog && Math.hypot(this.analog.x, this.analog.y) > 0) return { x: this.analog.x, y: this.analog.y };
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
    return this.wheel + this.pinch + Number(this.wasPressed('zoomOut')) - Number(this.wasPressed('zoomIn'));
  }

  /** Call once at the end of every frame. */
  endFrame(): void {
    this.pressedThisFrame.clear();
    this.wheel = 0;
    this.turn = 0;
    this.pinch = 0;
  }
}

/** True when an event comes from inside a UI dialog (elements marked `data-ui-dialog`). */
function inDialog(e: Event): boolean {
  const t = e.target;
  return typeof Element !== 'undefined' && t instanceof Element && t.closest('[data-ui-dialog]') !== null;
}

/** True when a key goes into a text field. */
function typing(e: Event): boolean {
  const t = e.target;
  return typeof Element !== 'undefined' && t instanceof Element && t.closest('input, textarea, [contenteditable]') !== null;
}

/** True when a pointer event lands on a UI control (a HUD button): it belongs to the control, not the game. */
function onUiControl(e: Event): boolean {
  const t = e.target;
  return typeof Element !== 'undefined' && t instanceof Element && t.closest('[data-ui-dialog], [data-ui-control]') !== null;
}

/** Radians of camera turn per CSS pixel of right-drag. */
const TURN_PER_PX = 0.008;

/** Wires browser keyboard and wheel events into an InputState. Returns a function that removes the listeners. */
export function attachInput(state: InputState, target: Window = window): () => void {
  const wheel = (e: WheelEvent): void => {
    if (!inDialog(e)) state.addWheel(e.deltaY);
  };
  const down = (e: KeyboardEvent): void => {
    // Keys typed into a menu belong to it (Tab, arrows, Space, digits); only Esc still reaches the game,
    // and M (B32), which opens and closes the Map tab from inside the menu, unless it's typed into a field.
    if (inDialog(e) && e.code !== 'Escape' && !(e.code === 'KeyM' && !typing(e))) return;
    if (state.keyDown(e.code, e.repeat)) e.preventDefault();
  };
  const up = (e: KeyboardEvent): void => state.keyUp(e.code);
  // Mouse buttons are bound like keys ("Mouse0" = left button); right-drag turns the camera (M1).
  let dragX: number | null = null;
  const pdown = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse' || onUiControl(e)) return;
    state.keyDown(`Mouse${e.button}`);
    if (e.button === 2) {
      dragX = e.clientX;
      state.turning = true;
    }
  };
  const pup = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse') return;
    state.keyUp(`Mouse${e.button}`);
    if (e.button === 2) {
      dragX = null;
      state.turning = false;
    }
  };
  const menu = (e: Event): void => {
    if (!onUiControl(e)) e.preventDefault(); // right-click is the camera, not a context menu
  };
  const pmove = (e: PointerEvent): void => {
    if (dragX !== null && e.pointerType === 'mouse') {
      state.addTurn((e.clientX - dragX) * TURN_PER_PX);
      dragX = e.clientX;
    }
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
  target.addEventListener('contextmenu', menu);
  document.addEventListener('visibilitychange', vis);
  return () => {
    target.removeEventListener('wheel', wheel);
    target.removeEventListener('pointerdown', pdown);
    target.removeEventListener('pointerup', pup);
    target.removeEventListener('pointermove', pmove);
    target.removeEventListener('contextmenu', menu);
    target.removeEventListener('keydown', down);
    target.removeEventListener('keyup', up);
    target.removeEventListener('blur', release);
    document.removeEventListener('visibilitychange', vis);
  };
}
