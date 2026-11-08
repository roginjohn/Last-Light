import { Game } from './app/game';
import { buildInfo, formatBuildLabel } from './core/buildInfo';
import { FEATURES } from './features';
import { evaluateCapabilities, probeBrowser } from './platform/capabilities';
import { probeDevice } from './platform/device';
import { isLightPreset } from './render/lighting';
import { resolveTier } from './render/quality';

const CURRENT_BATCH = 'B03';

/**
 * Entry point. URL options (handy for testing):
 *   ?debug=1                    debug overlay (F3 toggles, F4 shakes the camera)
 *   ?quality=low|medium|high    force a quality tier (default: auto-detect)
 *   ?light=day|golden|dusk|night|overcast   lighting preset (default: golden)
 *   ?seed=123                   fixed world seed
 *   ?flags=-sandbox             turn feature flags on/off
 *   ?lookdev=1                  the mockup-16 visual-target scene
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
  const tier = resolveTier(params.get('quality'), probeDevice());
  const lightParam = params.get('light');
  const light = isLightPreset(lightParam) ? lightParam : 'golden';

  if (params.has('lookdev')) {
    void import('./dev/lookdev').then((m) => m.startLookdev(canvas, tier, light));
    return;
  }

  const seed = params.get('seed') ?? String(Math.floor(Math.random() * 1e9));
  const game = new Game(canvas, FEATURES, { seed, tier, light, flagOverrides: params.get('flags') });
  game.start();

  if (import.meta.env.DEV || params.has('debug')) {
    void import('./dev/debugOverlay').then((m) =>
      m.attachDebugOverlay({ stats: () => game.getStats(), shake: (a) => game.addCameraTrauma(a) }),
    );
  }
  document.body.dataset.ready = 'true';
}

boot();
