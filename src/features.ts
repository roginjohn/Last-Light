import type { FeatureModule } from './app/featureModule';
import { createProbeVisual } from './render/features/sandbox';
import { zombieVisualFactories } from './render/features/zombies';
import { PROBE_VISUAL, registerSandbox } from './sim/sandbox';
import { registerZombies } from './sim/zombies';

/**
 * Every feature module in the game, in install order (BUILD_PLAN.md §3.4).
 * Each id is also its feature flag; override from the URL with `?flags=-sandbox`.
 */
export const FEATURES: readonly FeatureModule[] = [
  {
    id: 'sandbox',
    description: 'B02 test probe (now Rook): wanders, or moves with WASD/arrows. Replaced by the Rook controller in B06.',
    defaultEnabled: true,
    install({ sim, content, bridge, setCameraFocus }) {
      setCameraFocus(registerSandbox(sim, content.balance.sandbox));
      bridge.register(PROBE_VISUAL, createProbeVisual);
    },
    onInput(input, sim) {
      sim.commands.push('sandbox/move', input.move);
    },
  },
  {
    id: 'zombies',
    description: 'B04: zombies spawned from content (street-demo group). They shamble near home until the AI arrives in B09.',
    defaultEnabled: true,
    install({ sim, content, bridge }) {
      for (const [kind, make] of zombieVisualFactories(content)) bridge.register(kind, make);
      registerZombies(sim, content, ['street-demo']);
    },
  },
];
