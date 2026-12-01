import type { Action, InputMode, InputState } from '../input';
import { pinchToZoomSteps, twoFinger, type Point } from './gestures';
import { DEFAULT_STICK, FloatingStick } from './stick';

/** Actions a touch button holds while pressed (the rest are one-shot taps). Attack auto-repeats while held; Dodge is the brake while driving (B35). */
const HELD: ReadonlySet<string> = new Set(['attack', 'interact', 'sprint', 'dodge']);
/** Radians of camera turn per CSS px of right-zone drag. */
const TURN_PER_PX = 0.009;
/** The move zone is this share of the width (from the stick side). */
const MOVE_ZONE = 0.42;
/** Dragging Attack further than this (px) aims the swing by hand. */
const AIM_DRAG = 14;

type Role =
  | { kind: 'stick' }
  | { kind: 'ghost' }
  | { kind: 'camera'; x: number; y: number }
  | { kind: 'button'; action: Action; x: number; y: number };

/** What the touch overlay draws: the stick (base and knob, CSS px) and which buttons are down. */
export interface TouchView {
  stick: { ox: number; oy: number; kx: number; ky: number; sprint: boolean; locked: boolean } | null;
  held: readonly string[];
}

export interface TouchOptions {
  leftHanded(): boolean;
  sprintLock(): boolean;
  /** Stick scale (touch size setting). */
  scale(): number;
}

const closestAttr = (t: EventTarget | null, sel: string): HTMLElement | null =>
  typeof Element !== 'undefined' && t instanceof Element ? t.closest<HTMLElement>(sel) : null;

/**
 * Touch controls (M1, MOBILE_PLAN §4): a finger's role is decided where it lands and kept until it
 * lifts. On a `[data-touch-action]` button it presses that action; elsewhere on the stick side it
 * drives the floating stick; elsewhere on the other side it turns the camera (two fingers there:
 * pinch to zoom, twist to turn). Everything ends up in the same `InputState` the keyboard uses.
 * Buttons also work with a mouse (desktop's clickable action buttons).
 */
export class TouchControls {
  private readonly roles = new Map<number, Role>();
  private readonly cam = new Map<number, Point>();
  readonly stick = new FloatingStick({ ...DEFAULT_STICK });
  private view: TouchView = { stick: null, held: [] };
  private dirty = false;
  /**
   * Build mode (B17): a finger on the game drags the build ghost instead of the stick (where it is,
   * in CSS px, stays after it lifts); a second finger moves the camera.
   */
  placing = false;
  ghost: { x: number; y: number } | null = null;
  private ghostWas: { x: number; y: number } | null = null;
  private ghostAt = -Infinity;

  constructor(
    private readonly state: InputState,
    private readonly opts: TouchOptions,
    private readonly onView: (v: TouchView) => void = () => {},
  ) {}

  attach(target: Window = window): () => void {
    const down = (e: PointerEvent) => this.down(e);
    const move = (e: PointerEvent) => this.move(e);
    const up = (e: PointerEvent) => this.up(e);
    const gesture = (e: Event) => e.preventDefault(); // Safari's page pinch-zoom
    // Leaving the page (app switcher, a call, the lock screen) can swallow the fingers' "up" events:
    // lift them all, so Rook doesn't keep walking or swinging when the player comes back.
    const away = () => {
      if (target.document.visibilityState === 'hidden') this.reset();
    };
    const lift = () => this.reset();
    target.addEventListener('pointerdown', down, { passive: false });
    target.addEventListener('pointermove', move, { passive: false });
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
    target.document.addEventListener('gesturestart', gesture);
    target.document.addEventListener('visibilitychange', away);
    target.addEventListener('pagehide', lift);
    target.addEventListener('blur', lift);
    return () => {
      target.document.removeEventListener('visibilitychange', away);
      target.removeEventListener('pagehide', lift);
      target.removeEventListener('blur', lift);
      target.removeEventListener('pointerdown', down);
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
      target.document.removeEventListener('gesturestart', gesture);
      this.reset();
    };
  }

  /** Lift every finger (menus opening, the page hiding). */
  reset(): void {
    if (this.roles.size === 0) return;
    for (const id of [...this.roles.keys()]) this.release(id);
    this.publish();
  }

  private down(e: PointerEvent): void {
    const btn = closestAttr(e.target, '[data-touch-action]');
    if (btn && (e.pointerType !== 'mouse' || e.button === 0)) return this.press(e, btn);
    if (e.pointerType === 'mouse' || closestAttr(e.target, '[data-ui-dialog], [data-ui-control]')) return;
    this.state.mode = 'touch';
    if (this.placing && this.placeFinger(e)) return;
    const w = window.innerWidth;
    const stickSide = this.opts.leftHanded() ? e.clientX > w * (1 - MOVE_ZONE) : e.clientX < w * MOVE_ZONE;
    if (stickSide && !this.stick.active && !this.placing) {
      this.stick.opts.radius = DEFAULT_STICK.radius * this.opts.scale();
      this.stick.opts.lockAfter = this.opts.sprintLock() ? DEFAULT_STICK.lockAfter : 0;
      this.stick.start(e.clientX, e.clientY);
      this.roles.set(e.pointerId, { kind: 'stick' });
    } else {
      this.roles.set(e.pointerId, { kind: 'camera', x: e.clientX, y: e.clientY });
      this.cam.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.state.turning = true;
    }
    e.preventDefault();
    this.publish();
  }

  private move(e: PointerEvent): void {
    const role = this.roles.get(e.pointerId);
    if (!role) return;
    e.preventDefault();
    if (role.kind === 'ghost') this.ghost = { x: e.clientX, y: e.clientY };
    else if (role.kind === 'stick') {
      this.stick.move(e.clientX, e.clientY, performance.now() / 1000);
      this.state.analog = this.stick.axis();
      if (this.stick.sprinting) this.state.virtualDown('sprint');
      else this.state.virtualUp('sprint');
    } else if (role.kind === 'camera') this.moveCamera(e, role);
    else if (role.action === 'attack') {
      const dx = e.clientX - role.x,
        dy = e.clientY - role.y,
        d = Math.hypot(dx, dy);
      this.state.aimOverride = d > AIM_DRAG ? { x: dx / d, y: -dy / d } : null;
    }
    this.publish();
  }

  /** A finger (or the mouse) on a `[data-touch-action]` button presses its action. */
  private press(e: PointerEvent, btn: HTMLElement): void {
    const mode: InputMode = e.pointerType === 'mouse' ? 'keyboard' : 'touch';
    const action = btn.dataset.touchAction as Action;
    this.roles.set(e.pointerId, { kind: 'button', action, x: e.clientX, y: e.clientY });
    if (HELD.has(action)) this.state.virtualDown(action, mode);
    else this.state.tap(action, mode);
    btn.setPointerCapture?.(e.pointerId);
    e.preventDefault();
    this.publish();
  }

  /** Build mode: the first finger drags the ghost (true = handled); a second one joins the camera. */
  private placeFinger(e: PointerEvent): boolean {
    const ghostId = [...this.roles.entries()].find(([, r]) => r.kind === 'ghost')?.[0];
    if (ghostId === undefined) {
      this.roles.set(e.pointerId, { kind: 'ghost' });
      [this.ghostWas, this.ghostAt] = [this.ghost, performance.now()];
      this.ghost = { x: e.clientX, y: e.clientY };
      e.preventDefault();
      return true;
    }
    // Two fingers landing together are a camera gesture (pinch, twist), not a drag: the first one too.
    if (performance.now() - this.ghostAt < 250 && this.ghost) {
      this.roles.set(ghostId, { kind: 'camera', ...this.ghost });
      this.cam.set(ghostId, { ...this.ghost });
      this.ghost = this.ghostWas;
    }
    return false;
  }

  private moveCamera(e: PointerEvent, role: Extract<Role, { kind: 'camera' }>): void {
    const prev = this.cam.get(e.pointerId);
    const now = { x: e.clientX, y: e.clientY };
    if (this.cam.size >= 2 && prev) {
      const other = [...this.cam.entries()].find(([id]) => id !== e.pointerId)?.[1];
      if (other) {
        const g = twoFinger(prev, other, now, other);
        this.state.addPinch(pinchToZoomSteps(g.pinch));
        this.state.addTurn(-g.twist);
      }
    } else if (prev) this.state.addTurn((now.x - prev.x) * TURN_PER_PX);
    this.cam.set(e.pointerId, now);
    role.x = now.x;
    role.y = now.y;
  }

  private up(e: PointerEvent): void {
    if (!this.roles.has(e.pointerId)) return;
    this.release(e.pointerId);
    this.publish();
  }

  private release(id: number): void {
    const role = this.roles.get(id);
    this.roles.delete(id);
    if (!role) return;
    if (role.kind === 'stick') {
      this.stick.end();
      this.state.analog = null;
      this.state.virtualUp('sprint');
    } else if (role.kind === 'camera') {
      this.cam.delete(id);
      if (this.cam.size === 0) this.state.turning = false;
    } else if (role.kind === 'button') {
      this.state.virtualUp(role.action);
      if (role.action === 'attack') this.state.aimOverride = null;
    }
  }

  /** Something the overlay draws changed; it's handed over once a frame (`flush`), not once per pointer event. */
  private publish(): void {
    this.dirty = true;
  }

  /**
   * Hands the overlay what to draw, if it changed since the last frame. Fingers report moves far
   * more often than the screen refreshes; redrawing the overlay for each one only costs frame time.
   */
  flush(): void {
    if (!this.dirty) return;
    this.dirty = false;
    const s = this.stick;
    const k = s.knob();
    const held = [...this.roles.values()].flatMap((r) => (r.kind === 'button' ? [r.action] : []));
    this.view = {
      stick: s.active ? { ox: s.ox, oy: s.oy, kx: k.x, ky: k.y, sprint: s.sprinting, locked: s.locked } : null,
      held,
    };
    this.onView(this.view);
  }
}
