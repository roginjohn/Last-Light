import * as THREE from 'three';
import type { Settings } from '../core/settings';
import { attachInput, InputState } from '../platform/input';
import { TouchControls, type TouchView } from '../platform/touch';
import { screenToWorldMove } from '../render/cameraMath';
import type { WorldView } from '../render/worldView';
import type { Combat } from '../sim/combat';
import type { Simulation } from '../sim/simulation';
import { aimAssist } from './aim';
import type { FrameInput } from './featureModule';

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
}

/**
 * Turns every input device into one `FrameInput` per frame (M1, MOBILE_PLAN §8.3): keyboard and
 * mouse as before, plus touch (stick, buttons, camera gestures). Aim comes from the cursor on
 * desktop; on touch from dragging Attack, else aim assist. The camera turns with Q/R, right-drag
 * or a right-thumb drag, and snaps to 45° when the turn ends (unless the setting says free).
 */
export class GameControls {
  readonly input = new InputState();
  readonly touch: TouchControls;
  private wasTurning = false;
  private readonly aim = { x: 0, z: 0 };
  private readonly ray = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly hit = new THREE.Vector3();

  constructor(private readonly d: ControlsDeps) {
    const s = d.settings;
    this.touch = new TouchControls(
      this.input,
      { leftHanded: () => s.leftHanded, sprintLock: () => s.sprintLock, scale: () => TOUCH_SCALE[s.touchSize] },
      d.onTouchView,
    );
  }

  attach(): () => void {
    const a = attachInput(this.input),
      b = this.touch.attach();
    return () => {
      a();
      b();
    };
  }

  /** Camera turn this frame: gestures and right-drag, Q/R as 45° steps, and the snap when a turn ends. */
  updateCamera(menu: boolean): void {
    const i = this.input,
      rig = this.d.view.rig;
    if (menu) return;
    const turn = i.turnRadians();
    if (turn) rig.turnBy(turn);
    const keys = Number(i.wasPressed('turnRight')) - Number(i.wasPressed('turnLeft'));
    if (keys) {
      rig.snapYaw();
      rig.turnBy(keys * STEP);
    }
    if (this.wasTurning && !i.turning && this.d.settings.cameraTurn === 'snap') rig.snapYaw();
    this.wasTurning = i.turning;
  }

  /** This frame's game input. With a menu open (a night that doesn't pause), Rook stands still. */
  read(menu: boolean): FrameInput {
    const i = this.input;
    const yaw = this.d.view.rig.settings.yaw;
    const axis = menu ? { x: 0, y: 0 } : i.moveAxis();
    const touch = i.mode === 'touch';
    return {
      move: screenToWorldMove(axis.x, axis.y, yaw),
      sprint: !menu && i.isHeld('sprint'),
      crouch: !menu && i.wasPressed('crouch'),
      dodge: !menu && i.wasPressed('dodge'),
      // On touch, holding Attack keeps swinging (each swing starts when the last one ends).
      attack: !menu && (i.wasPressed('attack') || (touch && i.isHeld('attack'))),
      interact: !menu && i.isHeld('interact'),
      quick: menu ? 0 : QUICK_KEYS.findIndex((k) => i.wasPressed(k)) + 1,
      swap: !menu && i.wasPressed('swapWeapon'),
      light: !menu && i.wasPressed('flashlight'),
      aim: touch ? this.touchAim(yaw) : this.cursorAim(),
    };
  }

  endFrame(): void {
    this.input.endFrame();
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
    const r = this.d.canvas.getBoundingClientRect();
    this.ndc.set(((p.x - r.left) / r.width) * 2 - 1, -((p.y - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.d.view.rig.camera);
    if (!this.ray.ray.intersectPlane(this.ground, this.hit)) return this.aim;
    this.aim.x = this.hit.x - (T.x[e] ?? 0);
    this.aim.z = this.hit.z - (T.z[e] ?? 0);
    return this.aim;
  }
}
