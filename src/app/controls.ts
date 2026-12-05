import * as THREE from 'three';
import type { Settings } from '../core/settings';
import { attachInput, InputState } from '../platform/input';
import type { TouchControls, TouchView } from '../platform/touch';
import { screenToWorldMove } from '../render/cameraMath';
import type { WorldView } from '../render/worldView';
import type { Combat } from '../sim/combat';
import type { Simulation } from '../sim/simulation';
import { aimAssist } from './aim';
import type { FrameInput } from './featureModule';
import type { PadReader } from '../platform/gamepad';

const QUICK_KEYS = ['quick1', 'quick2', 'quick3', 'quick4', 'quick5'] as const;
const STEP = Math.PI / 4;
const TOUCH_SCALE = { small: 0.85, medium: 1, large: 1.2 } as const;

interface ControlsDeps {
  canvas: HTMLCanvasElement;
  view: WorldView;
  sim: Simulation;
  settings: Readonly<Settings>;
  /** The entity the camera follows (Rook), or −1. */
  focus(): number;
  /** The combat module, once a feature has created it (aim assist reads its agent grid). */
  combat(): Combat | null;
  /** Reach used by aim assist, metres. */
  reach: number;
  onTouchView(v: TouchView): void;
  /** The touch controls' class (B36: boot loads it beside the startup bundle); left out, there are none (tests). */
  touch?: typeof TouchControls;
}

/**
 * Turns every input device into one `FrameInput` per frame (M1, MOBILE_PLAN §8.3): keyboard and
 * mouse as before, plus touch (stick, buttons, camera gestures). Aim comes from the cursor on
 * desktop; on touch from dragging Attack, else aim assist. The camera turns with Q/R, right-drag
 * or a right-thumb drag, and snaps to 45° when the turn ends (unless the setting says free).
 */
export class GameControls {
  readonly input = new InputState();
  readonly touch: TouchControls | null;
  private wasTurning = false;
  private readonly aim = { x: 0, z: 0 };
  private readonly ray = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly hit = new THREE.Vector3();
  /** The gamepad (B56): loaded when one connects. */
  private pad: PadReader | null = null;
  /** Build mode on a gamepad: the ghost's spot, moved by the left stick (Rook stands). */
  private padCursor: { x: number; z: number } | null = null;
  private padAt = 0;

  constructor(private readonly d: ControlsDeps) {
    const s = d.settings;
    this.touch = d.touch
      ? new d.touch(
          this.input,
          { leftHanded: () => s.leftHanded, sprintLock: () => s.sprintLock, scale: () => TOUCH_SCALE[s.touchSize] },
          d.onTouchView,
        )
      : null;
  }

  attach(): () => void {
    const a = attachInput(this.input),
      b = this.touch?.attach() ?? (() => {});
    // The gamepad code loads the first time a pad shows up (browsers report one at its first press).
    const load = (): void => {
      if (!this.pad) void import('../platform/gamepad').then((m) => (this.pad ??= m.createPadReader(this.input)));
    };
    window.addEventListener('gamepadconnected', load);
    if (navigator.getGamepads?.().some(Boolean)) load();
    return () => {
      a();
      b();
      window.removeEventListener('gamepadconnected', load);
    };
  }

  /** Reads the gamepad, if there is one (every animation frame, before the frame pacer). */
  pollPad(menu: boolean): void {
    this.pad?.poll(performance.now(), menu);
  }

  /**
   * Camera turn this frame: gestures and right-drag, Q/R as 45° steps, and the snap when a turn ends.
   * In build mode R rotates the piece instead, so the keys don't turn the camera (B17).
   */
  updateCamera(menu: boolean, building = false): void {
    const i = this.input,
      rig = this.d.view.rig;
    if (menu) return;
    const turn = i.turnRadians();
    if (turn) rig.turnBy(turn);
    const keys = building ? 0 : Number(i.wasPressed('turnRight')) - Number(i.wasPressed('turnLeft'));
    if (keys) {
      rig.snapYaw();
      rig.turnBy(keys * STEP);
    }
    if (this.wasTurning && !i.turning && this.d.settings.cameraTurn === 'snap') rig.snapYaw();
    this.wasTurning = i.turning;
  }

  /**
   * This frame's game input. With a menu open (a night that doesn't pause), Rook stands still. In
   * build mode (B17) the click places instead of swinging, X demolishes instead of swapping, and on
   * touch Rook stands while a finger drags the ghost.
   */
  read(menu: boolean, building = false, scoutMenu = false, driving = false): FrameInput {
    const i = this.input;
    const yaw = this.d.view.rig.settings.yaw;
    const touch = i.mode === 'touch';
    const pad = i.mode === 'gamepad';
    const still = menu || (building && (touch || pad));
    const axis = still ? { x: 0, y: 0 } : i.moveAxis();
    const move = screenToWorldMove(axis.x, axis.y, yaw);
    if (driving) return this.driveInput(move, menu);
    if (!building) this.padCursor = null;
    const padBuild = pad && building && !menu;
    const buttons = this.buttons(!menu && !building, menu, touch, scoutMenu);
    // On a pad in build mode A, RB and LB act on the piece (place, rotate, upgrade), not the world.
    if (padBuild) Object.assign(buttons, { interact: false, light: false, scout: { toggle: false, pick: 0 } });
    return {
      move,
      ...buttons,
      sprint: !still && !building && i.isHeld('sprint'),
      aim: touch || pad ? this.touchAim(yaw) : this.cursorAim(),
      build: building && !menu ? (padBuild ? this.padBuildInput(i.moveAxis(), yaw) : this.buildInput(touch)) : null,
      drive: null,
    };
  }

  /** Driving (B35): the stick steers; Dodge brakes (held), Attack or H sounds the horn, L the headlights, C the sail (B49); E gets out. */
  private driveInput(move: { x: number; z: number }, menu: boolean): FrameInput {
    const i = this.input;
    const off = { crouch: false, dodge: false, attack: false, quick: 0, swap: false, light: false, bell: false };
    return {
      move,
      ...off,
      interact: !menu && (i.isHeld('interact') || i.wasPressed('interact')),
      scout: { toggle: false, pick: 0 },
      sprint: false,
      aim: { x: 0, z: 0 },
      build: null,
      drive: menu
        ? { brake: true, horn: false, lights: false, sail: false }
        : {
            brake: i.isHeld('dodge'),
            horn: i.wasPressed('attack') || i.wasPressed('bell'),
            lights: i.wasPressed('flashlight'),
            // B49: in a boat with a sail, crouch (C) raises or lowers it.
            sail: i.wasPressed('crouch'),
          },
    };
  }

  /** Action buttons: off with a menu open; in build mode the swing, swap, quickbar, crouch and dodge are off too. */
  private buttons(
    play: boolean,
    menu: boolean,
    touch: boolean,
    scoutMenu: boolean,
  ): Omit<FrameInput, 'move' | 'sprint' | 'aim' | 'build' | 'drive'> {
    const i = this.input;
    const digit = this.digit();
    return {
      crouch: play && i.wasPressed('crouch'),
      dodge: play && i.wasPressed('dodge'),
      // On touch, holding Attack keeps swinging (each swing starts when the last one ends).
      attack: play && (i.wasPressed('attack') || (touch && i.isHeld('attack'))),
      // A press released within the frame still counts (a quick tap on E or the context button).
      interact: !menu && (i.isHeld('interact') || i.wasPressed('interact')),
      // With Scout's menu open (B24) the number keys pick his command instead of the quickbar.
      quick: play && !scoutMenu ? digit : 0,
      scout: this.scoutKeys(menu, scoutMenu, digit),
      swap: play && i.wasPressed('swapWeapon'),
      light: !menu && i.wasPressed('flashlight'),
      bell: !menu && i.wasPressed('bell'),
    };
  }

  /** The number key pressed this frame, 1–5, or 0. */
  private digit(): number {
    return QUICK_KEYS.findIndex((k) => this.input.wasPressed(k)) + 1;
  }

  /** Scout (B24): G toggles his menu; with it open, the number key picks his command. */
  private scoutKeys(menu: boolean, scoutMenu: boolean, digit: number): FrameInput['scout'] {
    return { toggle: !menu && this.input.wasPressed('scout'), pick: !menu && scoutMenu ? digit : 0 };
  }

  private readonly cursor = { x: 0, z: 0 };
  /** Build mode: the ghost follows the mouse, or the finger dragging it; keys act on it. */
  private buildInput(touch: boolean): NonNullable<FrameInput['build']> {
    const i = this.input;
    const screen = touch ? (this.touch?.ghost ?? null) : i.pointer;
    const hit = screen ? this.groundAt(screen.x, screen.y) : null;
    if (hit) [this.cursor.x, this.cursor.z] = [hit.x, hit.z];
    return {
      cursor: hit ? this.cursor : null,
      place: !touch && i.wasPressed('attack'),
      rotate: i.wasPressed('turnRight'),
      demolish: i.wasPressed('swapWeapon'),
      upgrade: i.wasPressed('upgrade'),
      chain: i.isHeld('sprint'),
    };
  }

  /**
   * Build mode on a gamepad (B56): the left stick walks the ghost (from in front of Rook), A or RT
   * places, RB rotates, X demolishes, LB upgrades, L3 held chains. Rook stands still meanwhile.
   */
  private padBuildInput(axis: { x: number; y: number }, yaw: number): NonNullable<FrameInput['build']> {
    const i = this.input;
    const move = screenToWorldMove(axis.x, axis.y, yaw);
    const now = performance.now();
    const dt = this.padAt ? Math.min(0.1, (now - this.padAt) / 1000) : 0;
    this.padAt = now;
    const e = this.d.focus();
    if (!this.padCursor && e >= 0) {
      const T = this.d.sim.c.Transform;
      const ahead = screenToWorldMove(0, 1, yaw);
      this.padCursor = { x: (T.x[e] ?? 0) + ahead.x * 3, z: (T.z[e] ?? 0) + ahead.z * 3 };
    }
    if (this.padCursor) {
      this.padCursor.x += move.x * 6 * dt;
      this.padCursor.z += move.z * 6 * dt;
    }
    return {
      cursor: this.padCursor,
      place: i.wasPressed('attack') || i.wasPressed('interact'),
      rotate: i.wasPressed('turnRight') || i.wasPressed('flashlight'),
      demolish: i.wasPressed('swapWeapon'),
      upgrade: i.wasPressed('upgrade') || i.wasPressed('scout'),
      chain: i.isHeld('sprint'),
    };
  }

  /** The point on the ground (y = 0) under a screen position, or null. */
  private groundAt(sx: number, sy: number): THREE.Vector3 | null {
    const r = this.d.canvas.getBoundingClientRect();
    this.ndc.set(((sx - r.left) / r.width) * 2 - 1, -((sy - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.d.view.rig.camera);
    return this.ray.ray.intersectPlane(this.ground, this.hit);
  }

  endFrame(): void {
    this.input.endFrame();
    this.touch?.flush();
  }

  /** Touch: the direction Attack is dragged in, else the nearest zombie in front (aim assist), else facing. */
  private touchAim(yaw: number): { x: number; z: number } {
    const o = this.input.aimOverride;
    if (o) {
      const w = screenToWorldMove(o.x, o.y, yaw);
      this.aim.x = w.x;
      this.aim.z = w.z;
      return this.aim;
    }
    const combat = this.d.combat(),
      e = this.d.focus();
    const a = this.d.settings.aimAssist && combat && e >= 0 ? aimAssist(this.d.sim, combat, e, this.d.reach) : null;
    this.aim.x = a?.x ?? 0;
    this.aim.z = a?.z ?? 0;
    return this.aim;
  }

  /** Desktop: direction from the focus entity to the cursor on the ground (0,0 until the mouse moves). */
  private cursorAim(): { x: number; z: number } {
    const p = this.input.pointer,
      e = this.d.focus();
    this.aim.x = this.aim.z = 0;
    if (!p || e < 0) return this.aim;
    const T = this.d.sim.c.Transform;
    const hit = this.groundAt(p.x, p.y);
    if (!hit) return this.aim;
    this.aim.x = hit.x - (T.x[e] ?? 0);
    this.aim.z = hit.z - (T.z[e] ?? 0);
    return this.aim;
  }
}
