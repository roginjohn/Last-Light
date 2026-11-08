import { buildInfo, formatBuildLabel } from './core/buildInfo';
import { evaluateCapabilities, probeBrowser } from './platform/capabilities';
import { startHelloScene } from './render/helloScene';

const CURRENT_BATCH = 'B01';

function boot(): void {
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
  startHelloScene(canvas);
  document.body.dataset.ready = 'true';
}

boot();
