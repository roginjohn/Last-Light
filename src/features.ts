import { hasComponent, query } from 'bitecs';
import type { FeatureModule } from './app/featureModule';
import { createCombatFx } from './render/features/combatFx';
import { createRookVisual, rookAnimation } from './render/features/player';
import { registerZombieCrowds } from './render/features/zombies';
import { CROWD_CLIP } from './render/crowd';
import { createBaseVisuals } from './render/features/base';
import { registerBase } from './sim/base';
import { registerNight } from './sim/base/night';
import { AiState } from './sim/ai/brain';
import { getCombat } from './sim/combat';
import { PLAYER_VISUAL, playerOf, registerPlayer } from './sim/player';
import { createNightBanner } from './ui/nightBanner';
import { registerZombies } from './sim/zombies';

/**
 * Every feature module in the game, in install order (BUILD_PLAN.md §3.4).
 * Each id is also its feature flag; override from the URL with `?flags=-zombies`.
 */
export const FEATURES: readonly FeatureModule[] = [
  {
    id: 'player',
    description:
      'Rook: walk, sprint (Shift), crouch (C), dodge (Space), swing (click or F) on stamina; sliding along walls (B06, B08); hold E to repair (B10).',
    defaultEnabled: true,
    install({ sim, content, bridge, setCameraFocus, debugValue }) {
      const player = registerPlayer(sim, content);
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
  },
  {
    id: 'zombies',
    description:
      'Zombies spawned from content spawn groups, drawn as instanced animated crowds (B05) with hero posing (B07), hunting with the AI from B09 and battering walls (B10).',
    defaultEnabled: true,
    install({ sim, content, bridge, quality, spawnGroups, cameraFocus, debugValue }) {
      const visuals = registerZombieCrowds(bridge, sim, content, { shadows: quality.shadows, focus: cameraFocus });
      const { brain, Zombie } = registerZombies(sim, content, spawnGroups);
      debugValue('zombies.heroes', () => [...visuals.values()].reduce((n, v) => n + v.heroCount, 0));
      // Hit reactions and deaths on the crowd visuals (B08).
      const byKind = new Map(content.zombies.all.map((z) => [`zombie/${z.id}`, visuals.get(z.visual)]));
      sim.events.on('combat/hit', (e) => {
        const visual = byKind.get(sim.c.Visual.kind[e.target] ?? '');
        if (!visual) return;
        if (e.killed) visual.kill(e.target, 'zombie-death', CROWD_CLIP.dead);
        else visual.playOn(e.target, 'zombie-hit');
      });
      // Claws (B09) and wall-banging (B10): hero zombies swipe or pound while attacking.
      sim.events.on('ai/attack', (e) => {
        const visual = byKind.get(sim.c.Visual.kind[e.eid] ?? '');
        if (e.start) visual?.playOn(e.eid, e.kind === 'bang' ? 'zombie-bang' : 'zombie-claw');
        else visual?.stopOn(e.eid);
      });
      const { bb, stats } = brain;
      const count = (states: readonly number[]) => () => {
        let n = 0;
        for (const z of query(sim.world, [Zombie])) if (states.includes(bb.state[z] ?? 0)) n++;
        return n;
      };
      debugValue('zombies.chasing', count([AiState.Chase, AiState.Attack, AiState.Breach]));
      debugValue('zombies.breaching', count([AiState.Breach]));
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
  {
    id: 'night',
    description:
      'A night at the base (B10, `?night=first-night`): barricade walls with HP, zombie waves that batter them down, repair (hold E), backpack drop and recovery, getting up at home.',
    defaultEnabled: true,
    install({ sim, content, scene, night, groundHeight, onFrame, feedback, cameraFocus, debugValue }) {
      const player = playerOf(sim);
      if (!night || !player) return; // free roam (or no Rook): nothing to defend
      const nightDef = content.nights.get(night);
      const base = registerBase(sim, content, nightDef.base, player);
      const director = registerNight(sim, content, night);
      const visuals = createBaseVisuals(scene, sim, base, groundHeight);
      const banner = createNightBanner();
      sim.events.on('base/wallBroken', (e) => {
        const f = cameraFocus();
        if (f && Math.hypot(f.x - e.x, f.z - e.z) < 12) feedback(0.35, 0);
      });
      onFrame((dt) => {
        visuals.update(dt);
        const f = cameraFocus();
        banner.update({
          phase: director.phase(),
          wave: director.wave(),
          waves: director.waves,
          timeLeft: director.timeLeft(),
          alive: director.alive(),
          wallsStanding: base.standing(),
          wallsTotal: base.walls.box.length,
          canRepair: f !== null && base.repairable(f.x, f.z) >= 0,
          repairing: base.repairing() >= 0,
          backpack: base.backpack() !== null,
        });
      });
      debugValue('night.phase', () => director.phase());
      debugValue('night.wave', () => director.wave());
      debugValue('night.alive', () => director.alive());
      debugValue('night.spawned', () => director.spawned());
      debugValue('base.standing', () => base.standing());
      debugValue('base.backpack', () => base.backpack() !== null);
    },
  },
];
