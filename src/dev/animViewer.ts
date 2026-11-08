import * as THREE from 'three';
import { attachItem, BuildKit, character, crowbar } from '../assets';
import { ROOK_ACTIONS, ROOK_LOCOMOTION } from '../assets/clips/rook';
import { ZOMBIE_ACTIONS, ZOMBIE_LOCOMOTION } from '../assets/clips/zombie';
import { Animator } from '../render/anim/animator';
import { applyPose, captureRest } from '../render/anim/pose';
import type { LightPresetName } from '../render/lighting';
import { QUALITY_PRESETS, type QualityTier } from '../render/quality';
import { createRenderer } from '../render/renderer';
import { buildStreet } from '../render/scenes/street';
import { bakeStatic } from '../render/staticBatch';
import { WorldView } from '../render/worldView';

/** One entry in the viewer's playlist: a label, how long to show it, and what to tell each animator. */
interface Step {
  label: string;
  seconds: number;
  rook(a: Animator): void;
  zombie(a: Animator): void;
}

const loco =
  (speed: number, crouch = false) =>
  (a: Animator) =>
    a.setLocomotion(speed, crouch);
const act = (id: string) => (a: Animator) => (a.setLocomotion(0, false), a.play(id));
const idle = loco(0);

/** Every clip, in an order that also exercises the blends between them. */
const PLAYLIST: Step[] = [
  { label: 'idle · zombie idle', seconds: 2, rook: idle, zombie: idle },
  { label: 'walk · shamble', seconds: 2.5, rook: loco(3.8), zombie: loco(0.8) },
  { label: 'run (sprint) · lurch', seconds: 2.5, rook: loco(6.2), zombie: loco(3.5) },
  { label: 'crouch idle', seconds: 2, rook: loco(0, true), zombie: idle },
  { label: 'crouch walk', seconds: 2.5, rook: loco(1.8, true), zombie: loco(0.8) },
  ...ROOK_ACTIONS.map((c, i) => {
    const z = ZOMBIE_ACTIONS[i % ZOMBIE_ACTIONS.length] ?? c;
    return { label: `${c.id} · ${z.id}`, seconds: Math.max(2, c.duration + 1, z.duration + 1), rook: act(c.id), zombie: act(z.id) };
  }),
];

interface AnimViewerState {
  step: number;
  label: string;
  /** Every label shown so far (the e2e test checks the whole playlist plays). */
  seen: string[];
  /** False if any pose value was ever NaN or infinite. */
  finite: boolean;
  total: number;
}

/**
 * Animation viewer (`?animdev=1`, B07): Rook and a walker on the street, cycling through every clip
 * with crossfades. ←/→ step, Space pauses. State is exposed as `window.__animdev` for tests.
 */
export function startAnimViewer(canvas: HTMLCanvasElement, tier: QualityTier, light: LightPresetName): void {
  const preset = QUALITY_PRESETS[tier];
  const renderer = createRenderer(canvas, preset);
  const view = new WorldView(renderer, preset, light, { fov: 38, pitch: 30 }, 7);
  view.scene.add(bakeStatic(buildStreet(new BuildKit('pinewood-street'), preset.grassDensity)));
  const k = new BuildKit('animdev');
  const rook = character(k, 'rook', { phase: 0, stride: 0, weapon: false });
  attachItem(rook, 'weaponHand', crowbar(k));
  rook.root.position.set(-0.9, 0, 0);
  rook.root.rotation.y = 0.5;
  const zombie = character(k, 'walker', { phase: 0, stride: 0 });
  zombie.root.position.set(1.1, 0, 0);
  zombie.root.rotation.y = -0.5;
  view.scene.add(rook.root, zombie.root);
  const rookAnim = new Animator(ROOK_LOCOMOTION, ROOK_ACTIONS),
    zombieAnim = new Animator(ZOMBIE_LOCOMOTION, ZOMBIE_ACTIONS);
  const rigs = [
    { rig: rook, rest: captureRest(rook), anim: rookAnim },
    { rig: zombie, rest: captureRest(zombie), anim: zombieAnim },
  ];
  view.rig.snapTo(0, 0, 0.9);
  view.resize(canvas.clientWidth, canvas.clientHeight);

  const label = document.createElement('div');
  label.id = 'animdev';
  label.style.cssText =
    'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:10;padding:8px 14px;border-radius:8px;' +
    'background:rgba(18,20,22,.85);color:#e9e4da;font:14px/1.4 ui-monospace,Menlo,Consolas,monospace';
  document.body.appendChild(label);

  const state: AnimViewerState = { step: -1, label: '', seen: [], finite: true, total: PLAYLIST.length };
  (window as Window & { __animdev?: AnimViewerState }).__animdev = state;
  let elapsed = 0,
    paused = false;
  const go = (i: number): void => {
    state.step = ((i % PLAYLIST.length) + PLAYLIST.length) % PLAYLIST.length;
    const s = PLAYLIST[state.step];
    if (!s) return;
    rookAnim.stop(0.15);
    zombieAnim.stop(0.15);
    s.rook(rookAnim);
    s.zombie(zombieAnim);
    state.label = s.label;
    if (!state.seen.includes(s.label)) state.seen.push(s.label);
    label.textContent = `${state.step + 1}/${PLAYLIST.length}  ${s.label}   (← → step · Space pause)`;
    elapsed = 0;
  };
  window.addEventListener('keydown', (e) => {
    if (e.code === 'ArrowRight') go(state.step + 1);
    if (e.code === 'ArrowLeft') go(state.step - 1);
    if (e.code === 'Space') paused = !paused;
  });
  go(0);

  const timer = new THREE.Timer();
  timer.connect(document);
  renderer.setAnimationLoop(() => {
    timer.update();
    const dt = Math.min(0.1, timer.getDelta());
    if (!paused) {
      elapsed += dt;
      if (elapsed > (PLAYLIST[state.step]?.seconds ?? 2)) go(state.step + 1);
      for (const r of rigs) {
        const pose = r.anim.update(dt);
        if (!pose.every(Number.isFinite)) state.finite = false;
        applyPose(r.rig, r.rest, pose);
      }
    }
    view.render();
  });
  window.addEventListener('resize', () => view.resize(canvas.clientWidth, canvas.clientHeight));
  document.body.dataset.ready = 'true';
}
