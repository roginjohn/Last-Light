import type { FeatureModule } from './app/featureModule';
import { createProbeVisual } from './render/features/sandbox';
import { PROBE_VISUAL, registerSandbox } from './sim/sandbox';

/**
 * Every feature module in the game, in install order (BUILD_PLAN.md §3.4).
 * Each id is also its feature flag; override from the URL with `?flags=-sandbox`.
 */
export const FEATURES: readonly FeatureModule[] = [
  {
    id: 'sandbox',
    description: 'B02 test probe: wanders, or moves with WASD/arrows. Replaced by Rook in B06.',
    defaultEnabled: true,
    install({ sim, bridge, setCameraFocus }) {
      setCameraFocus(registerSandbox(sim));
      bridge.register(PROBE_VISUAL, createProbeVisual);
    },
    onInput(input, sim) {
      sim.commands.push('sandbox/move', input.move);
    },
  },
];
