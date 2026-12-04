import type { FeatureContext } from '../app/featureModule';
import { playerOf } from '../sim/player';
import { registerZiplines } from '../sim/ziplines';
import { EN_ZIPLINES as T } from '../ui/strings/enZiplines';
import { ziplineRuns } from '../world/decks';
import { feedOf, ownPrompt } from './prompt';

/** Ziplines' body (B52): the ride, the prompt at each line's top, and the cables. */
export function installZiplines({ sim, content, scene, hud, onFrame, groundHeight, feedback, debugValue }: FeatureContext): void {
  const rook = playerOf(sim);
  if (!rook) return;
  const runs = ziplineRuns(content.maps.get(content.balance.world.map).ziplines, groundHeight);
  const lines = registerZiplines(sim, content, runs, rook);
  if (!lines) return;
  let fx: { update(): void } | null = null;
  void import('../render/features/ziplines').then((m) => (fx = m.createZiplineFx(scene, lines, rook.eid, sim)));
  const feed = feedOf(hud);
  sim.events.on('zipline/started', () => feedback(0.15, 0));
  sim.events.on('zipline/landed', () => {
    feedback(0.25, 0);
    feed(T.feed.landed);
  });
  const show = ownPrompt(hud);
  const Tr = sim.c.Transform;
  onFrame(() => {
    const x = Tr.x[rook.eid] ?? 0,
      z = Tr.z[rook.eid] ?? 0;
    const near = !lines.riding() && lines.near(x, z);
    show(near ? { key: 'E', text: T.ride, detail: 'hold', progress: lines.holding() ?? 0 } : null);
    fx?.update();
  });
  debugValue('zipline', () => {
    const r = lines.riding();
    return r ? `${r.line.id} ${r.t.toFixed(2)}` : '';
  });
}
