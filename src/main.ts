import type { TimeStart } from './app/featureModule';
import * as v from 'valibot';
import { getClock } from './sim/time';
import { NEXT_RUN, RunSchema, type RunSettings } from './sim/run';
import { Game, type GameOptions } from './app/game';
import { loadSettings, saveSettings } from './core/settings';
import { buildInfo, formatBuildLabel } from './core/buildInfo';
import { CURRENT_BATCH } from './core/batch';
import { applyMap, CONTENT, loadMaps, playableMaps } from './content';
import { chooseMap, slotOf } from './app/mapChoice';
import { FEATURES } from './features';
import { withPageGates } from './features/tutorial';
import { evaluateCapabilities, probeBrowser } from './platform/capabilities';
import { probeDevice } from './platform/device';
import { setupOffline, watchForUpdate } from './platform/offline/register';
import { isLightPreset, type LightPresetName } from './render/lighting';
import { resolveTier, type QualityTier } from './render/quality';

/**
 * Entry point. URL options (handy for testing):
 *   ?debug=1                    debug overlay (F3 toggles, F4 shakes the camera)
 *   ?quality=low|medium|high    force a quality tier (default: auto-detect)
 *   ?light=day|golden|dusk|night|overcast   lighting preset (default: golden)
 *   ?seed=123                   fixed world seed
 *   ?flags=-zombies             turn feature flags on/off
 *   ?map=harbor                 play this map (B52; default: the one New game last chose)
 *   ?spawns=crowd-300           content spawn groups to place (default: street-demo)
 *   ?night=first-night          jump to 15 s before nightfall at the base (B10)
 *   ?time=day|dusk|night|dawn   start the day/night clock in a phase (B12)
 *   (with ?spawns= there's no clock: a sandbox with fixed lighting, ?light= picks it)
 *   ?bench=1                    device benchmark on the 300-zombie scene (for the gates)
 *   ?lookdev=1 | ?lookdev=crowd the visual-target scenes (static)
 *   ?animdev=1                  animation viewer: every clip with blends (← → step, Space pause)
 *   ?editor=1                   the dev map editor (B31): paint kits, place kit props, export the map
 *   ?intro=1                    play the intro (B65; with ?flags=opening on a test page)
 *   ?tune=1                     the tuning panel (B57): can tonight's walls hold; 100 seeded campaigns on live knobs
 */
async function boot(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const label = document.getElementById('build');
  if (label) label.textContent = formatBuildLabel(buildInfo, CURRENT_BATCH);

  const caps = evaluateCapabilities(probeBrowser());
  if (!caps.ok) return showUnsupported(caps.reason);
  // The map (B31), the prop builders that measure its colliders (B33) and the touch controls (B36) load
  // beside the startup bundle.
  const [, { worldColliders }, { TouchControls }] = await Promise.all([
    loadMaps(),
    import('./render/world/tileBuilder'),
    import('./platform/touch'),
  ]);
  // The map (B52): its own balance goes in before anything is built.
  const maps = playableMaps();
  const map = chooseMap(params, safeStorage(), maps);
  applyMap(map);
  const canvas = document.getElementById('game');
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Missing #game canvas');
  const device = probeDevice();
  const settings = loadSettings(safeStorage(), params);
  const tier = resolveTier(params.get('quality') ?? (settings.graphics === 'auto' ? null : settings.graphics), device);
  const lightParam = params.get('light');
  const light = isLightPreset(lightParam) ? lightParam : 'golden';

  if (startDevScene(params, canvas, tier, light)) return;

  const bench = params.has('bench');
  const run = nextRun(safeStorage());
  const game = new Game(canvas, FEATURES, {
    ...worldOptions(params, bench),
    tier,
    device,
    light,
    flagOverrides: withPageGates(params, map), // the tutorial (B59) only in a real Pinewood game; the opening (B65) not on test pages
    settings,
    saveSettings: (s) => saveSettings(safeStorage(), s),
    colliders: worldColliders,
    touch: TouchControls,
    run,
  });
  // Saves (B21): the normal game continues its save; test and scenario pages (?night=, ?time=, ?day=, ?spawns=…) never touch it.
  const persistent = game.night !== null && !['night', 'time', 'day', 'spawns', 'bench'].some((k) => params.has(k));
  let saves: { updateReady(): void } | null = null;
  let continued = false;
  if (persistent && game.night) {
    const { GameSaves } = await import('./app/saves');
    const store = await GameSaves.open(game.sim, CONTENT, game.night, game.sim.seed, game.ui.hud, {
      id: map,
      all: maps.map((id) => ({ id, name: CONTENT.maps.get(id).name ?? id, blurb: CONTENT.maps.get(id).blurb ?? '' })),
      slot: (m) => slotOf(m, maps[0] ?? m),
      storage: safeStorage(),
    });
    continued = await store.load();
    store.start();
    saves = store;
  }
  // The opening (B65): the title over a dusk scene, or the intro on a new game; its own chunk, before the first frame.
  if (game.flags.isEnabled('opening') && game.night) {
    const { startOpening } = await import('./app/opening');
    startOpening(game, { continued, fresh: run !== undefined || params.has('intro'), intro: map === 'pinewood' });
  }
  game.start();

  if (bench) {
    void import('./dev/benchmark').then((m) =>
      m.startBenchmark({ stats: () => game.getStats(), gpu: device.gpu, build: formatBuildLabel(buildInfo, CURRENT_BATCH) }),
    );
  }

  if (import.meta.env.DEV || params.has('debug')) {
    void import('./dev/debugOverlay').then((m) =>
      m.attachDebugOverlay({
        stats: () => game.getStats(),
        shake: (a) => game.addCameraTrauma(a),
        teleport: (x, z) => game.teleport(x, z),
        renderScale: (scale) => game.setRenderScale(scale),
        clearWave: () => game.sim.commands.push('night/clearWave', {}),
        skipTo: (phase) => getClock(game.sim)?.jumpTo(phase, 2),
        holdLight: (hour, weather) => game.holdLight(hour, weather),
        giveXp: (amount) => game.sim.commands.push('progress/debugXp', { amount }),
        place: (structure, x, z, rot = 0) => game.sim.commands.push('build/debugPlace', { structure, x, z, rot }),
        scoutJoin: () => game.sim.commands.push('scout/debugJoin', {}),
        radioDrop: (x, z) => game.sim.commands.push('radio/debugDrop', { x, z }),
        fishKit: () => game.sim.commands.push('fishing/debugKit', {}),
        fishHook: () => game.sim.commands.push('fishing/debugHook', {}),
        farmKit: () => game.sim.commands.push('farming/debugKit', {}),
        farmGrow: (days) => game.sim.commands.push('farming/debugGrow', { days }),
        garageKit: () => game.sim.commands.push('garage/debugKit', {}),
        vehicleReady: (kind) => game.sim.commands.push('vehicle/debugReady', { vehicle: kind }),
        claimOutpost: (id) => game.sim.commands.push('outpost/debugClaim', { id }),
        travel: (to) => game.sim.commands.push('outpost/travel', { to }),
        repairMast: (id) => game.sim.commands.push('campaign/debugMast', { id }),
        traderVisit: () => game.sim.commands.push('trader/debugVisit', {}),
        ignite: (wall) => game.sim.commands.push('hazards/debugIgnite', { wall }),
        strike: () => game.sim.commands.push('hazards/debugStrike', {}),
        spawnZombie: (zombie, dx, dz) => game.sim.commands.push('roster/debugSpawn', { zombie, dx, dz }),
        gridFix: (id = 'all') => game.sim.commands.push('grid/debugFix', { id }),
        tidePlace: (x, z, size = 140, goal = 'home') => game.sim.commands.push('tides/debugPlace', { x, z, size, goal }),
        tideKit: () => game.sim.commands.push('tides/debugKit', {}),
        siteGo: (site, point) => game.sim.commands.push('sites/debugGo', point ? { site, point } : { site }),
        give: (item, count = 1, key) => {
          game.sim.commands.push('inventory/op', { kind: 'debugGive', item, count });
          if (key) game.sim.commands.push('inventory/op', { kind: 'bind', key, item });
        },
        arsenalKit: (weapon, ammo = 20) => game.sim.commands.push('arsenal/debugKit', { weapon, ammo }),
        shipyardStage: () => game.sim.commands.push('shipyard/debugStage', {}),
        levelUp: () => game.sim.commands.push('levels/debugRaise', {}),
        survivorJoin: (role) => game.sim.commands.push('survivors/debugJoin', { role: role as never }),
        journalFind: (set) => game.sim.commands.push('journal/debugFind', { set }),
        saveCheck: (raw) => import('./dev/saveCheck').then((m) => m.saveCheck(game.sim, game.night ?? '', raw)),
        drawBreakdown: () => import('./dev/drawBreakdown').then((m) => m.drawBreakdown(game.scene, () => game.getStats().frame)),
      }),
    );
  }
  tunePanel(params, game);
  // The tiles around Rook come from the tile worker (B22): show the world whole, not tile by tile.
  await Promise.race([game.worldReady(), new Promise((r) => setTimeout(r, 15_000))]);
  document.body.dataset.ready = 'true';
  // Offline-ready (B55): the worker caches the build once the game is up, not during startup.
  const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : undefined;
  setupOffline(sw, params, import.meta.env.PROD)
    .then((r) => {
      if (r === 'registered' && sw) watchForUpdate(sw, () => saves?.updateReady());
    })
    .catch(() => undefined);
}

/** The tuning panel (B57) behind `?tune=1`: a dev chunk, loaded only then. */
function tunePanel(params: URLSearchParams, game: Game): void {
  if (params.has('tune'))
    void import('./dev/tunePanel').then((m) => m.attachTunePanel({ content: CONTENT, sim: game.sim, night: game.night }));
}

/** localStorage, or null where it's blocked (private modes, sandboxed frames). */
/** The run New game chose (B39), once: read and cleared. Campaign when there's none. */
function nextRun(storage: Storage | null): RunSettings | undefined {
  const raw = storage?.getItem(NEXT_RUN);
  if (!raw) return undefined;
  storage?.removeItem(NEXT_RUN);
  try {
    const r = v.safeParse(RunSchema, JSON.parse(raw));
    return r.success ? r.output : undefined;
  } catch {
    return undefined;
  }
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** The dev scenes (`?animdev`, `?lookdev`, `?editor`) instead of the game. Returns whether one started. */
function startDevScene(params: URLSearchParams, canvas: HTMLCanvasElement, tier: QualityTier, light: LightPresetName): boolean {
  if (params.has('animdev')) {
    void import('./dev/animViewer').then((m) => m.startAnimViewer(canvas, tier, light));
    return true;
  }
  if (params.has('editor')) {
    void import('./dev/mapEditor').then((m) => m.startMapEditor());
    return true;
  }
  if (params.has('lookdev')) {
    void import('./dev/lookdev').then((m) => m.startLookdev(canvas, tier, light, params.get('lookdev') ?? '1'));
    return true;
  }
  return false;
}

function showUnsupported(reason: string): void {
  const box = document.getElementById('unsupported');
  if (!box) return;
  box.textContent = reason;
  box.style.display = 'grid';
}

/** Spawn groups from `?spawns=a,b`; unknown ids are skipped with a warning. */
function readSpawnGroups(list: string | null): string[] {
  const ids = list?.split(',').filter(Boolean) ?? [];
  const known = ids.filter((id) => CONTENT.spawns.has(id));
  for (const id of ids) if (!known.includes(id)) console.warn(`Unknown spawn group "${id}" ignored`);
  return known;
}

/** What world to start: seed, spawn groups, the night and the clock (sandbox when `?spawns=` or `?bench`). */
function worldOptions(params: URLSearchParams, bench: boolean): Pick<GameOptions, 'seed' | 'night' | 'time' | 'spawnGroups'> {
  const spawnGroups = readSpawnGroups(params.get('spawns') ?? (bench ? 'crowd-300' : null));
  const night = readNight(params.get('night'));
  return {
    seed: params.get('seed') ?? String(Math.floor(Math.random() * 1e9)),
    night,
    time: readTime(params.get('time'), night !== null, params.has('spawns') || bench, params.get('day')),
    ...(spawnGroups.length ? { spawnGroups } : {}),
  };
}

/**
 * Where the day/night clock starts: `?time=day|dusk|night|dawn` and `?day=7` (B19: which night
 * comes); a `?night=` playtest starts 15 s before nightfall; the sandbox (`?spawns=`, the benchmark)
 * has no clock and keeps fixed lighting.
 */
function readTime(param: string | null, night: boolean, sandbox: boolean, dayParam: string | null): TimeStart | null {
  const n = Number(dayParam);
  const day = dayParam && Number.isInteger(n) && n >= 1 && n <= 999 ? { day: n } : {};
  if (param === 'day' || param === 'dusk' || param === 'night' || param === 'dawn') return { phase: param, ...day };
  if (night) return { phase: 'dusk', left: 15, ...day };
  return sandbox ? null : { phase: 'day', ...day };
}

function readNight(id: string | null): string | null {
  if (!id) return null;
  if (CONTENT.nights.has(id)) return id;
  console.warn(`Unknown night "${id}" ignored`);
  return null;
}

void boot();
