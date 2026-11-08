import { hasComponent } from 'bitecs';
import type { FeatureModule } from './app/featureModule';
import { createCombatFx } from './render/features/combatFx';
import { createRookVisual, rookAnimation } from './render/features/player';
import { registerZombieCrowds } from './render/features/zombies';
import { CROWD_CLIP } from './render/crowd';
import { getCombat } from './sim/combat';
import { PLAYER_VISUAL, registerPlayer } from './sim/player';
import { registerZombies } from './sim/zombies';

/**
 * Every feature module in the game, in install order (BUILD_PLAN.md §3.4).
 * Each id is also its feature flag; override from the URL with `?flags=-zombies`.
 */
export const FEATURES: readonly FeatureModule[] = [
  {
    id: 'player',
    description: 'Rook: walk, sprint (Shift), crouch (C), dodge (Space), swing (click or F) on stamina; sliding along walls (B06, B08).',
    defaultEnabled: true,
    install({ sim, content, bridge, setCameraFocus, debugValue }) {
      const player = registerPlayer(sim, content);
      setCameraFocus(player.eid);
      bridge.register(PLAYER_VISUAL, createRookVisual, rookAnimation(sim, player, content));
      const names = ['idle', 'walk', 'sprint', 'crouch', 'crouch-walk', 'dodge', 'attack', 'down'];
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
  },
  {
    id: 'zombies',
    description:
      'Zombies spawned from content spawn groups, drawn as instanced animated crowds (B05) with hero posing (B07). They shamble near home until the AI arrives in B09.',
    defaultEnabled: true,
    install({ sim, content, bridge, quality, spawnGroups, cameraFocus, debugValue }) {
      const visuals = registerZombieCrowds(bridge, sim, content, { shadows: quality.shadows, focus: cameraFocus });
      const { brain, spawned } = registerZombies(sim, content, spawnGroups);
      debugValue('zombies.heroes', () => [...visuals.values()].reduce((n, v) => n + v.heroCount, 0));
      // Hit reactions and deaths on the crowd visuals (B08).
      const byKind = new Map(content.zombies.all.map((z) => [`zombie/${z.id}`, visuals.get(z.visual)]));
      sim.events.on('combat/hit', (e) => {
        const visual = byKind.get(sim.c.Visual.kind[e.target] ?? '');
        if (!visual) return;
        if (e.killed) visual.kill(e.target, 'zombie-death', CROWD_CLIP.dead);
        else visual.playOn(e.target, 'zombie-hit');
      });
      // Claws (B09): hero zombies swipe while attacking.
      sim.events.on('ai/attack', (e) => {
        const visual = byKind.get(sim.c.Visual.kind[e.eid] ?? '');
        if (e.start) visual?.playOn(e.eid, 'zombie-claw');
        else visual?.stopOn(e.eid);
      });
      const { bb, stats } = brain;
      debugValue('zombies.chasing', () => spawned.reduce((n, z) => n + (bb.state[z] === 2 || bb.state[z] === 3 ? 1 : 0), 0));
      debugValue('ai.stuck', () => stats.stuck);
      debugValue('ai.flowBuilds', () => stats.flowBuilds());
    },
  },
  {
    id: 'combat-fx',
    description: 'Hit feedback (B08): screen shake, hit-stop, blood (Off/Low/Full setting) or dust, decals and damage numbers.',
    defaultEnabled: true,
    install({ sim, content, scene, settings, groundHeight, onFrame, feedback, debugValue }) {
      const overlay = document.createElement('div');
      overlay.id = 'fx-overlay';
      overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:4';
      document.body.appendChild(overlay);
      const fx = createCombatFx(scene, content, settings, groundHeight, overlay);
      let hits = 0,
        kills = 0;
      sim.events.on('combat/hit', (e) => {
        hits++;
        if (e.killed && !hasComponent(sim.world, e.target, sim.c.Prey)) kills++; // zombies killed (not Rook going down)
        const tier = content.balance.combat.feedback[e.tier];
        feedback(tier.trauma, tier.hitStop);
        fx.onHit(e);
      });
      onFrame((dt, camera) => fx.update(dt, camera, overlay.clientWidth, overlay.clientHeight));
      debugValue('combat.hits', () => hits);
      debugValue('combat.kills', () => kills);
      debugValue('fx.particles', () => fx.particles.liveCount);
      debugValue('fx.decals', () => fx.decals.count);
    },
  },
];
