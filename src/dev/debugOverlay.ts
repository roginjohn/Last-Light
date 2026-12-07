import type { GameStats } from '../app/game';

export interface DebugApi {
  stats(): Readonly<GameStats>;
  /** Adds camera trauma (0..1) to test screen shake. */
  shake(amount: number): void;
  /** Puts Rook at (x, z) (tests and manual checks, B14). */
  teleport(x: number, z: number): void;
  /** Pins the render scale (0.5..1) as dynamic resolution would set it, or gives it back with null (ADR 0066 tests). */
  renderScale(scale: number | null): void;
  /** Kills the current night wave (tests and manual checks of the gap and the bell, B19). */
  clearWave(): void;
  /** Pins the picture's hour and weather grade (B66; picture only), or gives the hour back to the clock with null. */
  holdLight(hour: number | null, weather?: string): void;
  /** Jumps the clock to a phase with 2 s left (tests and manual checks of the dawn report, B20). */
  skipTo(phase: 'day' | 'dusk' | 'night' | 'dawn'): void;
  /** XP as if earned (tests and manual checks of skills, B20). */
  giveXp(amount: number): void;
  /** Puts a base piece down free (B23 tests and screenshots). */
  place(structure: string, x: number, z: number, rot?: 0 | 1): void;
  /** Scout joins Rook now, beside him (B24 tests). */
  scoutJoin(): void;
  /** A supply crate comes down at (x, z) now (B25 tests). */
  radioDrop(x: number, z: number): void;
  /** A rod and five worms into the backpack (B27 tests). */
  fishKit(): void;
  /** Hooks a bite on the next tick (B27 tests: the bite window is short on a slow runner). */
  fishHook(): void;
  /** A watering can and seeds of every crop into the backpack (B28 tests). */
  farmKit(): void;
  /** Every planted bed grows this many in-game days at once, watered (B28 tests). */
  farmGrow(days: number): void;
  /** That base piece catches fire (B44 tests). */
  ignite(wall: number): void;
  /** Lightning strikes now, storm or not (B44 tests). */
  strike(): void;
  /** A zombie of that type `dx`, `dz` metres from Rook, facing him (B45 tests). */
  spawnZombie(zombie: string, dx: number, dz: number): void;
  /** Repairs a grid substation or line for nothing ('all': everything) (B46). */
  gridFix(id?: string): void;
  /** Puts the first horde tide at (x, z), spotted, heading home or anywhere (B47). */
  tidePlace(x: number, z: number, size?: number, goal?: 'home' | 'wander'): void;
  tideKit(): void;
  /** B48: Rook beside a signature site's point, or outside its front door. */
  siteGo(site: string, point?: string): void;
  /** B63: `count` of an item into the backpack, bound to quickbar key `key` (1–5) when given. */
  give(item: string, count?: number, key?: number): void;
  /** B50: that ranged weapon raised in Rook's hand, `ammo` rounds and one of each throwable. */
  arsenalKit(weapon: string, ammo?: number): void;
  /** B49: the shipyard's next stage, started and done for nothing (the last launches the trawler). */
  shipyardStage(): void;
  /** B51: the base's next level, free. */
  levelUp(): void;
  /** Every vehicle part, a frame and a wrench into the stash, and the slots' tech (B34 tests). */
  garageKit(): void;
  /** A ready vehicle of that kind (best parts, full tank) beside Rook (B35 tests). */
  vehicleReady(kind: string): void;
  /** B38: claims an outpost outright. */
  claimOutpost(id: string): void;
  /** B49: fast travel (the map's Travel button) to home, an outpost or a mobile one (`vehicle-<uid>`). */
  travel(to: string): void;
  /** B39: repairs a relay mast outright. */
  repairMast(id: string): void;
  /** Mack the trader comes today (B41). */
  traderVisit(): void;
  /** A survivor of that role joins (B40). */
  survivorJoin(role: string): void;
  /** B53: the next entry of that journal set, found where Rook stands. */
  journalFind(set: string): void;
  /**
   * B58: checks a raw save (any version) against the running game, as loading it would: migrated,
   * the envelope, every slice against its part. `unchecked` lists slices no registered part reads.
   */
  saveCheck(raw: unknown): Promise<{ error: string | null; unchecked: string[] }>;
  /** B58: draw calls per frame by the named object they belong to, main and shadow passes apart (averaged over 4 frames). */
  drawBreakdown(): Promise<Record<string, number>>;
}

/**
 * Debug overlay (dev-only, BUILD_PLAN.md §4.3). Loaded on demand with `?debug=1` (or in `npm run dev`).
 * F3 toggles it; F4 shakes the camera. Shows the numbers the performance budgets are measured against.
 */
export function attachDebugOverlay(api: DebugApi): () => void {
  const el = document.createElement('pre');
  el.id = 'debug-overlay';
  Object.assign(el.style, {
    position: 'fixed',
    top: '10px',
    right: '10px',
    margin: '0',
    padding: '8px 10px',
    background: 'rgba(16, 20, 18, 0.82)',
    color: '#DADDD4',
    font: '12px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace',
    borderRadius: '10px',
    zIndex: '30',
    pointerEvents: 'none',
    whiteSpace: 'pre',
  } satisfies Partial<CSSStyleDeclaration>);
  document.body.appendChild(el);
  // Read-only hook for automated tests and manual debugging in the console.
  (window as Window & { __lastLight?: DebugApi }).__lastLight = api;

  const render = (): void => {
    const s = api.stats();
    el.textContent = [
      `fps        ${s.fps.toFixed(0)}`,
      `frame      ${s.frameMs.toFixed(2)} ms`,
      `sim/tick   ${s.simMsPerTick.toFixed(3)} ms`,
      `tick       ${s.tick}${s.paused ? '  (paused)' : ''}`,
      `draws      ${s.drawCalls}`,
      `triangles  ${s.triangles}`,
      `entities   ${s.entities}`,
      `visuals    ${s.visuals.live} live · ${s.visuals.created} built · ${s.visuals.free} pooled`,
      `instances  ${s.visuals.instancesVisible} drawn of ${s.visuals.instances}`,
      `focus      ${s.focus.x.toFixed(2)}, ${s.focus.z.toFixed(2)}`,
      `camera     ${s.camera.mode} · ${s.camera.distance.toFixed(1)} m`,
      `tier       ${s.tier}${s.postProcessing ? ' + AO' : ''} · light ${s.light}`,
      `seed       ${s.seed}`,
      `features   ${s.features.join(', ') || '—'}`,
      ...Object.entries(s.debug).map(([k, v]) => `${k.padEnd(10)} ${typeof v === 'number' ? v.toFixed(0) : String(v)}`),
      `keys       F/click swing · Shift sprint · C crouch · Space dodge · V camera · wheel zoom · F4 shake`,
    ].join('\n');
  };
  render();
  const interval = window.setInterval(render, 250);
  const onKey = (e: KeyboardEvent): void => {
    if (e.code === 'F3') el.style.display = el.style.display === 'none' ? 'block' : 'none';
    if (e.code === 'F4') api.shake(0.7);
  };
  window.addEventListener('keydown', onKey);
  return () => {
    window.clearInterval(interval);
    window.removeEventListener('keydown', onKey);
    el.remove();
  };
}
