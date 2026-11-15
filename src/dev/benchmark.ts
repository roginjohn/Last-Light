import type { GameStats } from '../app/game';
import { PERF_BUDGETS } from '../render/quality';

export interface BenchmarkEnv {
  stats(): Readonly<GameStats>;
  gpu: string;
  build: string;
}

const WARMUP_MS = 3000;
const MEASURE_MS = 15000;

/** Frame-time summary: average fps, median frame time and the "1% low" (fps at the 99th-percentile frame time). */
export function summarizeFrames(frameMs: readonly number[]): { avgFps: number; medianMs: number; low1Fps: number } {
  if (frameMs.length === 0) return { avgFps: 0, medianMs: 0, low1Fps: 0 };
  const sorted = [...frameMs].sort((a, b) => a - b);
  const total = frameMs.reduce((a, b) => a + b, 0);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
  return { avgFps: (1000 * frameMs.length) / total, medianMs: at(0.5), low1Fps: 1000 / at(0.99) };
}

/**
 * Device benchmark for the gates (`?bench=1`, BUILD_PLAN.md §7.4): runs the 300-zombie scene,
 * measures real frame times after a warm-up, and shows a result to copy into PROGRESS.md.
 * CI can't measure fps (software GPU), so this is how the per-tier fps targets get checked.
 */
export function startBenchmark(env: BenchmarkEnv): void {
  const panel = document.createElement('div');
  panel.id = 'benchmark';
  panel.style.cssText =
    'position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:20;background:rgba(18,20,22,.88);color:#e9e4da;' +
    'font:13px/1.45 ui-monospace,Menlo,Consolas,monospace;padding:12px 16px;border-radius:10px;min-width:300px;max-width:92vw';
  document.body.appendChild(panel);

  const frames: number[] = [];
  const start = performance.now();
  let last = start;
  const tick = (now: number): void => {
    const elapsed = now - start;
    if (elapsed > WARMUP_MS) frames.push(now - last);
    last = now;
    if (elapsed < WARMUP_MS + MEASURE_MS) {
      const left = Math.ceil((WARMUP_MS + MEASURE_MS - elapsed) / 1000);
      panel.textContent =
        elapsed < WARMUP_MS ? `Benchmark: warming up… ${left} s` : `Benchmark: measuring… ${left} s (keep this tab in front)`;
      requestAnimationFrame(tick);
    } else finish();
  };
  requestAnimationFrame(tick);

  function finish(): void {
    const s = env.stats();
    const r = summarizeFrames(frames);
    const target = PERF_BUDGETS[s.tier].targetFps;
    const verdict = r.avgFps >= target * 0.95 ? 'meets' : 'below';
    const text = [
      `Last Light benchmark · ${env.build}`,
      `tier ${s.tier} · target ${target} fps → ${verdict} target`,
      `avg ${r.avgFps.toFixed(1)} fps · 1% low ${r.low1Fps.toFixed(1)} fps · median ${r.medianMs.toFixed(1)} ms`,
      `scene: ${s.visuals.instances} zombies (${s.visuals.instancesVisible} drawn) · ${s.drawCalls} draws · ${s.triangles} triangles · sim ${s.simMsPerTick.toFixed(2)} ms/tick`,
      // With dynamic resolution the fps alone doesn't tell: the size it was held at matters as much.
      `render scale ${String(s.debug['render.scale'] ?? 1)} · pace cap ${String(s.debug['render.cap'] ?? 0)} ms · tiles built on the main thread ${String(s.debug['world.inline'] ?? 0)}`,
      `screen ${innerWidth}×${innerHeight} @${devicePixelRatio}x · ${navigator.hardwareConcurrency || '?'} cores`,
      `gpu ${env.gpu || 'unknown'}`,
      `ua ${navigator.userAgent}`,
    ].join('\n');
    panel.textContent = '';
    const out = document.createElement('textarea');
    out.readOnly = true;
    out.value = text;
    out.rows = 9;
    out.style.cssText = 'width:min(640px,86vw);background:#111;color:#e9e4da;border:0;font:inherit;padding:8px;border-radius:6px';
    const copy = document.createElement('button');
    copy.textContent = 'Copy result';
    copy.style.cssText =
      'margin-top:8px;padding:6px 12px;border-radius:6px;border:0;background:#e07a2a;color:#111;font:inherit;cursor:pointer';
    copy.onclick = () => {
      out.select();
      void navigator.clipboard?.writeText(text).then(
        () => (copy.textContent = 'Copied'),
        () => (copy.textContent = 'Select the text and copy it'),
      );
    };
    panel.append(out, document.createElement('br'), copy);
    panel.dataset.done = 'true';
    (window as Window & { __benchmark?: string }).__benchmark = text;
  }
}
