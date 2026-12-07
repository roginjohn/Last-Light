import type { FeatureModule } from '../app/featureModule';
import { createRookVisual, rookAnimation, shownHeld } from '../render/features/player';
import { arsenalOf } from '../sim/arsenal/hook';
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
      const ranged = arsenalOf(sim)?.ranged(); // B50: the raised ranged weapon and its ammo
      hud.set(
        hud.weapon,
        ranged
          ? {
              item: ranged.weapon,
              name: content.items.get(ranged.weapon).name,
              durability: Math.ceil(ranged.durability),
              durabilityMax: content.weapons.get(ranged.weapon).durability,
              ammo: ranged.count,
              ammoName: content.items.get(ranged.ammo).name,
            }
          : id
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
    // B63: the held-item models load right after startup, so the first swap doesn't wait on them.
    void import('../render/features/heldModels').then((m) => m.installHeldModels(content));
    const names = ['idle', 'walk', 'sprint', 'crouch', 'crouch-walk', 'dodge', 'attack', 'down', 'repair'];
    let downs = 0;
    sim.events.on('combat/hit', (e) => void (e.killed && e.target === player.eid && downs++));
    debugValue('player.health', () => Math.round(getCombat(sim, content).Health.hp[player.eid] ?? 0));
    debugValue('player.downs', () => downs);
    debugValue('player.state', () => names[player.Player.state[player.eid] ?? 0] ?? '?');
    debugValue('player.stamina', () => Math.round(player.Player.stamina[player.eid] ?? 0));
    debugValue('player.invulnerable', () => player.isInvulnerable(player.eid));
    debugValue('player.weapon', () => arsenalOf(sim)?.ranged()?.weapon ?? player.attack.weaponId(player.eid) ?? 'fists');
    debugValue('render.heldItem', () => shownHeld(sim).item);
    debugValue('render.offHand', () => shownHeld(sim).off);
    debugValue('player.durability', () => Math.round(player.Attack.durability[player.eid] ?? 0));
  },
  onInput(input, sim) {
    sim.commands.push('player/input', input);
  },
};
