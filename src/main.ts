import { Game } from './app/game';
import { loadSettings } from './core/settings';
import { buildInfo, formatBuildLabel } from './core/buildInfo';
import { CONTENT } from './content';
import { FEATURES } from './features';
import { evaluateCapabilities, probeBrowser } from './platform/capabilities';
import { probeDevice } from './platform/device';
import { isLightPreset } from './render/lighting';
import { resolveTier } from './render/quality';

const CURRENT_BATCH = 'B10';

/**
 * Entry point. URL options (handy for testing):
 *   ?debug=1                    debug overlay (F3 toggles, F4 shakes the camera)
 *   ?quality=low|medium|high    force a quality tier (default: auto-detect)
 *   ?light=day|golden|dusk|night|overcast   lighting preset (default: golden)
 *   ?seed=123                   fixed world seed
 *   ?flags=-zombies             turn feature flags on/off
 *   ?spawns=crowd-300           content spawn groups to place (default: street-demo)
 *   ?night=first-night          play a night defending the base (B10)
 *   ?bench=1                    device benchmark on the 300-zombie scene (for the gates)
 *   ?lookdev=1 | ?lookdev=crowd the visual-target scenes (static)
 *   ?animdev=1                  animation viewer: every clip with blends (← → step, Space pause)
 */
function boot(): void {
  const params = new URLSearchParams(location.search);
  const label = document.getElementById('build');
  if (label) label.textContent = formatBuildLabel(buildInfo, CURRENT_BATCH);

  const caps = evaluateCapabilities(probeBrowser());
  if (!caps.ok) {
    const box = document.getElementById('unsupported');
    if (box) {
      box.textContent = caps.reason;
      box.style.display = 'grid';
    }
    return;
  }
  const canvas = document.getElementById('game');
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Missing #game canvas');
  const device = probeDevice();
  const tier = resolveTier(params.get('quality'), device);
  const lightParam = params.get('light');
  const light = isLightPreset(lightParam) ? lightParam : 'golden';

  if (params.has('animdev')) {
    void import('./dev/animViewer').then((m) => m.startAnimViewer(canvas, tier, light));
    return;
  }
  if (params.has('lookdev')) {
    void import('./dev/lookdev').then((m) => m.startLookdev(canvas, tier, light, params.get('lookdev') ?? '1'));
    return;
  }

  const seed = params.get('seed') ?? String(Math.floor(Math.random() * 1e9));
  const bench = params.has('bench');
  const spawnGroups = readSpawnGroups(params.get('spawns') ?? (bench ? 'crowd-300' : null));
  const game = new Game(canvas, FEATURES, {
    seed,
    tier,
    light,
    flagOverrides: params.get('flags'),
    settings: loadSettings(safeStorage(), params),
    night: readNight(params.get('night')),
    ...(spawnGroups.length ? { spawnGroups } : {}),
  });
  game.start();

  if (bench) {
    void import('./dev/benchmark').then((m) =>
      m.startBenchmark({ stats: () => game.getStats(), gpu: device.gpu, build: formatBuildLabel(buildInfo, CURRENT_BATCH) }),
    );
  }

  if (import.meta.env.DEV || params.has('debug')) {
    void import('./dev/debugOverlay').then((m) =>
      m.attachDebugOverlay({ stats: () => game.getStats(), shake: (a) => game.addCameraTrauma(a) }),
    );
  }
  document.body.dataset.ready = 'true';
}

/** localStorage, or null where it's blocked (private modes, sandboxed frames). */
function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Spawn groups from `?spawns=a,b`; unknown ids are skipped with a warning. */
function readSpawnGroups(list: string | null): string[] {
  const ids = list?.split(',').filter(Boolean) ?? [];
  const known = ids.filter((id) => CONTENT.spawns.has(id));
  for (const id of ids) if (!known.includes(id)) console.warn(`Unknown spawn group "${id}" ignored`);
  return known;
}

function readNight(id: string | null): string | null {
  if (!id) return null;
  if (CONTENT.nights.has(id)) return id;
  console.warn(`Unknown night "${id}" ignored`);
  return null;
}

boot();
