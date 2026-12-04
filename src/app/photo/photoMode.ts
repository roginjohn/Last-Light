import * as THREE from 'three';
import { ROOK_ACTIONS, ROOK_LOCOMOTION } from '../../assets/clips/rook';
import type { Clip } from '../../assets/clips/clip';
import type { InputState } from '../../platform/input';
import { applyPose, createPose, sampleClip, type RestPose } from '../../render/anim/pose';
import type { CharacterRig } from '../../assets';
import { drawFrame } from '../../render/photo/frame';
import { GRADES } from '../../render/photo/looks';
import { gradePass, setGrade, setTiltShift, tiltShiftPass } from '../../render/photo/passes';
import { createPostPipeline } from '../../render/post';
import type { WorldView } from '../../render/worldView';
import type { PhotoChange, PhotoView } from '../../ui/photo/types';
import type { HudStore } from '../../ui/store';
import { EN_PHOTO } from '../../ui/strings/enPhoto';
import { distanceToZoom, panFocus, PHOTO, pitchToTilt, POSES, shotName, tiltToPitch, zoomToDistance } from './photoMath';

/** What photo mode needs from the game (B54). */
export interface PhotoHost {
  view: WorldView;
  canvas: HTMLCanvasElement;
  input: InputState;
  hud: HudStore;
  /** The tier draws ambient occlusion (High): the shot keeps it. */
  ao: boolean;
  /** Rook where he's drawn now, or null with no one to follow. */
  rook(): { x: number; y: number; z: number } | null;
  standAt(x: number, z: number): number;
  /** The world is paused behind photo mode. */
  paused(): boolean;
  day(): number | null;
  place: string;
  close(): void;
  /** Puts the light back as the game had it (the clock's hour, or the sandbox's preset). */
  restoreLight(): void;
}

export interface PhotoMode {
  /** Where the camera looks: the world streams around it. */
  readonly focus: { x: number; z: number };
  /** Moves the camera from this frame's input; call where the play camera would follow Rook. */
  frame(dt: number): void;
  /** A short state string for tests and the debug overlay. */
  debug(): string;
  dispose(): void;
}

type RookAnim = { rig: CharacterRig; rest: RestPose };
const CLIPS: readonly Clip[] = [...Object.values(ROOK_LOCOMOTION), ...ROOK_ACTIONS];

/**
 * Photo mode (B54, mockup 21): the camera leaves Rook (free camera, zoom, tilt, turn), the world is
 * drawn through its own chain (tilt-shift depth of field and the look's grade, MSAA, AO where the
 * tier has it), the hour can be moved, characters hidden and Rook posed, and Enter saves the frame
 * as a PNG, with the frame and logo when they're on. Loaded on first use; nothing in play changes.
 */
export function createPhotoMode(host: PhotoHost): PhotoMode {
  const { view, canvas, input, hud } = host;
  const rig = view.rig;
  const saved = { pitch: rig.settings.pitch, yaw: rig.settings.yaw, distance: rig.distance };
  let yaw = rig.settings.yaw;
  const focus = { x: rig.focusPoint.x, z: rig.focusPoint.z };
  const state: PhotoView = {
    free: false,
    zoom: distanceToZoom(rig.distance),
    tilt: pitchToTilt(rig.settings.pitch),
    dof: 0,
    look: 'none',
    hour: Math.round(view.lighting.hour * 4) / 4,
    hide: false,
    pose: 'game',
    poses: POSES.map((p) => ({ id: p.id, name: EN_PHOTO.poses[p.id] ?? p.id })),
    frame: true,
    grid: false,
    paused: host.paused(),
    saved: '',
    failed: false,
  };
  const publish = (): void => void (hud.photo.value = { ...state });

  // The chain: the scene (with AO on High), colour output, then the blur and the look.
  const blurX = tiltShiftPass('x'),
    blurY = tiltShiftPass('y'),
    grade = gradePass();
  const size = new THREE.Vector2();
  const pipeline = createPostPipeline(view.renderer, view.scene, rig.camera, canvas.clientWidth, canvas.clientHeight, {
    ao: host.ao,
    after: [blurX, blurY, grade],
    samples: 4,
  });
  let sizeKey = '';

  // The frame and logo over the live view, drawn as the PNG will have them.
  const overlay = document.createElement('canvas');
  overlay.className = 'll-photo-frame';
  overlay.setAttribute('aria-hidden', 'true');
  Object.assign(overlay.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
  canvas.after(overlay);
  let overlayKey = '';
  const caption = (): string => EN_PHOTO.caption(host.day(), host.place);

  // Dragging on the view: one finger or the left button moves the free camera (or turns round Rook);
  // two fingers pinch to zoom.
  const pointers = new Map<number, { x: number; y: number }>();
  let drag = { x: 0, y: 0 },
    pinch = 0;
  const down = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e: PointerEvent): void => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    if (pointers.size === 2) {
      const spread = (): number => {
        const [a, b] = [...pointers.values()];
        return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
      };
      const before = spread();
      p.x = e.clientX;
      p.y = e.clientY;
      const after = spread();
      if (before > 0 && after > 0) pinch += Math.log(before / after) / Math.log(1.12);
      return;
    }
    drag.x += e.clientX - p.x;
    drag.y += e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
  };
  const up = (e: PointerEvent): void => void pointers.delete(e.pointerId);
  canvas.addEventListener('pointerdown', down);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);

  let capturing = false;
  const pose = createPose();
  const hidden: THREE.Object3D[] = [];
  const project = new THREE.Vector3();

  function capture(): void {
    const w = canvas.width,
      h = canvas.height;
    const shot = document.createElement('canvas');
    shot.width = w;
    shot.height = h;
    const ctx = shot.getContext('2d');
    if (!ctx) return fail();
    ctx.drawImage(canvas, 0, 0); // straight after drawing: the canvas still holds this frame
    if (state.frame) drawFrame(ctx, w, h, caption());
    const name = shotName(host.place, host.day(), new Date());
    shot.toBlob((blob) => {
      if (!blob) return fail();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      state.saved = name;
      state.failed = false;
      publish();
    }, 'image/png');
  }
  function fail(): void {
    state.failed = true;
    publish();
  }

  function render(): void {
    const r = view.renderer;
    r.getDrawingBufferSize(size);
    const key = `${size.x}x${size.y}`;
    if (key !== sizeKey) {
      sizeKey = key;
      pipeline.setSize(canvas.clientWidth, canvas.clientHeight);
    }
    // Characters out of the shot; Rook in his pose (over the pose his animation just set).
    if (state.hide) {
      for (const o of view.scene.children) {
        if (o.userData.character) hide(o);
        else for (const c of o.children) if (c.userData.character) hide(c);
      }
    } else if (state.pose !== 'game') posePlayer();
    const band = sharpBand();
    setTiltShift(blurX, 'x', size.x, size.y, state.dof, band);
    setTiltShift(blurY, 'y', size.x, size.y, state.dof, band);
    setGrade(grade, GRADES[state.look], size.x, size.y);
    grade.enabled = state.look !== 'none';
    pipeline.render();
    if (capturing) {
      capturing = false;
      capture();
    }
    for (const o of hidden) o.visible = true;
    hidden.length = 0;
    drawOverlay();
  }
  /** Where the sharp band sits on screen (0 = bottom): at Rook's height, or the free camera's focus. */
  function sharpBand(): number {
    const at = state.free ? null : host.rook();
    if (at) project.set(at.x, at.y + 0.9, at.z);
    else project.set(focus.x, host.standAt(focus.x, focus.z) + 0.9, focus.z);
    project.project(rig.camera);
    return THREE.MathUtils.clamp((project.y + 1) / 2, 0.05, 0.95);
  }
  function hide(o: THREE.Object3D): void {
    if (!o.visible) return;
    o.visible = false;
    hidden.push(o);
  }
  function posePlayer(): void {
    const def = POSES.find((p) => p.id === state.pose);
    const clip = def && CLIPS.find((c) => c.id === def.clip);
    if (!def || !clip) return;
    for (const o of view.scene.children) {
      const anim = o.userData.character === 'rook' ? (o.userData.anim as RookAnim | undefined) : undefined;
      if (anim) applyPose(anim.rig, anim.rest, sampleClip(clip, def.at, pose));
    }
  }
  function drawOverlay(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(overlay.clientWidth * dpr),
      h = Math.round(overlay.clientHeight * dpr);
    const key = `${state.frame}|${w}x${h}|${caption()}`;
    if (key === overlayKey) return;
    overlayKey = key;
    overlay.width = w;
    overlay.height = h;
    const ctx = overlay.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    if (state.frame) drawFrame(ctx, w, h, caption());
  }

  view.override = render;
  view.lighting.hold = state.hour;
  const actionsBefore = hud.actions.photo;
  hud.actions.photo = {
    open: actionsBefore.open,
    set: (c: PhotoChange) => {
      if (c.free === true && !state.free) Object.assign(focus, { x: rig.focusPoint.x, z: rig.focusPoint.z });
      Object.assign(state, c);
      if (c.hour !== undefined) {
        view.lighting.hold = c.hour;
        view.lighting.setHour(view.lighting.hour);
      }
      publish();
    },
    capture: () => void (capturing = true),
    close: () => host.close(),
  };
  view.lighting.setHour(view.lighting.hour);
  publish();

  return {
    focus,
    frame(dt) {
      if (input.wasPressed('photo') || input.wasPressed('pause')) return host.close();
      if (input.wasPressed('scout')) hud.actions.photo.set({ grid: !state.grid });
      if (input.wasPressed('capture')) capturing = true;
      const paused = host.paused();
      if (paused !== state.paused) {
        state.paused = paused;
        publish();
      }
      // Turning: Q/R held, right-drag; zooming: the wheel, +/−, a pinch.
      yaw += (Number(input.isHeld('turnRight')) - Number(input.isHeld('turnLeft'))) * PHOTO.turn * dt + input.turnRadians();
      const steps = input.zoomSteps() + pinch;
      pinch = 0;
      if (steps) {
        state.zoom = distanceToZoom(zoomToDistance(state.zoom) * Math.pow(1.12, steps));
        publish();
      }
      const distance = zoomToDistance(state.zoom);
      const at = host.rook();
      const anchor = at ? { x: at.x, z: at.z } : null;
      if (state.free) {
        // WASD and a drag move the camera; a drag moves the world with the finger.
        const perPx = (2 * distance * Math.tan(THREE.MathUtils.degToRad(rig.settings.fov / 2))) / Math.max(1, canvas.clientHeight);
        const keys = input.moveAxis();
        let next = panFocus(focus, keys, yaw, PHOTO.speed * dt * (distance / 16.5), anchor);
        next = panFocus(next, { x: -drag.x, y: drag.y }, yaw, perPx, anchor);
        Object.assign(focus, next);
      } else {
        yaw += drag.x * 0.008;
        if (drag.y) {
          state.tilt = Math.min(1, Math.max(0, state.tilt + drag.y * 0.004));
          publish();
        }
        if (at) Object.assign(focus, anchor);
      }
      drag = { x: 0, y: 0 };
      rig.settings.pitch = tiltToPitch(state.tilt);
      rig.settings.yaw = yaw;
      rig.distance = distance;
      const y = state.free || !at ? host.standAt(focus.x, focus.z) : at.y;
      rig.snapTo(focus.x, focus.z, y + 0.6);
    },
    debug: () => `${state.look}|${state.free ? 'free' : 'rook'}|${state.hide ? 'hidden' : 'shown'}|${state.pose}|${state.saved || '-'}`,
    dispose() {
      view.override = null;
      view.lighting.hold = null;
      host.restoreLight();
      Object.assign(rig.settings, { pitch: saved.pitch, yaw: saved.yaw });
      rig.distance = saved.distance;
      canvas.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      overlay.remove();
      pipeline.dispose();
      hud.actions.photo = actionsBefore;
      hud.photo.value = null;
    },
  };
}
