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
import { registerClock } from './sim/time';
import { registerZombies } from './sim/zombies';
import { formatHour } from './ui/hud/clockText';
import { EN } from './ui/strings/en';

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
  },
  {
    id: 'zombies',
    description:
      'Zombies spawned from content spawn groups, drawn as instanced animated crowds (B05) with hero posing (B07), hunting with the AI from B09 and battering walls (B10).',
    defaultEnabled: true,
    install({ sim, content, bridge, quality, spawnGroups, cameraFocus, debugValue, hud }) {
      const visuals = registerZombieCrowds(bridge, sim, content, { shadows: quality.shadows, focus: cameraFocus });
      const { brain, Zombie } = registerZombies(sim, content, spawnGroups);
      debugValue('zombies.heroes', () => [...visuals.values()].reduce((n, v) => n + v.heroCount, 0));
      // Hit reactions and deaths on the crowd visuals (B08).
      const byKind = new Map(content.zombies.all.map((z) => [`zombie/${z.id}`, visuals.get(z.visual)]));
      sim.events.on('combat/hit', (e) => {
        const visual = byKind.get(sim.c.Visual.kind[e.target] ?? '');
        if (!visual) return;
        if (e.killed) {
          visual.kill(e.target, 'zombie-death', CROWD_CLIP.dead);
          const def = content.zombies.all[Zombie.type[e.target] ?? 0];
          if (def) hud.pushFeed(EN.feed.zombieDown(def.name), '', performance.now() / 1000);
        } else visual.playOn(e.target, 'zombie-hit');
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
    id: 'clock',
    description:
      'The day/night cycle (B12): day, dusk, night and dawn on a deterministic clock (~13.5 min), light that changes through the day, and the clock card. Off in the `?spawns=` sandbox.',
    defaultEnabled: true,
    install({ sim, content, time, setHour, onFrame, hud, debugValue }) {
      if (!time) return; // sandbox: fixed lighting
      const clock = registerClock(sim, content);
      if (time.phase !== 'day' || time.left !== undefined) clock.jumpTo(time.phase, time.left);
      const total = clock.lengths.reduce((a, b) => a + b, 0);
      const segments = clock.lengths.map((l) => l / total);
      onFrame(() => {
        const hour = clock.hour();
        setHour(hour);
        hud.set(hud.clock, {
          day: clock.day(),
          time: formatHour(hour),
          phase: clock.phase(),
          phaseLeft: Math.ceil(clock.phaseLeft()),
          cycle: Math.round(clock.cycle() * 500) / 500, // the marker moves in 0.2% steps
          segments,
        });
      });
      debugValue('time.day', () => clock.day());
      debugValue('time.phase', () => clock.phase());
      debugValue('time.clock', () => formatHour(clock.hour()));
    },
  },
  {
    id: 'night',
    description:
      'The base and its nights (B10): barricade walls with HP, zombie waves at nightfall that batter them down, repair (hold E), backpack drop and recovery, getting up at home. `?night=first-night` jumps to just before nightfall.',
    defaultEnabled: true,
    install({ sim, content, scene, night, groundHeight, onFrame, feedback, cameraFocus, debugValue, hud }) {
      const player = playerOf(sim);
      if (!night || !player) return; // free roam (or no Rook): nothing to defend
      const nightDef = content.nights.get(night);
      const base = registerBase(sim, content, nightDef.base, player);
      const director = registerNight(sim, content, night);
      const visuals = createBaseVisuals(scene, sim, base, groundHeight);
      const feed = (text: string) => hud.pushFeed(text, '', performance.now() / 1000);
      sim.events.on('base/wallBroken', (e) => {
        const f = cameraFocus();
        if (f && Math.hypot(f.x - e.x, f.z - e.z) < 12) feedback(0.35, 0);
        feed(EN.feed.wallBreached);
      });
      sim.events.on('base/wallRebuilt', () => feed(EN.feed.wallRebuilt));
      sim.events.on('base/backpackRecovered', () => feed(EN.feed.backpack));
      onFrame((dt) => {
        visuals.update(dt);
        const f = cameraFocus();
        const canRepair = f !== null && base.repairable(f.x, f.z) >= 0,
          repairing = base.repairing() >= 0;
        hud.set(hud.night, {
          phase: director.phase(),
          wave: director.wave(),
          waves: director.waves,
          timeLeft: Math.ceil(director.timeLeft()), // whole seconds: the card re-renders once a second
          alive: director.alive(),
          wallsStanding: base.standing(),
          wallsTotal: base.walls.box.length,
          canRepair,
          repairing,
          backpack: base.backpack() !== null,
        });
        hud.set(
          hud.prompt,
          canRepair || repairing ? { key: EN.repair.key, text: EN.repair.text, detail: repairing ? EN.repair.busy : EN.repair.hold } : null,
        );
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
