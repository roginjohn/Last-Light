import type { FeatureModule } from './app/featureModule';
import { createRookVisual, rookPoser } from './render/features/player';
import { registerZombieCrowds } from './render/features/zombies';
import { PLAYER_VISUAL, registerPlayer } from './sim/player';
import { registerZombies } from './sim/zombies';

/**
 * Every feature module in the game, in install order (BUILD_PLAN.md §3.4).
 * Each id is also its feature flag; override from the URL with `?flags=-zombies`.
 */
export const FEATURES: readonly FeatureModule[] = [
  {
    id: 'player',
    description: 'Rook: walk, sprint (Shift), crouch (C), dodge (Space) on stamina, sliding along walls (B06).',
    defaultEnabled: true,
    install({ sim, content, bridge, setCameraFocus, debugValue }) {
      const player = registerPlayer(sim, content.balance.player);
      setCameraFocus(player.eid);
      bridge.register(PLAYER_VISUAL, createRookVisual, rookPoser(sim, player.Player));
      const names = ['idle', 'walk', 'sprint', 'crouch', 'crouch-walk', 'dodge'];
      debugValue('player.state', () => names[player.Player.state[player.eid] ?? 0] ?? '?');
      debugValue('player.stamina', () => Math.round(player.Player.stamina[player.eid] ?? 0));
      debugValue('player.invulnerable', () => player.isInvulnerable(player.eid));
    },
    onInput(input, sim) {
      sim.commands.push('player/input', input);
    },
  },
  {
    id: 'zombies',
    description:
      'Zombies spawned from content spawn groups, drawn as instanced animated crowds (B05). They shamble near home until the AI arrives in B09.',
    defaultEnabled: true,
    install({ sim, content, bridge, quality, spawnGroups }) {
      registerZombieCrowds(bridge, content, quality.shadows);
      registerZombies(sim, content, spawnGroups);
    },
  },
];
