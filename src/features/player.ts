import type { FeatureModule } from '../app/featureModule';
import { createRookVisual, rookAnimation } from '../render/features/player';
import { getCombat } from '../sim/combat';
import { PLAYER_VISUAL, registerPlayer } from '../sim/player';

export const player: FeatureModule = {
  id: 'player',
  description:
    'Rook: walk, sprint (Shift), crouch (C), dodge (Space), swing (click or F) on stamina; sliding along walls (B06, B08); hold E to repair (B10).',
  defaultEnabled: true,
  install({ sim, content, bridge, setCameraFocus, debugValue, hud, onFrame }) {
    const player = registerPlayer(sim, content);
    const combat = getCombat(sim, content);
    const tuning = content.balance.player;
    // HUD (B11): vitals and the weapon, written only when a shown value changes.
    onFrame(() => {
      const e = player.eid;
      hud.set(hud.vitals, {
        health: Math.ceil(combat.Health.hp[e] ?? 0),
        healthMax: tuning.maxHealth,
        stamina: Math.round(player.Player.stamina[e] ?? 0),
        staminaMax: tuning.staminaMax,
        down: combat.isDead(e),
      });
      const id = player.attack.weaponId(e);
      hud.set(
        hud.weapon,
        id
          ? {
              item: id,
              name: content.items.has(id) ? content.items.get(id).name : id,
              durability: Math.ceil(player.Attack.durability[e] ?? 0),
              durabilityMax: content.weapons.get(id).durability,
            }
          : null,
      );
    });
    setCameraFocus(player.eid);
    bridge.register(PLAYER_VISUAL, createRookVisual, rookAnimation(sim, player, content));
    const names = ['idle', 'walk', 'sprint', 'crouch', 'crouch-walk', 'dodge', 'attack', 'down', 'repair'];
    let downs = 0;
    sim.events.on('combat/hit', (e) => void (e.killed && e.target === player.eid && downs++));
    debugValue('player.health', () => Math.round(getCombat(sim, content).Health.hp[player.eid] ?? 0));
    debugValue('player.downs', () => downs);
    debugValue('player.state', () => names[player.Player.state[player.eid] ?? 0] ?? '?');
    debugValue('player.stamina', () => Math.round(player.Player.stamina[player.eid] ?? 0));
    debugValue('player.invulnerable', () => player.isInvulnerable(player.eid));
    debugValue('player.weapon', () => player.attack.weaponId(player.eid) ?? 'fists');
    debugValue('player.durability', () => Math.round(player.Attack.durability[player.eid] ?? 0));
  },
  onInput(input, sim) {
    sim.commands.push('player/input', input);
  },
};
