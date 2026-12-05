import { DEFAULT_BINDINGS, type Action, type Bindings, type InputMode } from './input';

/**
 * Rebinding (B56, ADR 0061): the player's changes on top of the default bindings, kept in the
 * settings as action → codes. Keyboard keys and gamepad buttons are rebound separately: a new key
 * replaces the action's keys (its mouse buttons and pad buttons stay); a new pad button replaces its
 * pad buttons. A code moved to a new action leaves the action that had it.
 */

export type BindKind = 'keys' | 'pad';

/** A gamepad button pressed while the Controls page waits for one: the gamepad module sends it as this window event (detail: the code). */
export const PAD_PRESS = 'll-pad-press';
type Overrides = Readonly<Record<string, readonly string[]>>;

const isPad = (code: string): boolean => code.startsWith('Pad');
const isMouse = (code: string): boolean => code.startsWith('Mouse');
const ofKind = (code: string, kind: BindKind): boolean => (kind === 'pad' ? isPad(code) : !isPad(code) && !isMouse(code));

/** The defaults with the player's changes for known actions. */
export function mergeBindings(overrides: Overrides): Bindings {
  const out: Record<string, readonly string[]> = { ...DEFAULT_BINDINGS };
  for (const [action, codes] of Object.entries(overrides)) if (action in DEFAULT_BINDINGS) out[action] = codes;
  return out as Bindings;
}

/**
 * Binds `code` to `action` (replacing that action's codes of the same kind), and takes it from any
 * other action. Returns the new overrides and the actions that lost it.
 */
export function rebind(overrides: Overrides, action: Action, code: string): { overrides: Overrides; taken: Action[] } {
  const kind: BindKind = isPad(code) ? 'pad' : 'keys';
  const current = mergeBindings(overrides);
  const next: Record<string, readonly string[]> = { ...overrides };
  const taken: Action[] = [];
  for (const [a, codes] of Object.entries(current) as [Action, readonly string[]][]) {
    if (a === action) next[a] = [...codes.filter((c) => !ofKind(c, kind)), code];
    else if (codes.includes(code)) {
      next[a] = codes.filter((c) => c !== code);
      taken.push(a);
    }
  }
  return { overrides: next, taken };
}

/** The codes of one kind bound to an action. */
export function codesOf(bindings: Bindings, action: Action, kind: BindKind): string[] {
  return bindings[action].filter((c) => ofKind(c, kind) || (kind === 'keys' && isMouse(c)));
}

const PAD = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', 'D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →'];
const NAMED: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Space: 'Space',
  Escape: 'Esc',
  Equal: '=',
  Minus: '−',
  NumpadAdd: 'Num +',
  NumpadSubtract: 'Num −',
  NumpadEnter: 'Num Enter',
  Backquote: '`',
  BracketLeft: '[',
  BracketRight: ']',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  Mouse0: 'Left click',
  Mouse1: 'Middle click',
  Mouse2: 'Right click',
};

/** A short label for a key, mouse button or gamepad button. */
export function codeLabel(code: string): string {
  if (NAMED[code]) return NAMED[code];
  if (isPad(code)) return PAD[Number(code.slice(3))] ?? code;
  if (isMouse(code)) return `Mouse ${code.slice(5)}`;
  const m = /^(?:Key|Digit|Numpad)(.+)$/.exec(code) ?? /^(Shift|Control|Alt|Meta)(?:Left|Right)$/.exec(code);
  if (m?.[1]) return m[1] === 'Control' ? 'Ctrl' : m[1];
  return code;
}

/** The label of an action's first code of a kind, or "—" when nothing is bound. */
export function actionLabel(bindings: Bindings, action: Action, kind: BindKind): string {
  const c = bindings[action].find((x) => ofKind(x, kind));
  return c ? codeLabel(c) : '—';
}

/**
 * Prompt keys (B56): the HUD's prompts name the default key ("E"). This maps each default key's
 * label to what's bound to that action now, for the device in use (a pad button when playing on a
 * gamepad). Only the labels that differ are listed.
 */
export function keyLabels(bindings: Bindings, mode: InputMode): Record<string, string> {
  const out: Record<string, string> = {};
  for (const action of Object.keys(DEFAULT_BINDINGS) as Action[]) {
    const def = DEFAULT_BINDINGS[action].find((c) => ofKind(c, 'keys'));
    if (!def) continue;
    const now = actionLabel(bindings, action, mode === 'gamepad' ? 'pad' : 'keys');
    const from = codeLabel(def);
    if (now !== from && !(from in out) && now !== '—') out[from] = now;
  }
  return out;
}
