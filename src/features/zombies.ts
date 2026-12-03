import { query } from 'bitecs';
import type { FeatureModule } from '../app/featureModule';
import { registerZombieCrowds, zombieCrowd } from '../render/features/zombies';
import { CROWD_CLIP } from '../render/crowd';
import { AiState } from '../sim/ai/brain';
import { registerZombies } from '../sim/zombies';
import { registerRoamers } from '../sim/zombies/roamers';
import { playerOf } from '../sim/player';
import { EN } from '../ui/strings/en';

export const zombies: FeatureModule = {
  id: 'zombies',
  description:
    'Zombies spawned from content spawn groups, drawn as instanced animated crowds (B05) with hero posing (B07), hunting with the AI from B09 and battering walls (B10).',
  defaultEnabled: true,
  install({ sim, content, bridge, quality, spawnGroups, cameraFocus, debugValue, hud }) {
    const visuals = registerZombieCrowds(bridge, sim, content, { shadows: quality.crowdShadows, focus: cameraFocus });
    const zs = registerZombies(sim, content, spawnGroups);
    const { brain, Zombie } = zs;
    // Day roamers by danger ring (B31): none near home, more the further out.
    const rook = playerOf(sim);
    if (rook) {
      const roamers = registerRoamers(sim, content, zs, rook.eid, rook.home);
      debugValue('zombies.roamers', roamers.count);
    }
    debugValue('zombies.heroes', () => [...visuals.values()].reduce((n, v) => n + v.heroCount, 0));
    // Hit reactions and deaths on the crowd visuals (B08); late archetypes' crowds come later (B45).
    const byKind = new Map(content.zombies.all.map((z) => [`zombie/${z.id}`, z.visual]));
    const crowdOf = (eid: number) => zombieCrowd(sim, byKind.get(sim.c.Visual.kind[eid] ?? '') ?? '');
    sim.events.on('combat/hit', (e) => {
      const visual = crowdOf(e.target);
      if (!visual) return;
      if (e.killed) {
        visual.kill(e.target, 'zombie-death', CROWD_CLIP.dead);
        const def = content.zombies.all[Zombie.type[e.target] ?? 0];
        if (def) hud.pushFeed(EN.feed.zombieDown(def.name), '', performance.now() / 1000);
      } else visual.playOn(e.target, 'zombie-hit');
    });
    // Claws (B09) and wall-banging (B10): hero zombies swipe or pound while attacking.
    sim.events.on('ai/attack', (e) => {
      const visual = crowdOf(e.eid);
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
};
